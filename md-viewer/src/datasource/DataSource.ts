import type { BookEvent } from "../gen/marketdata/v1/marketdata_pb.js";

export interface DataSource {
  subscribe(symbol: string): AsyncIterable<BookEvent>;
  cancel(): void;
}
