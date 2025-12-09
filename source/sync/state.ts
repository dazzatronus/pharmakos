import * as fs from "fs/promises";
import * as path from "path";
import { debug, info } from "../utils/logger.js";

const CONFIG_DIR = path.join(process.env.HOME || "~", ".pharmakos");
const SYNC_STATE_PATH = path.join(CONFIG_DIR, "sync.json");

export interface StoredSyncState {
  historyId?: string;
  lastSync?: number;
}

export async function loadSyncState(): Promise<StoredSyncState> {
  try {
    const data = await fs.readFile(SYNC_STATE_PATH, "utf-8");
    return JSON.parse(data) as StoredSyncState;
  } catch {
    return {};
  }
}

export async function saveSyncState(state: StoredSyncState): Promise<void> {
  await fs.mkdir(CONFIG_DIR, { recursive: true });
  await fs.writeFile(SYNC_STATE_PATH, JSON.stringify(state, null, 2));
}
