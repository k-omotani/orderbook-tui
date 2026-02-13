import React, { useCallback, useMemo } from "react";
import { Box, Text, useInput, useApp } from "ink";
import { OrderBookPanel } from "./components/OrderBookPanel.js";
import { EventLog } from "./components/EventLog.js";
import { useOrderBook, ConnectionStatus } from "./hooks/useOrderBook.js";
import type { DataSource } from "./datasource/DataSource.js";
import type { UpdateLogEntry } from "./store/types.js";

interface AppProps {
  dataSources: Map<string, DataSource>;
  symbols: string[];
  levels: number;
  tickSize: number;
}

interface SymbolState {
  status: ConnectionStatus;
  lastSeq: bigint;
}

interface SymbolPanelProps {
  dataSource: DataSource;
  symbol: string;
  levels: number;
  tickSize: number;
  onUpdateLog: (entries: UpdateLogEntry[]) => void;
  onStateChange: (state: SymbolState) => void;
}

function SymbolPanel({
  dataSource,
  symbol,
  levels,
  tickSize,
  onUpdateLog,
  onStateChange,
}: SymbolPanelProps) {
  const { orderBook, updateLog, status, error } = useOrderBook(
    dataSource,
    symbol
  );

  // Report update log to parent
  React.useEffect(() => {
    onUpdateLog(updateLog);
  }, [updateLog, onUpdateLog]);

  // Report state to parent
  React.useEffect(() => {
    onStateChange({ status, lastSeq: orderBook.lastSeq });
  }, [status, orderBook.lastSeq, onStateChange]);

  return (
    <OrderBookPanel
      symbol={orderBook.symbol || symbol}
      bids={orderBook.bids}
      asks={orderBook.asks}
      levels={levels}
      tickSize={tickSize}
      error={error}
    />
  );
}

const statusColors: Record<ConnectionStatus, string> = {
  connecting: "yellow",
  connected: "green",
  disconnected: "gray",
  resyncing: "yellow",
  error: "red",
};

const statusLabels: Record<ConnectionStatus, string> = {
  connecting: "CONNECTING",
  connected: "CONNECTED",
  disconnected: "DISCONNECTED",
  resyncing: "RESYNCING",
  error: "ERROR",
};

export function App({ dataSources, symbols, levels, tickSize }: AppProps) {
  const { exit } = useApp();
  const [allUpdateLogs, setAllUpdateLogs] = React.useState<
    Map<string, UpdateLogEntry[]>
  >(new Map());
  const [symbolStates, setSymbolStates] = React.useState<
    Map<string, SymbolState>
  >(new Map());
  const [reconnectKey, setReconnectKey] = React.useState(0);

  const handleCancel = useCallback(() => {
    for (const ds of dataSources.values()) {
      ds.cancel();
    }
    exit();
  }, [dataSources, exit]);

  const handleReconnect = useCallback(() => {
    for (const ds of dataSources.values()) {
      ds.cancel();
    }
    setAllUpdateLogs(new Map());
    setSymbolStates(new Map());
    setReconnectKey((k) => k + 1);
  }, [dataSources]);

  useInput((input, key) => {
    if (input === "q" || (key.ctrl && input === "c")) {
      handleCancel();
    }
    if (input === "r") {
      handleReconnect();
    }
  });

  // Create callbacks for each symbol
  const updateLogCallbacks = useMemo(() => {
    const callbacks = new Map<string, (entries: UpdateLogEntry[]) => void>();
    for (const symbol of symbols) {
      callbacks.set(symbol, (entries: UpdateLogEntry[]) => {
        setAllUpdateLogs((prev) => {
          const next = new Map(prev);
          next.set(symbol, entries);
          return next;
        });
      });
    }
    return callbacks;
  }, [symbols]);

  const stateCallbacks = useMemo(() => {
    const callbacks = new Map<string, (state: SymbolState) => void>();
    for (const symbol of symbols) {
      callbacks.set(symbol, (state: SymbolState) => {
        setSymbolStates((prev) => {
          const next = new Map(prev);
          next.set(symbol, state);
          return next;
        });
      });
    }
    return callbacks;
  }, [symbols]);

  // Merge all update logs, sorted by timestamp
  const mergedUpdateLog = useMemo(() => {
    const all: UpdateLogEntry[] = [];
    for (const entries of allUpdateLogs.values()) {
      all.push(...entries);
    }
    return all.sort((a, b) => b.timestamp - a.timestamp).slice(0, 10);
  }, [allUpdateLogs]);

  // Aggregate status
  const aggregateStatus = useMemo((): ConnectionStatus => {
    const statuses = Array.from(symbolStates.values()).map((s) => s.status);
    if (statuses.length === 0) return "connecting";
    if (statuses.every((s) => s === "connected")) return "connected";
    if (statuses.some((s) => s === "error")) return "error";
    if (statuses.some((s) => s === "connecting")) return "connecting";
    if (statuses.some((s) => s === "resyncing")) return "resyncing";
    return "disconnected";
  }, [symbolStates]);

  // Total seq
  const totalSeq = useMemo(() => {
    let total = 0n;
    for (const state of symbolStates.values()) {
      total += state.lastSeq;
    }
    return total;
  }, [symbolStates]);

  return (
    <Box flexDirection="column">
      {/* Global header */}
      <Box
        flexDirection="row"
        justifyContent="space-between"
        borderStyle="single"
        paddingX={1}
      >
        <Text bold>OrderBook Viewer</Text>
        <Text color={statusColors[aggregateStatus]}>
          {statusLabels[aggregateStatus]}
        </Text>
        <Text>symbols: {symbols.length}</Text>
        <Text>seq: {totalSeq.toString()}</Text>
        <Text>levels: {levels}</Text>
        <Text>tick: {tickSize}</Text>
      </Box>

      {/* Order book panels in a row */}
      <Box flexDirection="row">
        {symbols.map((symbol) => {
          const dataSource = dataSources.get(symbol);
          const logCallback = updateLogCallbacks.get(symbol);
          const stateCallback = stateCallbacks.get(symbol);
          if (!dataSource || !logCallback || !stateCallback) return null;

          return (
            <SymbolPanel
              key={`${symbol}-${reconnectKey}`}
              dataSource={dataSource}
              symbol={symbol}
              levels={levels}
              tickSize={tickSize}
              onUpdateLog={logCallback}
              onStateChange={stateCallback}
            />
          );
        })}
      </Box>

      {/* Shared event log */}
      <EventLog entries={mergedUpdateLog} tickSize={tickSize} />

      <Box paddingX={1} marginTop={1}>
        <Text dimColor>Press 'q' to quit, 'r' to reconnect</Text>
      </Box>
    </Box>
  );
}
