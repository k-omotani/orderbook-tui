import React from "react";
import { Box, Text } from "ink";
import type { PriceLevel } from "../store/types.js";

interface OrderBookProps {
  bids: PriceLevel[];
  asks: PriceLevel[];
  levels: number;
  tickSize: number;
}

function formatPrice(priceTicks: bigint, tickSize: number): string {
  const price = Number(priceTicks) * tickSize;
  return price.toFixed(tickSize < 1 ? Math.ceil(-Math.log10(tickSize)) : 0);
}

function formatSize(size: bigint): string {
  return size.toString().padStart(8, " ");
}

export function OrderBook({ bids, asks, levels, tickSize }: OrderBookProps) {
  const displayBids = bids.slice(0, levels);
  const displayAsks = asks.slice(0, levels);

  // Calculate spread
  const bestBid = displayBids[0]?.priceTicks ?? 0n;
  const bestAsk = displayAsks[0]?.priceTicks ?? 0n;
  const spread = bestAsk > 0n && bestBid > 0n ? bestAsk - bestBid : 0n;
  const mid =
    bestAsk > 0n && bestBid > 0n ? (Number(bestBid) + Number(bestAsk)) / 2 : 0;

  // Pad arrays to match levels
  while (displayBids.length < levels) {
    displayBids.push({ priceTicks: 0n, size: 0n });
  }
  while (displayAsks.length < levels) {
    displayAsks.push({ priceTicks: 0n, size: 0n });
  }

  return (
    <Box flexDirection="column">
      {/* Spread bar */}
      <Box justifyContent="center" marginY={1}>
        <Text color="white" backgroundColor="blue">
          {" "}
          SPREAD: {formatPrice(spread, tickSize)} | MID:{" "}
          {(mid * tickSize).toFixed(
            tickSize < 1 ? Math.ceil(-Math.log10(tickSize)) : 0
          )}{" "}
        </Text>
      </Box>

      {/* Order book table */}
      <Box flexDirection="row" justifyContent="center">
        {/* BID side */}
        <Box flexDirection="column" marginRight={2}>
          <Box justifyContent="center">
            <Text bold color="green">
              {"      SIZE     PRICE"}
            </Text>
          </Box>
          {displayBids.map((level, i) => (
            <Box key={`bid-${i}`}>
              {level.priceTicks > 0n ? (
                <Text color="green">
                  {formatSize(level.size)} {formatPrice(level.priceTicks, tickSize).padStart(10, " ")}
                </Text>
              ) : (
                <Text color="gray">{"                    "}</Text>
              )}
            </Box>
          ))}
        </Box>

        {/* Separator */}
        <Box flexDirection="column">
          <Text> </Text>
          {displayBids.map((_, i) => (
            <Text key={`sep-${i}`} color="gray">
              |
            </Text>
          ))}
        </Box>

        {/* ASK side */}
        <Box flexDirection="column" marginLeft={2}>
          <Box justifyContent="center">
            <Text bold color="red">
              {"PRICE     SIZE      "}
            </Text>
          </Box>
          {displayAsks.map((level, i) => (
            <Box key={`ask-${i}`}>
              {level.priceTicks > 0n ? (
                <Text color="red">
                  {formatPrice(level.priceTicks, tickSize).padEnd(10, " ")} {formatSize(level.size)}
                </Text>
              ) : (
                <Text color="gray">{"                    "}</Text>
              )}
            </Box>
          ))}
        </Box>
      </Box>
    </Box>
  );
}
