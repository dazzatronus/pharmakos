import React from "react";
import { Box, Text } from "ink";
import { ChatMessage as ChatMessageComponent } from "./ChatMessage.js";
import { Spinner } from "../common/Spinner.js";
import type { ChatMessage } from "../../types/chat.js";

interface ChatHistoryProps {
  messages: ChatMessage[];
  isAgentThinking?: boolean;
}

export function ChatHistory({ messages, isAgentThinking = false }: ChatHistoryProps) {
  return (
    <Box flexDirection="column" flexGrow={1} paddingX={1} paddingY={1} overflowY="hidden">
      {messages.map((message) => (
        <ChatMessageComponent key={message.id} message={message} />
      ))}
      {isAgentThinking && (
        <Box gap={1} marginTop={1}>
          <Spinner />
          <Text color="gray" italic>
            Thinking...
          </Text>
        </Box>
      )}
    </Box>
  );
}
