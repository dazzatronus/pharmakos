export interface ToolCall {
  name: string;
  input: unknown;
  output?: string;
  status: "pending" | "done" | "error";
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: number;
  toolCalls?: ToolCall[];
}
