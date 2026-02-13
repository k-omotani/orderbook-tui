import { useEffect, useState, useCallback, useRef } from "react";
import type { DataSource } from "../datasource/DataSource.js";
import { OrderBookStore } from "../store/OrderBookStore.js";
import type { OrderBookState, UpdateLogEntry } from "../store/types.js";

export type ConnectionStatus =
  | "connecting"
  | "connected"
  | "disconnected"
  | "resyncing"
  | "error";

export interface UseOrderBookResult {
  orderBook: OrderBookState;
  updateLog: UpdateLogEntry[];
  status: ConnectionStatus;
  error: Error | null;
  reconnect: () => void;
}

export function useOrderBook(
  dataSource: DataSource,
  symbol: string,
  throttleMs = 100
): UseOrderBookResult {
  const storeRef = useRef(new OrderBookStore());
  const [orderBook, setOrderBook] = useState<OrderBookState>(
    storeRef.current.getState()
  );
  const [updateLog, setUpdateLog] = useState<UpdateLogEntry[]>([]);
  const [status, setStatus] = useState<ConnectionStatus>("connecting");
  const [error, setError] = useState<Error | null>(null);
  const lastUpdateRef = useRef(0);
  const pendingUpdateRef = useRef(false);
  const mountedRef = useRef(true);

  const connect = useCallback(async () => {
    if (!mountedRef.current) return;

    setStatus("connecting");
    setError(null);
    storeRef.current.reset();
    setOrderBook(storeRef.current.getState());
    setUpdateLog([]);

    try {
      for await (const event of dataSource.subscribe(symbol)) {
        if (!mountedRef.current) break;

        const { gapDetected } = storeRef.current.applyEvent(event);

        if (gapDetected) {
          setStatus("resyncing");
          // In a real implementation, we'd reconnect here
          // For now, just continue
        } else {
          setStatus("connected");
        }

        // Throttle updates
        const now = Date.now();
        if (now - lastUpdateRef.current >= throttleMs) {
          setOrderBook(storeRef.current.getState());
          setUpdateLog(storeRef.current.getUpdateLog());
          lastUpdateRef.current = now;
          pendingUpdateRef.current = false;
        } else {
          pendingUpdateRef.current = true;
        }
      }
    } catch (err) {
      if (!mountedRef.current) return;

      if (err instanceof Error && err.name === "AbortError") {
        setStatus("disconnected");
      } else {
        setError(err as Error);
        setStatus("error");
      }
    }
  }, [dataSource, symbol, throttleMs]);

  // Handle pending updates
  useEffect(() => {
    const interval = setInterval(() => {
      if (pendingUpdateRef.current && mountedRef.current) {
        setOrderBook(storeRef.current.getState());
        setUpdateLog(storeRef.current.getUpdateLog());
        lastUpdateRef.current = Date.now();
        pendingUpdateRef.current = false;
      }
    }, throttleMs);

    return () => clearInterval(interval);
  }, [throttleMs]);

  useEffect(() => {
    mountedRef.current = true;
    connect();

    return () => {
      mountedRef.current = false;
      dataSource.cancel();
    };
  }, [connect, dataSource]);

  const reconnect = useCallback(() => {
    dataSource.cancel();
    storeRef.current.reset();
    connect();
  }, [dataSource, connect]);

  return { orderBook, updateLog, status, error, reconnect };
}
