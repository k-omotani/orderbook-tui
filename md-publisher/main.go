package main

import (
	"context"
	"flag"
	"log"
	"math/rand"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"sync"
	"syscall"
	"time"

	"connectrpc.com/connect"
	"golang.org/x/net/http2"
	"golang.org/x/net/http2/h2c"

	marketdatav1 "github.com/k-omotani/orderbook-tui/md-publisher/gen/marketdata/v1"
	"github.com/k-omotani/orderbook-tui/md-publisher/gen/marketdata/v1/marketdatav1connect"
)

var (
	symbols  = flag.String("symbols", "TEST1,TEST2,TEST3", "Comma-separated list of symbols to publish")
	addr     = flag.String("addr", ":50051", "Server address")
	tickSize = flag.Int64("tickSize", 1, "Tick size for price")
	levels   = flag.Int("levels", 20, "Number of price levels per side")
	interval = flag.Duration("interval", 1*time.Second, "Update interval")
)

func main() {
	flag.Parse()

	symbolList := strings.Split(*symbols, ",")
	for i := range symbolList {
		symbolList[i] = strings.TrimSpace(symbolList[i])
	}

	ctx, cancel := context.WithCancel(context.Background())
	server := NewMarketDataServer(ctx, symbolList, *tickSize, *levels, *interval)

	mux := http.NewServeMux()
	path, handler := marketdatav1connect.NewMarketDataHandler(server)
	mux.Handle(path, handler)

	httpServer := &http.Server{
		Addr:    *addr,
		Handler: h2c.NewHandler(mux, &http2.Server{}),
	}

	// Graceful shutdown
	shutdown := make(chan os.Signal, 1)
	signal.Notify(shutdown, syscall.SIGINT, syscall.SIGTERM)

	go func() {
		log.Printf("Publisher started: symbols=%v addr=%s tickSize=%d levels=%d interval=%v",
			symbolList, *addr, *tickSize, *levels, *interval)
		if err := httpServer.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			log.Fatalf("Server error: %v", err)
		}
	}()

	<-shutdown
	log.Println("Shutting down...")
	cancel()

	shutdownCtx, shutdownCancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer shutdownCancel()

	if err := httpServer.Shutdown(shutdownCtx); err != nil {
		log.Printf("Shutdown error: %v", err)
	}
	log.Println("Server stopped")
}

// subscriber represents a client subscription
type subscriber struct {
	symbol string
	ch     chan *marketdatav1.BookEvent
}

// MarketDataServer implements the MarketData service
type MarketDataServer struct {
	marketdatav1connect.UnimplementedMarketDataHandler
	symbols     []string
	books       map[string]*OrderBook
	subscribers map[string]map[*subscriber]struct{} // symbol -> set of subscribers
	seqNums     map[string]uint64                   // symbol -> sequence number
	tickSize    int64
	levels      int
	interval    time.Duration
	mu          sync.RWMutex
}

// NewMarketDataServer creates a new MarketDataServer with pre-initialized order books
func NewMarketDataServer(ctx context.Context, symbols []string, tickSize int64, levels int, interval time.Duration) *MarketDataServer {
	server := &MarketDataServer{
		symbols:     symbols,
		books:       make(map[string]*OrderBook),
		subscribers: make(map[string]map[*subscriber]struct{}),
		seqNums:     make(map[string]uint64),
		tickSize:    tickSize,
		levels:      levels,
		interval:    interval,
	}

	// Pre-initialize order books for all symbols
	for _, symbol := range symbols {
		server.books[symbol] = NewOrderBook(symbol, levels, tickSize)
		server.subscribers[symbol] = make(map[*subscriber]struct{})
		server.seqNums[symbol] = 1 // Start at 1 (snapshot will be seq 1)
	}

	// Start background publisher
	go server.publishLoop(ctx)

	return server
}

// publishLoop runs every interval and publishes delta to a random symbol
func (s *MarketDataServer) publishLoop(ctx context.Context) {
	ticker := time.NewTicker(s.interval)
	defer ticker.Stop()

	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			if len(s.symbols) == 0 {
				continue
			}

			// Pick a random symbol
			symbol := s.symbols[rand.Intn(len(s.symbols))]

			s.mu.Lock()
			book, exists := s.books[symbol]
			if !exists {
				s.mu.Unlock()
				continue
			}

			// Increment sequence number
			s.seqNums[symbol]++
			seq := s.seqNums[symbol]

			// Generate delta
			delta := book.GenerateDelta()

			// Create event
			event := &marketdatav1.BookEvent{
				EventSeq:   seq,
				SourceTsMs: time.Now().UnixMilli(),
				Payload:    &marketdatav1.BookEvent_Delta{Delta: delta},
			}

			// Send to all subscribers of this symbol
			subs := s.subscribers[symbol]
			for sub := range subs {
				select {
				case sub.ch <- event:
				default:
					// Channel full, skip
				}
			}
			s.mu.Unlock()

			log.Printf("Published delta: symbol=%s seq=%d", symbol, seq)
		}
	}
}

// SubscribeBook implements the SubscribeBook RPC
func (s *MarketDataServer) SubscribeBook(
	ctx context.Context,
	req *connect.Request[marketdatav1.SubscribeRequest],
	stream *connect.ServerStream[marketdatav1.BookEvent],
) error {
	symbol := req.Msg.Symbol
	if symbol == "" && len(s.symbols) > 0 {
		symbol = s.symbols[0]
	}

	s.mu.Lock()
	book, exists := s.books[symbol]
	if !exists {
		// Create a new book for unknown symbol
		book = NewOrderBook(symbol, s.levels, s.tickSize)
		s.books[symbol] = book
		s.subscribers[symbol] = make(map[*subscriber]struct{})
		s.seqNums[symbol] = 1
	}

	// Get current sequence number for snapshot
	seq := s.seqNums[symbol]

	// Create subscriber
	sub := &subscriber{
		symbol: symbol,
		ch:     make(chan *marketdatav1.BookEvent, 100),
	}
	s.subscribers[symbol][sub] = struct{}{}
	s.mu.Unlock()

	// Cleanup on exit
	defer func() {
		s.mu.Lock()
		delete(s.subscribers[symbol], sub)
		s.mu.Unlock()
		close(sub.ch)
	}()

	log.Printf("Client subscribed: symbol=%s", symbol)
	defer log.Printf("Client disconnected: symbol=%s", symbol)

	// Send initial snapshot
	snapshot := book.ToSnapshot()
	if err := stream.Send(&marketdatav1.BookEvent{
		EventSeq:   seq,
		SourceTsMs: time.Now().UnixMilli(),
		Payload:    &marketdatav1.BookEvent_Snapshot{Snapshot: snapshot},
	}); err != nil {
		return err
	}

	// Listen for events
	for {
		select {
		case <-ctx.Done():
			return ctx.Err()
		case event, ok := <-sub.ch:
			if !ok {
				return nil
			}
			if err := stream.Send(event); err != nil {
				return err
			}
		}
	}
}

// OrderBook represents the internal order book state
type OrderBook struct {
	symbol   string
	bids     map[int64]int64 // price_ticks -> size
	asks     map[int64]int64
	midPrice int64
	tickSize int64
	levels   int
	mu       sync.RWMutex
}

// NewOrderBook creates a new order book (starts empty)
func NewOrderBook(symbol string, levels int, tickSize int64) *OrderBook {
	return &OrderBook{
		symbol:   symbol,
		bids:     make(map[int64]int64),
		asks:     make(map[int64]int64),
		midPrice: 10000, // Initial mid price in ticks
		tickSize: tickSize,
		levels:   levels,
	}
}

// ToSnapshot converts the order book to a BookSnapshot
func (b *OrderBook) ToSnapshot() *marketdatav1.BookSnapshot {
	b.mu.RLock()
	defer b.mu.RUnlock()

	bids := make([]*marketdatav1.Level, 0, len(b.bids))
	asks := make([]*marketdatav1.Level, 0, len(b.asks))

	// Collect and sort bids (price descending)
	bidPrices := make([]int64, 0, len(b.bids))
	for price := range b.bids {
		bidPrices = append(bidPrices, price)
	}
	sortDesc(bidPrices)

	for _, price := range bidPrices {
		bids = append(bids, &marketdatav1.Level{
			PriceTicks: price,
			Size:       b.bids[price],
		})
	}

	// Collect and sort asks (price ascending)
	askPrices := make([]int64, 0, len(b.asks))
	for price := range b.asks {
		askPrices = append(askPrices, price)
	}
	sortAsc(askPrices)

	for _, price := range askPrices {
		asks = append(asks, &marketdatav1.Level{
			PriceTicks: price,
			Size:       b.asks[price],
		})
	}

	return &marketdatav1.BookSnapshot{
		Symbol: b.symbol,
		Bids:   bids,
		Asks:   asks,
	}
}

// GenerateDelta generates a random delta update
func (b *OrderBook) GenerateDelta() *marketdatav1.BookDelta {
	b.mu.Lock()
	defer b.mu.Unlock()

	updates := make([]*marketdatav1.LevelUpdate, 0)

	// Generate 1-3 random updates
	numUpdates := rand.Intn(3) + 1

	for i := 0; i < numUpdates; i++ {
		side := marketdatav1.Side_SIDE_BID
		book := b.bids
		if rand.Intn(2) == 0 {
			side = marketdatav1.Side_SIDE_ASK
			book = b.asks
		}

		// Pick a random action: SET (80%) or DELETE (20%)
		action := marketdatav1.Action_ACTION_SET
		if rand.Intn(5) == 0 {
			action = marketdatav1.Action_ACTION_DELETE
		}

		var price int64
		var size int64

		if action == marketdatav1.Action_ACTION_DELETE && len(book) > 5 {
			// Delete an existing level
			prices := make([]int64, 0, len(book))
			for p := range book {
				prices = append(prices, p)
			}
			price = prices[rand.Intn(len(prices))]
			delete(book, price)
			size = 0
		} else {
			// SET: update existing or add new level
			action = marketdatav1.Action_ACTION_SET

			if rand.Intn(2) == 0 && len(book) > 0 {
				// Update existing level
				prices := make([]int64, 0, len(book))
				for p := range book {
					prices = append(prices, p)
				}
				price = prices[rand.Intn(len(prices))]
			} else {
				// Add new level
				if side == marketdatav1.Side_SIDE_BID {
					price = b.midPrice - int64(rand.Intn(b.levels*2)+1)*b.tickSize
				} else {
					price = b.midPrice + int64(rand.Intn(b.levels*2)+1)*b.tickSize
				}
			}
			size = int64(rand.Intn(100) + 10)
			book[price] = size
		}

		updates = append(updates, &marketdatav1.LevelUpdate{
			Side:       side,
			PriceTicks: price,
			Size:       size,
			Action:     action,
		})
	}

	return &marketdatav1.BookDelta{
		Symbol:  b.symbol,
		Updates: updates,
	}
}

func sortDesc(arr []int64) {
	for i := 0; i < len(arr)-1; i++ {
		for j := i + 1; j < len(arr); j++ {
			if arr[i] < arr[j] {
				arr[i], arr[j] = arr[j], arr[i]
			}
		}
	}
}

func sortAsc(arr []int64) {
	for i := 0; i < len(arr)-1; i++ {
		for j := i + 1; j < len(arr); j++ {
			if arr[i] > arr[j] {
				arr[i], arr[j] = arr[j], arr[i]
			}
		}
	}
}
