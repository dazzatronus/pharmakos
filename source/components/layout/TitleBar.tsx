import React from "react";
import { Box, Text } from "ink";
import { theme } from "../../app/theme.js";

interface TitleBarProps {
  title: string;
  mode?: "chat" | "split" | "setup";
}

export function TitleBar({ title, mode = "chat" }: TitleBarProps) {
  return (
    <Box
      borderStyle="single"
      borderColor={theme.colors.primary}
      paddingX={1}
      justifyContent="space-between"
    >
      <Text bold color={theme.colors.primary}>
        {title}
      </Text>
      {mode && (
        <Text color={theme.colors.muted}>
          [{mode.toUpperCase()}]
        </Text>
      )}
    </Box>
  );
}
