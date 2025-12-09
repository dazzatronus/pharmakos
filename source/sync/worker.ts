import { parentPort, workerData } from "worker_threads";
import { google, type gmail_v1 } from "googleapis";
import * as path from "path";
import { fileURLToPath } from "url";
// type imports (safe)
import type { MainToWorkerMessage, WorkerToMainMessage, EmailWithVector, SyncPhase } from "./protocol.js";
import type { Email } from "../types/email.js";

// Dynamic import for encoder to handle ts/js extension
const isTs = path.extname(import.meta.url) === ".ts";
const encoderPath = `./embeddings/encoder.${isTs ? "ts" : "js"}`;
const { generateEmbeddings, emailToEmbeddingText } = await import(encoderPath);

// Dynamic import for logger
const loggerPath = `../utils/logger.${isTs ? "ts" : "js"}`;
const { debug, info, warn, error } = await import(loggerPath);

let gmailClient: gmail_v1.Gmail | null = null;
let shouldStop = false;

function send(message: WorkerToMainMessage) {
  parentPort?.postMessage(message);
}

function sendProgress(phase: SyncPhase, current: number, total: number, message?: string) {
  send({ type: "SYNC_PROGRESS", payload: { phase, current, total, message } });
}

parentPort?.on("message", async (message: MainToWorkerMessage) => {
  debug("sync", `Worker received message: ${message.type}`);
  switch (message.type) {
    case "SET_CREDENTIALS":
      await initializeGmailClient(message.payload);
      break;

    case "START_SYNC":
      shouldStop = false;
      info("sync", `Starting sync (fullSync: ${message.payload.fullSync}, historyId: ${message.payload.historyId})`);
      await runSync(message.payload.fullSync, message.payload.historyId);
      break;

    case "STOP_SYNC":
      info("sync", "Stop sync requested");
      shouldStop = true;
      break;

    case "PUSH_LABELS":
      debug("sync", `Push labels for email: ${message.payload.emailId}`);
      await pushLabels(message.payload);
      break;
  }
});

async function initializeGmailClient(credentials: {
  clientId: string;
  clientSecret: string;
  accessToken: string;
  refreshToken: string;
  expiry: number;
}) {
  info("sync", "Initializing Gmail client");
  const oauth2Client = new google.auth.OAuth2(
    credentials.clientId,
    credentials.clientSecret
  );

  oauth2Client.setCredentials({
    access_token: credentials.accessToken,
    refresh_token: credentials.refreshToken,
    expiry_date: credentials.expiry,
  });

  oauth2Client.on("tokens", (tokens) => {
    info("sync", "OAuth tokens refreshed");
    send({
      type: "TOKEN_REFRESHED",
      payload: {
        accessToken: tokens.access_token!,
        expiry: tokens.expiry_date!,
      },
    });
  });

  gmailClient = google.gmail({ version: "v1", auth: oauth2Client });
  info("sync", "Gmail client initialized successfully");
}

async function runSync(fullSync: boolean, startHistoryId?: string, existingIds: string[] = []) {
  if (!gmailClient) {
    error("sync", "Gmail client not initialized");
    send({
      type: "SYNC_ERROR",
      payload: { error: "Gmail client not initialized", recoverable: true },
    });
    return;
  }

  try {
    info("sync", "Starting sync process");
    sendProgress("initializing", 0, 0, "Starting sync...");
    
    // Get current profile to get newest history ID
    const profile = await gmailClient.users.getProfile({ userId: "me" });
    const newHistoryId = profile.data.historyId;

    send({ type: "SYNC_STARTED", payload: { historyId: newHistoryId || "" } });

    // Phase 1: Get message list
    const messageIds: string[] = [];
    let pageCount = 0;

    if (!fullSync && startHistoryId) {
      debug("sync", `Phase 1: Checking history since ${startHistoryId}`);
      sendProgress("fetching_messages", 0, -1, "Checking history...");
      
      try {
        let pageToken: string | undefined;
        do {
          const response = await gmailClient.users.history.list({
            userId: "me",
            startHistoryId,
            historyTypes: ["messageAdded"],
            pageToken,
          });

          const history = response.data.history || [];
          for (const record of history) {
            if (record.messagesAdded) {
              for (const added of record.messagesAdded) {
                if (added.message?.id) {
                  messageIds.push(added.message.id);
                }
              }
            }
          }
          pageToken = response.data.nextPageToken || undefined;
        } while (pageToken);
        
        info("sync", `History check found ${messageIds.length} new messages`);
      } catch (err: any) {
        if (err.code === 404) {
          warn("sync", "History ID not found (expired), falling back to full sync");
          messageIds.length = 0;
          startHistoryId = undefined;
        } else {
          throw err;
        }
      }
    }

    // Fallback to full list if no history ID or history check failed
    if ((fullSync || !startHistoryId) && messageIds.length === 0) {
      debug("sync", "Phase 1: Fetching full message list");
      sendProgress("fetching_messages", 0, -1, "Fetching message list...");
      
      let pageToken: string | undefined;
      do {
        if (shouldStop) {
          info("sync", "Sync stopped by user");
          return;
        }

        const response = await gmailClient.users.messages.list({
          userId: "me",
          maxResults: 500,
          pageToken,
          labelIds: fullSync ? undefined : ["INBOX"],
        });

        const ids = response.data.messages?.map((m) => m.id!) || [];
        messageIds.push(...ids);
        pageCount++;

        debug("sync", `Fetched page ${pageCount}, total messages: ${messageIds.length}`);
        sendProgress("fetching_messages", messageIds.length, -1, `Found ${messageIds.length} messages...`);

        pageToken = response.data.nextPageToken || undefined;

        // Limit to 10000 emails
        if (messageIds.length >= 10000) {
          info("sync", "Limit reached: 10000 emails");
          break;
        }
      } while (pageToken);
    } 

    info("sync", `Phase 1 complete: Found ${messageIds.length} messages`);
    
    // Deduplicate IDs just in case
    const uniqueIds = Array.from(new Set(messageIds));
    
    // Filter out existing emails (Resume/Dedupe)
    const existingSet = new Set(existingIds);
    const toFetch = uniqueIds.filter(id => !existingSet.has(id));
    
    info("sync", `Skipping ${uniqueIds.length - toFetch.length} existing emails, ${toFetch.length} to fetch`);
    
    // Phase 2: Fetch message details in batches
    const BATCH_SIZE = 25; // Reduced batch size
    const allEmails: Email[] = [];
    let parseFailures = 0;

    debug("sync", "Phase 2: Fetching message details");

    for (let i = 0; i < toFetch.length; i += BATCH_SIZE) {
      if (shouldStop) {
        info("sync", "Sync stopped by user");
        return;
      }

      // Rate limiting: Delay between batches
      if (i > 0) {
        await new Promise(resolve => setTimeout(resolve, 250)); // 250ms delay
      }

      const batch = toFetch.slice(i, i + BATCH_SIZE);
      sendProgress("parsing_content", i, toFetch.length, `Downloading missing emails ${i + 1}-${Math.min(i + BATCH_SIZE, toFetch.length)}...`);

      try {
        const messages = await Promise.all(
          batch.map((id) =>
            gmailClient!.users.messages.get({
              userId: "me",
              id,
              format: "full",
            })
          )
        );

        for (const msg of messages) {
          const email = parseGmailMessage(msg.data);
          if (email) {
            allEmails.push(email);
          } else {
            parseFailures++;
          }
        }
      } catch (err: any) {
         if (err.code === 403 || err.code === 429) {
           warn("sync", "Rate limit hit, retrying batch in 5s...", err.message);
           await new Promise(resolve => setTimeout(resolve, 5000));
           i -= BATCH_SIZE; 
           continue; 
         }
         throw err;
      }

      debug("sync", `Processed batch ${Math.ceil(i / BATCH_SIZE) + 1}, emails parsed: ${allEmails.length}`);
    }

    info("sync", `Phase 2 complete: Parsed ${allEmails.length} emails, ${parseFailures} failures`);

    // Phase 3: Generate embeddings
    debug("sync", "Phase 3: Generating embeddings");
    sendProgress("generating_embeddings", 0, allEmails.length, "Generating embeddings...");

    const EMBED_BATCH_SIZE = 32;
    const emailsWithVectors: EmailWithVector[] = [];

    for (let i = 0; i < allEmails.length; i += EMBED_BATCH_SIZE) {
      if (shouldStop) {
        info("sync", "Sync stopped by user");
        return;
      }

      const batch = allEmails.slice(i, i + EMBED_BATCH_SIZE);
      const texts = batch.map((e) => emailToEmbeddingText(e));

      debug("sync", `Generating embeddings for batch ${Math.ceil(i / EMBED_BATCH_SIZE) + 1}`);
      const vectors = await generateEmbeddings(texts);

      for (let j = 0; j < batch.length; j++) {
        emailsWithVectors.push({
          ...batch[j],
          vector: vectors[j],
        });
      }

      sendProgress("generating_embeddings", i + batch.length, allEmails.length);

      // Send batch to main thread for indexing
      send({
        type: "EMAILS_FETCHED",
        payload: {
          emails: emailsWithVectors.slice(-batch.length),
          hasMore: i + EMBED_BATCH_SIZE < allEmails.length,
        },
      });
    }

    info("sync", `Phase 3 complete: Generated ${emailsWithVectors.length} embeddings`);

    // Complete
    sendProgress("complete", allEmails.length, allEmails.length, "Sync complete!");
    info("sync", `Sync complete: ${allEmails.length} emails processed`);

    send({
      type: "SYNC_COMPLETE",
      payload: {
        newEmails: allEmails.length,
        updatedEmails: 0,
        historyId: newHistoryId || "",
      },
    });
  } catch (err: any) {
    // Log full error details for debugging
    const errorDetails = {
      message: err.message,
      code: err.code,
      errors: err.errors,
      response: err.response?.data,
    };
    error("sync", "Sync failed with details", JSON.stringify(errorDetails, null, 2));

    send({
      type: "SYNC_ERROR",
      payload: {
        error: err instanceof Error ? err.message : "Unknown error",
        recoverable: false,
      },
    });
  }
}

function parseGmailMessage(msg: gmail_v1.Schema$Message): Email | null {
  if (!msg.id || !msg.threadId) return null;

  const headers = msg.payload?.headers || [];
  const getHeader = (name: string) =>
    headers.find((h) => h.name?.toLowerCase() === name.toLowerCase())?.value;

  const fromHeader = getHeader("from") || "";
  const { email: fromEmail, name: fromName } = parseEmailAddress(fromHeader);

  const toHeader = getHeader("to") || "";
  const toEmails = toHeader
    .split(",")
    .map((s) => parseEmailAddress(s.trim()).email)
    .filter(Boolean);

  const ccHeader = getHeader("cc") || "";
  const ccEmails = ccHeader
    ? ccHeader
        .split(",")
        .map((s) => parseEmailAddress(s.trim()).email)
        .filter(Boolean)
    : undefined;

  return {
    id: msg.id,
    threadId: msg.threadId,
    subject: getHeader("subject") || "(No subject)",
    fromEmail,
    fromName,
    toEmails,
    ccEmails,
    date: parseInt(msg.internalDate || "0"),
    snippet: msg.snippet || "",
    bodyText: extractBodyText(msg.payload),
    bodyHtml: extractBodyHtml(msg.payload),
    labels: msg.labelIds || [],
    isUnread: msg.labelIds?.includes("UNREAD") || false,
    isStarred: msg.labelIds?.includes("STARRED") || false,
    isImportant: msg.labelIds?.includes("IMPORTANT") || false,
    syncedAt: Date.now(),
  };
}

function parseEmailAddress(str: string): { email: string; name?: string } {
  const match = str.match(/^(.+?)\s*<([^>]+)>$/);
  if (match) {
    return {
      name: match[1].replace(/^["']|["']$/g, "").trim(),
      email: match[2].trim(),
    };
  }
  return { email: str.trim() };
}

function extractBodyText(payload: gmail_v1.Schema$MessagePart | undefined): string | undefined {
  if (!payload) return undefined;

  if (payload.mimeType === "text/plain" && payload.body?.data) {
    return Buffer.from(payload.body.data, "base64").toString("utf-8");
  }

  if (payload.parts) {
    for (const part of payload.parts) {
      const text = extractBodyText(part);
      if (text) return text;
    }
  }

  return undefined;
}

function extractBodyHtml(payload: gmail_v1.Schema$MessagePart | undefined): string | undefined {
  if (!payload) return undefined;

  if (payload.mimeType === "text/html" && payload.body?.data) {
    return Buffer.from(payload.body.data, "base64").toString("utf-8");
  }

  if (payload.parts) {
    for (const part of payload.parts) {
      const html = extractBodyHtml(part);
      if (html) return html;
    }
  }

  return undefined;
}

async function pushLabels(params: {
  emailId: string;
  addLabels: string[];
  removeLabels: string[];
}) {
  if (!gmailClient) {
    error("sync", "Cannot push labels: Gmail client not initialized");
    send({
      type: "LABELS_PUSHED",
      payload: { emailId: params.emailId, success: false },
    });
    return;
  }

  try {
    debug("sync", `Pushing labels for ${params.emailId}`, { add: params.addLabels, remove: params.removeLabels });
    await gmailClient.users.messages.modify({
      userId: "me",
      id: params.emailId,
      requestBody: {
        addLabelIds: params.addLabels,
        removeLabelIds: params.removeLabels,
      },
    });

    info("sync", `Labels pushed successfully for ${params.emailId}`);
    send({
      type: "LABELS_PUSHED",
      payload: { emailId: params.emailId, success: true },
    });
  } catch (err) {
    error("sync", `Failed to push labels for ${params.emailId}`, err instanceof Error ? err.message : err);
    send({
      type: "LABELS_PUSHED",
      payload: { emailId: params.emailId, success: false },
    });
  }
}
