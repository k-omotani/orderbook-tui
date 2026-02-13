import React from "react";
import { Box, Text } from "ink";
import type { UpdateLogEntry } from "../store/types.js";

interface EventLogProps {
  entries: UpdateLogEntry[];
  tickSize: number;
}

function formatPrice(priceTicks: bigint, tickSize: number): string {
  const price = Number(priceTicks) * tickSize;
  return price.toFixed(tickSize < 1 ? Math.ceil(-Math.log10(tickSize)) : 0);
}

export function EventLog({ entries, tickSize }: EventLogProps) {
  if (entries.length === 0) {
    return (
      <Box borderStyle="single" paddingX={1}>
        <Text color="gray">Waiting for updates...</Text>
      </Box>
    );
  }

  return (
    <Box flexDirection="column" borderStyle="single" paddingX={1}>
      <Text bold>Recent Updates</Text>
      {entries.map((entry, i) => (
        <Box key={`${entry.seq}-${i}`}>
          <Text color={entry.side === "BID" ? "green" : "red"}>
            [{entry.symbol.padEnd(6, " ")}]{" "}
            {entry.side.padEnd(3, " ")}{" "}
            {entry.action.padEnd(6, " ")}{" "}
            {formatPrice(entry.priceTicks, tickSize).padStart(10, " ")} @{" "}
            {entry.size.toString().padStart(8, " ")}
          </Text>
        </Box>
      ))}
    </Box>
  );
}
