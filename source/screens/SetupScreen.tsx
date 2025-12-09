import React, { useState } from "react";
import { Box, Text, useInput } from "ink";
import TextInput from "ink-text-input";
import { TitleBar } from "../components/layout/TitleBar.js";
import { saveCredentials, startOAuthFlow } from "../sync/gmail/oauth.js";

interface SetupScreenProps {
  onComplete: () => void;
}

type Step = "intro" | "client_id" | "client_secret" | "oauth" | "complete";

export function SetupScreen({ onComplete }: SetupScreenProps) {
  const [step, setStep] = useState<Step>("intro");
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [error, setError] = useState<string | null>(null);

  useInput((input, key) => {
    if (step === "intro" && key.return) {
      setStep("client_id");
    }
  });

  const handleClientIdSubmit = (value: string) => {
    if (value.trim()) {
      setClientId(value.trim());
      setStep("client_secret");
    }
  };

  const handleClientSecretSubmit = async (value: string) => {
    if (value.trim()) {
      setClientSecret(value.trim());
      setStep("oauth");

      try {
        await saveCredentials({ clientId, clientSecret: value.trim() });
        await startOAuthFlow();
        setStep("complete");
        setTimeout(onComplete, 1500);
      } catch (err) {
        setError(err instanceof Error ? err.message : "OAuth failed");
        setStep("client_id");
      }
    }
  };

  return (
    <Box flexDirection="column" padding={1}>
      <TitleBar title="Pharmakos Setup" />

      <Box flexDirection="column" marginTop={1} paddingX={2}>
        {step === "intro" && (
          <>
            <Text bold color="cyan">
              Welcome to Pharmakos!
            </Text>
            <Text> </Text>
            <Text>Before we start, you need to set up Gmail API access:</Text>
            <Text> </Text>
            <Text color="gray">1. Go to https://console.cloud.google.com/</Text>
            <Text color="gray">2. Create a new project named "Pharmakos"</Text>
            <Text color="gray">3. Enable the Gmail API (APIs & Services → Library)</Text>
            <Text color="gray">4. Configure OAuth consent screen (External, add your email as test user)</Text>
            <Text color="gray">5. Create OAuth credentials (Desktop app type)</Text>
            <Text color="gray">6. Copy the Client ID and Client Secret</Text>
            <Text> </Text>
            <Text color="green">Press Enter when ready...</Text>
          </>
        )}

        {step === "client_id" && (
          <>
            <Text bold>Enter your Google OAuth Client ID:</Text>
            {error && <Text color="red">{error}</Text>}
            <Box marginTop={1}>
              <Text color="green">{"> "}</Text>
              <TextInput value={clientId} onChange={setClientId} onSubmit={handleClientIdSubmit} />
            </Box>
          </>
        )}

        {step === "client_secret" && (
          <>
            <Text bold>Enter your Google OAuth Client Secret:</Text>
            <Box marginTop={1}>
              <Text color="green">{"> "}</Text>
              <TextInput
                value={clientSecret}
                onChange={setClientSecret}
                onSubmit={handleClientSecretSubmit}
                mask="*"
              />
            </Box>
          </>
        )}

        {step === "oauth" && (
          <>
            <Text color="yellow">Opening browser for authentication...</Text>
            <Text color="gray">Please complete the OAuth flow in your browser.</Text>
          </>
        )}

        {step === "complete" && (
          <>
            <Text color="green" bold>
              Authentication successful!
            </Text>
            <Text>Starting Pharmakos...</Text>
          </>
        )}
      </Box>
    </Box>
  );
}
