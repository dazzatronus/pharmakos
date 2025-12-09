import React from "react";
import { Box, Text } from "ink";
import { theme } from "../../app/theme.js";
import type { ChatMessage as ChatMessageType } from "../../types/chat.js";

interface ChatMessageProps {
  message: ChatMessageType;
}

export function ChatMessage({ message }: ChatMessageProps) {
  const isUser = message.role === "user";

  return (
    <Box flexDirection="column" marginBottom={1}>
      <Text bold color={isUser ? theme.colors.primary : theme.colors.success}>
        {isUser ? "You" : "Pharmakos"}
      </Text>
      <Box marginLeft={2}>
        <Text wrap="wrap">{message.content}</Text>
      </Box>
      {message.toolCalls && message.toolCalls.length > 0 && (
        <Box marginLeft={2} marginTop={1} gap={1}>
          {message.toolCalls.map((tc, i) => (
            <Text key={i} color={tc.status === "done" ? theme.colors.success : theme.colors.warning}>
              [{tc.name}]
            </Text>
          ))}
        </Box>
      )}
    </Box>
  );
}
