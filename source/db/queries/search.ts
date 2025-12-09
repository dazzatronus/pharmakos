import { getEmailsTable } from "../index.js";
import { recordToEmail } from "../schema.js";
import type { EmailRecord } from "../schema.js";
import type { Email, EmailSearchFilters } from "../../types/email.js";
import { generateEmbedding } from "../../sync/embeddings/encoder.js";

export interface SearchResult extends Email {
  score: number;
}

export async function searchByVector(
  query: string,
  filters?: EmailSearchFilters,
  limit: number = 10
): Promise<SearchResult[]> {
  const table = await getEmailsTable();
  const queryVector = await generateEmbedding(query);

  let search = table.vectorSearch(queryVector).limit(limit * 2); // Get more for filtering

  const results = await search.toArray();

  // Apply filters in memory (LanceDB vector search has limited filter support)
  let filtered = results as Array<EmailRecord & { _distance: number }>;

  if (filters) {
    filtered = filtered.filter((record) => {
      if (filters.from && !record.fromEmail.toLowerCase().includes(filters.from.toLowerCase())) {
        return false;
      }
      if (filters.to) {
        const toEmails = JSON.parse(record.toEmails) as string[];
        if (!toEmails.some((e) => e.toLowerCase().includes(filters.to!.toLowerCase()))) {
          return false;
        }
      }
      if (
        filters.subject &&
        !record.subject.toLowerCase().includes(filters.subject.toLowerCase())
      ) {
        return false;
      }
      if (filters.label) {
        const labels = JSON.parse(record.labels) as string[];
        if (!labels.includes(filters.label)) {
          return false;
        }
      }
      if (filters.isUnread !== undefined && record.isUnread !== filters.isUnread) {
        return false;
      }
      if (filters.dateAfter && record.date < filters.dateAfter) {
        return false;
      }
      if (filters.dateBefore && record.date > filters.dateBefore) {
        return false;
      }
      return true;
    });
  }

  // Convert distance to similarity score (0-1, higher is better)
  return filtered.slice(0, limit).map((record) => ({
    ...recordToEmail(record),
    score: 1 / (1 + record._distance),
  }));
}

export async function searchByFilters(
  filters: EmailSearchFilters,
  limit: number = 50
): Promise<Email[]> {
  const table = await getEmailsTable();
  const conditions: string[] = [];

  if (filters.from) {
    conditions.push(`fromEmail LIKE '%${filters.from}%'`);
  }
  if (filters.subject) {
    conditions.push(`subject LIKE '%${filters.subject}%'`);
  }
  if (filters.label) {
    conditions.push(`labels LIKE '%"${filters.label}"%'`);
  }
  if (filters.isUnread !== undefined) {
    conditions.push(`isUnread = ${filters.isUnread}`);
  }
  if (filters.dateAfter) {
    conditions.push(`date >= ${filters.dateAfter}`);
  }
  if (filters.dateBefore) {
    conditions.push(`date <= ${filters.dateBefore}`);
  }

  let query = table.query();
  if (conditions.length > 0) {
    query = query.where(conditions.join(" AND "));
  }

  const results = await query.limit(limit).toArray();

  // Additional filter for 'to' field (requires JSON parsing)
  let filtered = results as EmailRecord[];
  if (filters.to) {
    filtered = filtered.filter((record) => {
      const toEmails = JSON.parse(record.toEmails) as string[];
      return toEmails.some((e) => e.toLowerCase().includes(filters.to!.toLowerCase()));
    });
  }

  return filtered.map((r) => recordToEmail(r));
}

export async function findSimilarEmails(emailId: string, limit: number = 5): Promise<SearchResult[]> {
  const table = await getEmailsTable();

  // Get the email's vector
  const records = await table.query().where(`id = "${emailId}"`).limit(1).toArray();

  if (records.length === 0) {
    return [];
  }

  const record = records[0] as EmailRecord;
  const vector = record.vector;

  // Search for similar emails, excluding the source email
  const results = await table.vectorSearch(vector).limit(limit + 1).toArray();

  return (results as Array<EmailRecord & { _distance: number }>)
    .filter((r) => r.id !== emailId)
    .slice(0, limit)
    .map((r) => ({
      ...recordToEmail(r),
      score: 1 / (1 + r._distance),
    }));
}
