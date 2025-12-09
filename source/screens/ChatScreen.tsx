import React, { useState } from "react";
import { Box, useInput, useApp } from "ink";
import { useAtom } from "jotai";
import { TitleBar } from "../components/layout/TitleBar.js";
import { StatusBar } from "../components/layout/StatusBar.js";
import { ChatHistory } from "../components/chat/ChatHistory.js";
import { ChatInput } from "../components/chat/ChatInput.js";
import { EmailPreview } from "../components/email/EmailPreview.js";
import { useAgent } from "../state/hooks/useAgent.js";
import { useSync } from "../state/hooks/useSync.js";
import { syncStateAtom } from "../state/atoms/sync.js";
import { unreadCountAtom, selectedEmailIdAtom } from "../state/atoms/emails.js";

export function ChatScreen() {
  const { exit } = useApp();
  const { messages, isThinking, sendMessage } = useAgent();
  const { syncState } = useSync();
  const [unreadCount] = useAtom(unreadCountAtom);
  const [selectedEmailId] = useAtom(selectedEmailIdAtom);
  const [showEmailPane, setShowEmailPane] = useState(false);

  useInput((input, key) => {
    if (input === "q" && key.ctrl) {
      exit();
    }
    if (input === "e" && key.ctrl) {
      setShowEmailPane((prev) => !prev);
    }
  });

  return (
    <Box flexDirection="column" height="100%">
      <TitleBar title="Pharmakos" mode={showEmailPane ? "split" : "chat"} />

      <Box flexGrow={1} flexDirection="row">
        <Box flexDirection="column" flexGrow={1} flexBasis={showEmailPane ? "50%" : "100%"}>
          <ChatHistory messages={messages} isAgentThinking={isThinking} />
          <ChatInput onSubmit={sendMessage} disabled={isThinking} />
        </Box>

        {showEmailPane && (
          <Box
            flexDirection="column"
            flexBasis="50%"
            borderStyle="single"
            borderColor="gray"
            marginLeft={1}
          >
            <EmailPreview emailId={selectedEmailId} />
          </Box>
        )}
      </Box>

      <StatusBar
        syncStatus={syncState.status}
        syncMessage={syncState.message}
        progress={syncState.progress}
        unreadCount={unreadCount}
        lastSync={syncState.lastSync}
        shortcuts={[
          { key: "Ctrl+E", label: "Toggle email" },
          { key: "Ctrl+Q", label: "Quit" },
        ]}
      />
    </Box>
  );
}
