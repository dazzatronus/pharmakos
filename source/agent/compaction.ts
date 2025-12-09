import Anthropic from "@anthropic-ai/sdk";
import type { ChatMessage } from "../types/chat.js";

const MODEL = "claude-sonnet-4-5-20250929";

export interface CompactionConfig {
  maxContextTokens: number;
  targetTokens: number;
  preserveRecentMessages: number;
  preserveToolCalls: boolean;
}

export const DEFAULT_COMPACTION_CONFIG: CompactionConfig = {
  maxContextTokens: 160000, // 80% of 200k context
  targetTokens: 80000, // 40% target after compaction
  preserveRecentMessages: 10,
  preserveToolCalls: true,
};

const anthropic = new Anthropic();

export class ContextManager {
  private messages: ChatMessage[] = [];
  private totalTokens: number = 0;
  private config: CompactionConfig;

  constructor(config: CompactionConfig = DEFAULT_COMPACTION_CONFIG) {
    this.config = config;
  }

  addMessage(message: ChatMessage): void {
    this.messages.push(message);
    this.totalTokens += this.estimateTokens(message);
  }

  private estimateTokens(message: ChatMessage): number {
    // Rough estimate: 4 chars per token
    let chars = message.content.length;
    if (message.toolCalls) {
      chars += message.toolCalls.reduce(
        (sum, tc) => sum + JSON.stringify(tc.input).length + (tc.output?.length || 0),
        0
      );
    }
    return Math.ceil(chars / 4);
  }

  shouldCompact(): boolean {
    return this.totalTokens >= this.config.maxContextTokens;
  }

  async compact(): Promise<ChatMessage[]> {
    if (!this.shouldCompact()) {
      return this.messages;
    }

    const recentMessages = this.messages.slice(-this.config.preserveRecentMessages);
    const olderMessages = this.messages.slice(0, -this.config.preserveRecentMessages);

    if (olderMessages.length === 0) {
      return this.messages;
    }

    // Generate summary of older messages
    const summaryPrompt = `Summarize the following conversation history, preserving:
1. Key decisions and actions taken
2. Important email operations (archives, labels applied)
3. User preferences expressed
4. Current task context

Conversation to summarize:
${olderMessages.map((m) => `[${m.role}]: ${m.content}`).join("\n")}

Provide a concise summary that captures the essential context.`;

    const response = await anthropic.messages.create({
      model: MODEL,
      max_tokens: 1024,
      messages: [{ role: "user", content: summaryPrompt }],
    });

    const summaryContent = response.content[0];
    const summary = summaryContent.type === "text" ? summaryContent.text : "";

    // Create summary message
    const summaryMessage: ChatMessage = {
      id: `summary-${Date.now()}`,
      role: "assistant",
      content: `[Previous conversation summary]\n${summary}`,
      timestamp: Date.now(),
    };

    // Replace older messages with summary
    this.messages = [summaryMessage, ...recentMessages];
    this.totalTokens = this.messages.reduce((sum, m) => sum + this.estimateTokens(m), 0);

    return this.messages;
  }

  getMessages(): ChatMessage[] {
    return this.messages;
  }

  getTokenCount(): number {
    return this.totalTokens;
  }

  clear(): void {
    this.messages = [];
    this.totalTokens = 0;
  }
}
