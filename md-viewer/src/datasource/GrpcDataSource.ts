import { createClient } from "@connectrpc/connect";
import { createGrpcTransport } from "@connectrpc/connect-node";
import { MarketData } from "../gen/marketdata/v1/marketdata_pb.js";
import type { BookEvent } from "../gen/marketdata/v1/marketdata_pb.js";
import type { DataSource } from "./DataSource.js";

export class GrpcDataSource implements DataSource {
  private client;
  private abortController: AbortController | null = null;

  constructor(addr: string) {
    const transport = createGrpcTransport({
      baseUrl: `http://${addr}`,
    });
    this.client = createClient(MarketData, transport);
  }

  async *subscribe(symbol: string): AsyncIterable<BookEvent> {
    this.abortController = new AbortController();

    const stream = this.client.subscribeBook(
      { symbol },
      { signal: this.abortController.signal }
    );

    for await (const event of stream) {
      yield event;
    }
  }

  cancel(): void {
    this.abortController?.abort();
    this.abortController = null;
  }
}
