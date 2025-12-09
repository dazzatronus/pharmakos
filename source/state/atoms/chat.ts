import { atom } from "jotai";
import type { ChatMessage } from "../../types/chat.js";

export const chatMessagesAtom = atom<ChatMessage[]>([
  {
    id: "welcome",
    role: "assistant",
    content: "Welcome to Pharmakos. How can I help you manage your email today?",
    timestamp: Date.now(),
  },
]);

export const isAgentThinkingAtom = atom(false);
