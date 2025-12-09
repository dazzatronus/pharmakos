import { getEmailsTable } from "../index.js";
import { emailToRecord, recordToEmail } from "../schema.js";
import type { EmailRecord } from "../schema.js";
import type { Email } from "../../types/email.js";

export async function insertEmail(email: Email, vector: number[]): Promise<void> {
  const table = await getEmailsTable();
  const record = emailToRecord(email, vector);
  await table.add([record]);
}

export async function insertEmails(emails: Array<{ email: Email; vector: number[] }>): Promise<void> {
  if (emails.length === 0) return;

  const table = await getEmailsTable();
  const ids = emails.map((e) => e.email.id);
  
  // Check for existing IDs to avoid duplicates
  // Chunk the check to avoid query limits if necessary (LanceDB SQL parser might have limits)
  const existingIds = new Set<string>();
  
  // Simple check for now - optimizable later
  const BATCH_CHECK = 100;
  for (let i = 0; i < ids.length; i += BATCH_CHECK) {
    const batch = ids.slice(i, i + BATCH_CHECK);
    const idList = batch.map((id) => `"${id}"`).join(", ");
    if (idList) {
       const results = await table.query().where(`id IN (${idList})`).select(["id"]).toArray(); 
       results.forEach((r) => existingIds.add(r.id as string));
    }
  }

  const newEmails = emails.filter((e) => !existingIds.has(e.email.id));
  
  if (newEmails.length > 0) {
    const records = newEmails.map(({ email, vector }) => emailToRecord(email, vector));
    await table.add(records);
  }
}

export async function getEmailById(id: string): Promise<Email | null> {
  const table = await getEmailsTable();
  const results = await table.query().where(`id = "${id}"`).limit(1).toArray();

  if (results.length === 0) return null;
  return recordToEmail(results[0] as EmailRecord);
}

export async function getEmailsByIds(ids: string[]): Promise<Email[]> {
  if (ids.length === 0) return [];

  const table = await getEmailsTable();
  const idList = ids.map((id) => `"${id}"`).join(", ");
  const results = await table.query().where(`id IN (${idList})`).toArray();

  return results.map((r) => recordToEmail(r as EmailRecord));
}

export async function updateEmail(
  id: string,
  updates: Partial<Omit<Email, "id">>
): Promise<void> {
  const table = await getEmailsTable();
  const existing = await getEmailById(id);

  if (!existing) {
    throw new Error(`Email ${id} not found`);
  }

  // Get existing vector
  const existingRecords = await table
    .query()
    .where(`id = "${id}"`)
    .select(["vector"])
    .limit(1)
    .toArray();

  const vector = (existingRecords[0] as EmailRecord).vector;

  // Delete and re-insert (LanceDB doesn't have native update)
  await table.delete(`id = "${id}"`);

  const updatedEmail = { ...existing, ...updates };
  const record = emailToRecord(updatedEmail, vector);
  await table.add([record]);
}

export async function deleteEmail(id: string): Promise<void> {
  const table = await getEmailsTable();
  await table.delete(`id = "${id}"`);
}

export async function deleteEmails(ids: string[]): Promise<void> {
  if (ids.length === 0) return;

  const table = await getEmailsTable();
  const idList = ids.map((id) => `"${id}"`).join(", ");
  await table.delete(`id IN (${idList})`);
}

export async function listEmails(options: {
  limit?: number;
  offset?: number;
  isUnread?: boolean;
  label?: string;
  orderBy?: "date" | "syncedAt";
  orderDir?: "asc" | "desc";
}): Promise<Email[]> {
  const {
    limit = 50,
    offset = 0,
    isUnread,
    label,
    orderBy = "date",
    orderDir = "desc",
  } = options;

  const table = await getEmailsTable();
  let query = table.query();

  const conditions: string[] = [];

  if (isUnread !== undefined) {
    conditions.push(`isUnread = ${isUnread}`);
  }

  if (label) {
    // Check if label is in the JSON array
    conditions.push(`labels LIKE '%"${label}"%'`);
  }

  if (conditions.length > 0) {
    query = query.where(conditions.join(" AND "));
  }

  const results = await query.limit(limit + offset).toArray();

  // Sort in memory (LanceDB has limited ORDER BY support)
  const sorted = results.sort((a, b) => {
    const aVal = (a as EmailRecord)[orderBy];
    const bVal = (b as EmailRecord)[orderBy];
    return orderDir === "desc" ? bVal - aVal : aVal - bVal;
  });

  return sorted.slice(offset, offset + limit).map((r) => recordToEmail(r as EmailRecord));
}

export async function getEmailCount(): Promise<number> {
  const table = await getEmailsTable();
  const results = await table.query().toArray();
  return results.length;
}

export async function getUnreadCount(): Promise<number> {
  const table = await getEmailsTable();
  const results = await table.query().where("isUnread = true").toArray();
  return results.length;
}

export async function getAllEmailIds(): Promise<string[]> {
  const table = await getEmailsTable();
  const results = await table.query().select(["id"]).toArray();
  return results.map((r) => r.id as string);
}
