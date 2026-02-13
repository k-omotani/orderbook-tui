export interface PriceLevel {
  priceTicks: bigint;
  size: bigint;
}

export interface OrderBookState {
  symbol: string;
  bids: PriceLevel[]; // sorted by price descending
  asks: PriceLevel[]; // sorted by price ascending
  lastSeq: bigint;
  lastTs: bigint;
}

export interface UpdateLogEntry {
  seq: bigint;
  symbol: string;
  side: "BID" | "ASK";
  priceTicks: bigint;
  size: bigint;
  action: "SET" | "DELETE";
  timestamp: number;
}
