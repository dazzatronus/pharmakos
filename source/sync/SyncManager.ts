import { Worker } from "worker_threads";
import * as path from "path";
import { fileURLToPath } from "url";
import type {
  MainToWorkerMessage,
  WorkerToMainMessage,
  SyncState,
  EmailWithVector,
} from "./protocol.js";
import { loadSyncState, saveSyncState, type StoredSyncState } from "./state.js";
import { loadTokens, saveTokens, loadCredentials } from "./gmail/oauth.js";
import { insertEmails } from "../db/queries/emails.js";
import { debug, info, warn, error } from "../utils/logger.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

type SyncEventListener = (state: SyncState) => void;

export class SyncManager {
  private worker: Worker | null = null;
  private state: SyncState = { status: "idle", progress: 0 };
  private listeners: Set<SyncEventListener> = new Set();
  private pendingEmails: EmailWithVector[] = [];
  private storedState: StoredSyncState = {};

  async initialize(): Promise<void> {
    info("sync", "Initializing SyncManager");
    const tokens = await loadTokens();
    const credentials = await loadCredentials();
    this.storedState = await loadSyncState();

    if (!tokens || !credentials) {
      error("sync", "Missing tokens or credentials");
      throw new Error("Missing credentials. Please run setup first.");
    }

    if (!tokens || !credentials) {
      error("sync", "Missing tokens or credentials");
      throw new Error("Missing credentials. Please run setup first.");
    }

    debug("sync", "Creating worker thread");
    
    // Determine worker path based on environment
    const isTs = path.extname(import.meta.url) === ".ts";
    const workerFile = isTs ? "worker.ts" : "worker.js";
    const workerPath = path.join(__dirname, workerFile);

    debug("sync", `Using worker file: ${workerPath}`);

    this.worker = new Worker(workerPath, {
      workerData: {},
      execArgv: isTs ? ["--import", "tsx/esm"] : undefined,
    });

    this.worker.on("message", this.handleWorkerMessage.bind(this));
    this.worker.on("error", (err) => {
      error("sync", "Worker error", err.message);
      this.updateState({ status: "error", error: err.message });
    });
    this.worker.on("exit", (code) => {
      if (code !== 0) {
        error("sync", `Worker exited with code ${code}`);
        this.updateState({ status: "error", error: `Worker exited with code ${code}` });
      } else {
        debug("sync", "Worker exited normally");
      }
    });

    // ... (worker setup code)

    debug("sync", "Sending credentials to worker");
    this.send({
      type: "SET_CREDENTIALS",
      payload: {
        clientId: credentials.clientId,
        clientSecret: credentials.clientSecret,
        accessToken: tokens.accessToken,
        refreshToken: tokens.refreshToken,
        expiry: tokens.expiry,
      },
    });
    info("sync", "SyncManager initialized");
  }

  private send(message: MainToWorkerMessage): void {
    this.worker?.postMessage(message);
  }

  private updateState(updates: Partial<SyncState>): void {
    this.state = { ...this.state, ...updates };
    this.notifyListeners();
  }

  private notifyListeners(): void {
    for (const listener of this.listeners) {
      listener(this.state);
    }
  }

  private async handleWorkerMessage(message: WorkerToMainMessage): Promise<void> {
    debug("sync", `Received worker message: ${message.type}`);
    switch (message.type) {
      case "SYNC_STARTED":
        info("sync", "Sync started");
        this.updateState({ status: "syncing", progress: 0, phase: "initializing" });
        break;

      case "SYNC_PROGRESS": {
        const { phase, current, total, message: syncMessage } = message.payload;
        const progress = total > 0 ? current / total : 0;
        debug("sync", `Progress: ${phase} ${current}/${total} (${Math.round(progress * 100)}%)`);
        this.updateState({ phase, progress, message: syncMessage });
        break;
      }

      case "EMAILS_FETCHED": {
        this.pendingEmails.push(...message.payload.emails);
        debug("sync", `Emails fetched: ${message.payload.emails.length}, pending: ${this.pendingEmails.length}`);

        // Index in batches
        if (this.pendingEmails.length >= 100 || !message.payload.hasMore) {
          await this.indexPendingEmails();
        }
        break;
      }

      case "SYNC_COMPLETE":
        info("sync", `Sync complete: ${message.payload.newEmails} new, ${message.payload.updatedEmails} updated`);
        // Index any remaining emails
        await this.indexPendingEmails();
        
        // Save new history ID
        if (message.payload.historyId) {
          this.storedState.historyId = message.payload.historyId;
          this.storedState.lastSync = Date.now();
          await saveSyncState(this.storedState);
        }

        this.updateState({
          status: "idle",
          lastSync: new Date(),
          progress: 1,
          phase: "complete",
          stats: {
            newEmails: message.payload.newEmails,
            updatedEmails: message.payload.updatedEmails,
            deletedEmails: 0,
            errors: 0,
          },
        });
        break;

      case "SYNC_ERROR":
        error("sync", `Sync error: ${message.payload.error}`);
        this.updateState({
          status: "error",
          error: message.payload.error,
        });
        break;

      case "TOKEN_REFRESHED":
        info("sync", "Token refreshed, saving");
        const currentTokens = await loadTokens();
        if (currentTokens) {
          await saveTokens({
            ...currentTokens,
            accessToken: message.payload.accessToken,
            expiry: message.payload.expiry,
          });
        }
        break;

      case "LABELS_PUSHED":
        debug("sync", `Labels pushed: ${message.payload.emailId} success=${message.payload.success}`);
        break;
    }
  }

  private async indexPendingEmails(): Promise<void> {
    if (this.pendingEmails.length === 0) return;

    const toIndex = this.pendingEmails.splice(0);
    debug("sync", `Indexing ${toIndex.length} emails to database`);
    await insertEmails(
      toIndex.map((e) => ({
        email: e,
        vector: e.vector,
      }))
    );
    info("sync", `Indexed ${toIndex.length} emails`);
  }

  subscribe(listener: SyncEventListener): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => this.listeners.delete(listener);
  }

  getState(): SyncState {
    return this.state;
  }

  async startSmartSync(): Promise<void> {
    const TARGET_COUNT = 10000;
    let count = 0;
    
    try {
      const { getEmailCount } = await import("../db/queries/emails.js");
      count = await getEmailCount();
      debug("sync", `Smart Sync: Database has ${count} emails`);
    } catch (err) {
      warn("sync", "Smart Sync: Failed to check email count", err);
    }

    if (count < TARGET_COUNT) {
      info("sync", `Backfill needed (${count}/${TARGET_COUNT}), starting full sync`);
      return this.startSync(true);
    } else {
      info("sync", `Target reached (${count}/${TARGET_COUNT}), starting incremental sync`);
      return this.startSync(false);
    }
  }

  async startSync(fullSync: boolean = false): Promise<void> {
    if (this.state.status === "syncing") {
      warn("sync", "Sync already in progress, ignoring start request");
      return;
    }

    info("sync", `Starting sync (fullSync: ${fullSync})`);
    
    // Get existing IDs for resume/dedupe support
    let existingIds: string[] = [];
    try {
      const { getAllEmailIds } = await import("../db/queries/emails.js");
      existingIds = await getAllEmailIds();
      debug("sync", `Found ${existingIds.length} existing emails in DB`);
    } catch (err) {
      warn("sync", "Failed to load existing IDs", err);
    }

    this.pendingEmails = [];
    this.send({ 
      type: "START_SYNC", 
      payload: { 
        fullSync, 
        historyId: !fullSync ? this.storedState.historyId : undefined,
        existingIds
      } 
    });
  }

  stopSync(): void {
    info("sync", "Stopping sync");
    this.send({ type: "STOP_SYNC" });
  }

  pushLabels(emailId: string, addLabels: string[], removeLabels: string[]): void {
    debug("sync", `Requesting label push for ${emailId}`);
    this.send({ type: "PUSH_LABELS", payload: { emailId, addLabels, removeLabels } });
  }

  async shutdown(): Promise<void> {
    info("sync", "Shutting down SyncManager");
    if (this.worker) {
      await this.worker.terminate();
      this.worker = null;
    }
    debug("sync", "SyncManager shutdown complete");
  }
}

// Singleton instance
let syncManager: SyncManager | null = null;

export async function getSyncManager(): Promise<SyncManager> {
  if (!syncManager) {
    syncManager = new SyncManager();
    await syncManager.initialize();
  }
  return syncManager;
}
