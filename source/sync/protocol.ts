import type { Email, TriageCategory, TriageAction } from "../types/email.js";

// Main thread -> Worker messages
export type MainToWorkerMessage =
  | { type: "START_SYNC"; payload: { fullSync: boolean; historyId?: string; existingIds?: string[] } }
  | { type: "STOP_SYNC" }
  | {
      type: "PUSH_LABELS";
      payload: { emailId: string; addLabels: string[]; removeLabels: string[] };
    }
  | {
      type: "SET_CREDENTIALS";
      payload: {
        clientId: string;
        clientSecret: string;
        accessToken: string;
        refreshToken: string;
        expiry: number;
      };
    };

// Worker -> Main thread messages
export type WorkerToMainMessage =
  | { type: "SYNC_STARTED"; payload: { historyId: string } }
  | {
      type: "SYNC_PROGRESS";
      payload: { phase: SyncPhase; current: number; total: number; message?: string };
    }
  | {
      type: "SYNC_COMPLETE";
      payload: { newEmails: number; updatedEmails: number; historyId: string };
    }
  | { type: "SYNC_ERROR"; payload: { error: string; recoverable: boolean } }
  | {
      type: "EMAILS_FETCHED";
      payload: { emails: EmailWithVector[]; hasMore: boolean };
    }
  | { type: "LABELS_PUSHED"; payload: { emailId: string; success: boolean } }
  | {
      type: "TOKEN_REFRESHED";
      payload: { accessToken: string; expiry: number };
    };

export type SyncPhase =
  | "initializing"
  | "fetching_messages"
  | "parsing_content"
  | "generating_embeddings"
  | "indexing"
  | "complete";

export interface EmailWithVector extends Email {
  vector: number[];
}

export interface SyncStats {
  newEmails: number;
  updatedEmails: number;
  deletedEmails: number;
  errors: number;
}

export interface SyncState {
  status: "idle" | "syncing" | "error";
  phase?: SyncPhase;
  progress: number;
  message?: string;
  lastSync?: Date;
  error?: string;
  stats?: SyncStats;
}
