import React, { useState, useEffect } from "react";
import { Box, Text } from "ink";
import { Provider as JotaiProvider } from "jotai";
import { ChatScreen } from "../screens/ChatScreen.js";
import { SetupScreen } from "../screens/SetupScreen.js";
import { checkAuth } from "../sync/gmail/oauth.js";
import { initializeDatabase } from "../db/index.js";

type Screen = "loading" | "setup" | "chat";

export function App() {
  const [screen, setScreen] = useState<Screen>("loading");

  useEffect(() => {
    async function init() {
      await initializeDatabase();
      const isAuthenticated = await checkAuth();
      setScreen(isAuthenticated ? "chat" : "setup");
    }
    init();
  }, []);

  return (
    <JotaiProvider>
      {screen === "loading" && (
        <Box flexDirection="column" padding={1}>
          <Text>Loading...</Text>
        </Box>
      )}
      {screen === "setup" && <SetupScreen onComplete={() => setScreen("chat")} />}
      {screen === "chat" && <ChatScreen />}
    </JotaiProvider>
  );
}
