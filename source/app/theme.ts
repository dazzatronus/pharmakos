export const theme = {
  colors: {
    primary: "blue",
    secondary: "cyan",
    success: "green",
    warning: "yellow",
    error: "red",
    muted: "gray",
    text: "white",
    background: "black",
  },
  borders: {
    default: "single" as const,
    focused: "double" as const,
  },
  spacing: {
    xs: 1,
    sm: 2,
    md: 3,
    lg: 4,
  },
} as const;

export type Theme = typeof theme;
