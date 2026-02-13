import React from "react";
import { Box, Text } from "ink";
import type { ConnectionStatus } from "../hooks/useOrderBook.js";

interface HeaderProps {
  symbol: string;
  status: ConnectionStatus;
  lastSeq: bigint;
  levels: number;
  tickSize: number;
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

export function Header({
  symbol,
  status,
  lastSeq,
  levels,
  tickSize,
}: HeaderProps) {
  return (
    <Box
      flexDirection="row"
      justifyContent="space-between"
      borderStyle="single"
      paddingX={1}
    >
      <Text bold color="cyan">
        {symbol || "---"}
      </Text>
      <Text color={statusColors[status]}>{statusLabels[status]}</Text>
      <Text>seq: {lastSeq.toString()}</Text>
      <Text>levels: {levels}</Text>
      <Text>tick: {tickSize}</Text>
    </Box>
  );
}
