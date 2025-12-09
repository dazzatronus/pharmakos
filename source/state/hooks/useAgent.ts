import { useCallback, useState } from "react";
import { useAtom } from "jotai";
import { chatMessagesAtom, isAgentThinkingAtom } from "../atoms/chat.js";
import { runAgent, type AgentMessage } from "../../agent/index.js";
import type { ChatMessage, ToolCall } from "../../types/chat.js";

export function useAgent() {
  const [messages, setMessages] = useAtom(chatMessagesAtom);
  const [isThinking, setIsThinking] = useAtom(isAgentThinkingAtom);

  const sendMessage = useCallback(
    async (content: string) => {
      // Add user message
      const userMessage: ChatMessage = {
        id: `user-${Date.now()}`,
        role: "user",
        content,
        timestamp: Date.now(),
      };

      setMessages((prev) => [...prev, userMessage]);
      setIsThinking(true);

      try {
        // Create assistant message placeholder
        const assistantMessageId = `assistant-${Date.now()}`;
        let assistantContent = "";
        let toolCalls: ToolCall[] = [];

        setMessages((prev) => [
          ...prev,
          {
            id: assistantMessageId,
            role: "assistant",
            content: "",
            timestamp: Date.now(),
            toolCalls: [],
          },
        ]);

        // Convert chat history to Anthropic format
        const history = messages
          .filter((m) => m.role !== "system" && !m.id.startsWith("error-"))
          .map((m): any => {
            if (m.role === "user") {
              return { role: "user", content: m.content };
            } else {
              // Reconstruct assistant message with tool calls if needed
              // For now, simple text content
              return { role: "assistant", content: m.content };
            }
          });

        // Run agent and stream responses
        for await (const agentMessage of runAgent(content, history)) {
          if (agentMessage.type === "text") {
            assistantContent += agentMessage.content;
          } else if (agentMessage.type === "tool_use") {
            toolCalls.push({
              name: agentMessage.toolName!,
              input: agentMessage.toolInput,
              status: "pending",
            });
          } else if (agentMessage.type === "tool_result") {
            // Update tool status
            const toolIndex = toolCalls.findIndex(
              (tc) => tc.name === agentMessage.toolName && tc.status === "pending"
            );
            if (toolIndex !== -1) {
              toolCalls[toolIndex] = {
                ...toolCalls[toolIndex],
                output: agentMessage.content,
                status: agentMessage.isError ? "error" : "done",
              };
            }
          }

          // Update message with current state
          setMessages((prev) =>
            prev.map((msg) =>
              msg.id === assistantMessageId
                ? { ...msg, content: assistantContent, toolCalls: [...toolCalls] }
                : msg
            )
          );
        }
      } catch (error) {
        // Add error message
        setMessages((prev) => [
          ...prev,
          {
            id: `error-${Date.now()}`,
            role: "assistant",
            content: `Error: ${error instanceof Error ? error.message : "Unknown error"}`,
            timestamp: Date.now(),
          },
        ]);
      } finally {
        setIsThinking(false);
      }
    },
    [setMessages, setIsThinking]
  );

  return {
    messages,
    isThinking,
    sendMessage,
  };
}
