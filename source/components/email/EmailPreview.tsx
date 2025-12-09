import React from "react";
import { Box, Text } from "ink";
import { theme } from "../../app/theme.js";

interface EmailPreviewProps {
  emailId: string | null;
}

export function EmailPreview({ emailId }: EmailPreviewProps) {
  if (!emailId) {
    return (
      <Box flexDirection="column" padding={1} justifyContent="center" alignItems="center" flexGrow={1}>
        <Text color={theme.colors.muted}>No email selected</Text>
        <Text color={theme.colors.muted} dimColor>
          Use chat to search and select emails
        </Text>
      </Box>
    );
  }

  // TODO: Fetch email content from database
  return (
    <Box flexDirection="column" padding={1}>
      <Text bold>Email Preview</Text>
      <Text color={theme.colors.muted}>ID: {emailId}</Text>
      <Text color={theme.colors.muted}>Content loading...</Text>
    </Box>
  );
}
