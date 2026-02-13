import {
  BookEvent,
  BookSnapshot,
  BookDelta,
  Side,
  Action,
} from "../gen/marketdata/v1/marketdata_pb.js";
import type { OrderBookState, PriceLevel, UpdateLogEntry } from "./types.js";

export class OrderBookStore {
  private bids: Map<bigint, bigint> = new Map(); // priceTicks -> size
  private asks: Map<bigint, bigint> = new Map();
  private symbol = "";
  private lastSeq = 0n;
  private lastTs = 0n;
  private updateLog: UpdateLogEntry[] = [];
  private maxLogEntries = 10;

  getState(): OrderBookState {
    return {
      symbol: this.symbol,
      bids: this.sortedLevels(this.bids, "desc"),
      asks: this.sortedLevels(this.asks, "asc"),
      lastSeq: this.lastSeq,
      lastTs: this.lastTs,
    };
  }

  getUpdateLog(): UpdateLogEntry[] {
    return [...this.updateLog];
  }

  applyEvent(event: BookEvent): { gapDetected: boolean } {
    const expectedSeq = this.lastSeq + 1n;
    const gapDetected = this.lastSeq > 0n && event.eventSeq !== expectedSeq;

    this.lastSeq = event.eventSeq;
    this.lastTs = event.sourceTsMs;

    const payload = event.payload;
    if (payload.case === "snapshot") {
      this.applySnapshot(payload.value);
    } else if (payload.case === "delta") {
      this.applyDelta(payload.value, event.eventSeq);
    }

    return { gapDetected };
  }

  reset(): void {
    this.bids.clear();
    this.asks.clear();
    this.symbol = "";
    this.lastSeq = 0n;
    this.lastTs = 0n;
    this.updateLog = [];
  }

  private applySnapshot(snapshot: BookSnapshot): void {
    this.symbol = snapshot.symbol;
    this.bids.clear();
    this.asks.clear();

    for (const level of snapshot.bids) {
      this.bids.set(level.priceTicks, level.size);
    }
    for (const level of snapshot.asks) {
      this.asks.set(level.priceTicks, level.size);
    }
  }

  private applyDelta(delta: BookDelta, seq: bigint): void {
    if (delta.symbol) {
      this.symbol = delta.symbol;
    }

    for (const update of delta.updates) {
      const book = update.side === Side.BID ? this.bids : this.asks;
      const priceTicks = update.priceTicks;

      if (update.action === Action.DELETE) {
        book.delete(priceTicks);
      } else {
        book.set(priceTicks, update.size);
      }

      // Add to update log
      this.updateLog.unshift({
        seq,
        symbol: this.symbol,
        side: update.side === Side.BID ? "BID" : "ASK",
        priceTicks,
        size: update.size,
        action: update.action === Action.DELETE ? "DELETE" : "SET",
        timestamp: Date.now(),
      });

      // Trim log
      if (this.updateLog.length > this.maxLogEntries) {
        this.updateLog.pop();
      }
    }
  }

  private sortedLevels(
    book: Map<bigint, bigint>,
    order: "asc" | "desc"
  ): PriceLevel[] {
    const levels = Array.from(book.entries()).map(([priceTicks, size]) => ({
      priceTicks,
      size,
    }));

    if (order === "desc") {
      levels.sort((a, b) => (b.priceTicks > a.priceTicks ? 1 : -1));
    } else {
      levels.sort((a, b) => (a.priceTicks > b.priceTicks ? 1 : -1));
    }

    return levels;
  }
}
