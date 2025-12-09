import React from "react";
import { Box, Text } from "ink";
import { Spinner } from "../common/Spinner.js";
import { theme } from "../../app/theme.js";

interface Shortcut {
  key: string;
  label: string;
}

interface StatusBarProps {
  syncStatus: "idle" | "syncing" | "error";
  syncMessage?: string;
  progress?: number;
  unreadCount: number;
  lastSync?: Date;
  shortcuts?: Shortcut[];
}

export function StatusBar({ syncStatus, syncMessage, progress, unreadCount, lastSync, shortcuts = [] }: StatusBarProps) {
  // ... (formatLastSync implementation remains same) ...
  const formatLastSync = (date: Date) => {
    const now = new Date();
    const diff = now.getTime() - date.getTime();
    const minutes = Math.floor(diff / 60000);
    if (minutes < 1) return "just now";
    if (minutes < 60) return `${minutes}m ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h ago`;
    return date.toLocaleDateString();
  };

  return (
    <Box
      borderStyle="single"
      borderColor={theme.colors.muted}
      paddingX={1}
      justifyContent="space-between"
    >
      <Box gap={2}>
        {syncStatus === "syncing" && (
          <Box gap={1}>
            <Spinner />
            <Text color={theme.colors.warning}>
              {syncMessage || "Syncing..."}
              {progress !== undefined && progress >= 0 && ` (${Math.round(progress * 100)}%)`}
            </Text>
          </Box>
        )}
        {syncStatus === "idle" && lastSync && (
          <Text color={theme.colors.muted}>Synced {formatLastSync(lastSync)}</Text>
        )}
        {syncStatus === "error" && <Text color={theme.colors.error}>Sync error</Text>}
        {syncStatus === "idle" && !lastSync && (
          <Text color={theme.colors.muted}>Not synced</Text>
        )}
      </Box>

      <Box gap={2}>
        {unreadCount > 0 && (
          <Text color={theme.colors.primary} bold>
            {unreadCount} unread
          </Text>
        )}
        {shortcuts.map((s, i) => (
          <Text key={i} color={theme.colors.muted}>
            <Text color={theme.colors.secondary}>{s.key}</Text>: {s.label}
          </Text>
        ))}
      </Box>
    </Box>
  );
}
