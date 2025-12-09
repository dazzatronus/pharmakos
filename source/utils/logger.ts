import * as fs from "fs";
import * as path from "path";

const LOG_FILE = path.join(process.cwd(), "pharmakos.log");

export type LogLevel = "debug" | "info" | "warn" | "error";
export type LogCategory = "app" | "sync" | "oauth" | "db" | "agent" | "triage" | "tool";

const LEVEL_LABELS: Record<LogLevel, string> = {
  debug: "DEBUG",
  info: "INFO",
  warn: "WARN",
  error: "ERROR",
};

function formatData(data: unknown): string {
  if (data === undefined) return "";
  if (typeof data === "object") {
    try {
      return " " + JSON.stringify(data);
    } catch {
      return " [unserializable]";
    }
  }
  return " " + String(data);
}

export function log(
  level: LogLevel,
  category: LogCategory,
  message: string,
  data?: unknown
): void {
  const timestamp = new Date().toISOString();
  const levelLabel = LEVEL_LABELS[level];
  const dataStr = formatData(data);

  const line = `[${timestamp}] [${levelLabel}] [${category}] ${message}${dataStr}\n`;
  fs.appendFileSync(LOG_FILE, line);
}

// Convenience methods
export const debug = (category: LogCategory, message: string, data?: unknown) =>
  log("debug", category, message, data);

export const info = (category: LogCategory, message: string, data?: unknown) =>
  log("info", category, message, data);

export const warn = (category: LogCategory, message: string, data?: unknown) =>
  log("warn", category, message, data);

export const error = (category: LogCategory, message: string, data?: unknown) =>
  log("error", category, message, data);

export function clearLog(): void {
  fs.writeFileSync(LOG_FILE, "");
}

// Clear log on startup
clearLog();
info("app", "Pharmakos starting...");
