#!/usr/bin/env node
import React from "react";
import { render } from "ink";
import meow from "meow";
import { App } from "./App.js";
import { GrpcDataSource } from "./datasource/GrpcDataSource.js";

const cli = meow(
  `
  Usage
    $ md-viewer [options]

  Options
    --symbols, -s  Comma-separated list of symbols to subscribe (default: TEST1,TEST2,TEST3)
    --addr, -a     Server address (default: localhost:50051)
    --levels, -l   Number of price levels to display (default: 15)
    --tickSize, -t Tick size for price formatting (default: 1)

  Examples
    $ md-viewer --symbols=BTC-USD,ETH-USD --addr=localhost:50051
`,
  {
    importMeta: import.meta,
    flags: {
      symbols: {
        type: "string",
        shortFlag: "s",
        default: "TEST1,TEST2,TEST3",
      },
      addr: {
        type: "string",
        shortFlag: "a",
        default: "localhost:50051",
      },
      levels: {
        type: "number",
        shortFlag: "l",
        default: 15,
      },
      tickSize: {
        type: "number",
        shortFlag: "t",
        default: 1,
      },
    },
  }
);

const { symbols: symbolsStr, addr, levels, tickSize } = cli.flags;

const symbols = symbolsStr.split(",").map((s) => s.trim());

// Create a data source for each symbol
const dataSources = new Map<string, GrpcDataSource>();
for (const symbol of symbols) {
  dataSources.set(symbol, new GrpcDataSource(addr));
}

render(
  <App dataSources={dataSources} symbols={symbols} levels={levels} tickSize={tickSize} />
);
