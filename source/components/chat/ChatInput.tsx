import React, { useState } from "react";
import { Box, Text, useInput } from "ink";
import TextInput from "ink-text-input";
import { theme } from "../../app/theme.js";

interface ChatInputProps {
  onSubmit: (message: string) => void;
  disabled?: boolean;
  placeholder?: string;
}

export function ChatInput({ onSubmit, disabled = false, placeholder }: ChatInputProps) {
  const [value, setValue] = useState("");

  useInput(
    (input, key) => {
      if (key.return && value.trim() && !disabled) {
        onSubmit(value.trim());
        setValue("");
      }
    },
    { isActive: !disabled }
  );

  return (
    <Box
      borderStyle={theme.borders.default}
      borderColor={disabled ? theme.colors.muted : theme.colors.primary}
      paddingX={1}
    >
      <Text color={disabled ? theme.colors.muted : theme.colors.success}>{"> "}</Text>
      <TextInput
        value={value}
        onChange={setValue}
        placeholder={disabled ? "Agent thinking..." : placeholder || "Ask about your emails..."}
        focus={!disabled}
      />
    </Box>
  );
}
