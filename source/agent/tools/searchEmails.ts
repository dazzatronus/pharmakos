import { z } from "zod";
import { searchByVector, searchByFilters } from "../../db/queries/search.js";

export const searchEmailsSchema = z.object({
  query: z.string().optional().describe("Natural language search query for semantic search"),
  from: z.string().optional().describe("Filter by sender email or name"),
  to: z.string().optional().describe("Filter by recipient"),
  subject: z.string().optional().describe("Filter by subject (substring match)"),
  label: z.string().optional().describe("Filter by Gmail label"),
  isUnread: z.boolean().optional().describe("Filter by read/unread status"),
  dateAfter: z.string().optional().describe("Filter emails after this date (ISO 8601)"),
  dateBefore: z.string().optional().describe("Filter emails before this date (ISO 8601)"),
  limit: z.number().default(10).describe("Maximum number of results to return"),
});

export type SearchEmailsInput = z.infer<typeof searchEmailsSchema>;

export async function searchEmails(input: SearchEmailsInput) {
  const filters = {
    from: input.from,
    to: input.to,
    subject: input.subject,
    label: input.label,
    isUnread: input.isUnread,
    dateAfter: input.dateAfter ? new Date(input.dateAfter).getTime() : undefined,
    dateBefore: input.dateBefore ? new Date(input.dateBefore).getTime() : undefined,
  };

  const results = input.query
    ? await searchByVector(input.query, filters, input.limit)
    : await searchByFilters(filters, input.limit);

  return results.map((e) => ({
    id: e.id,
    subject: e.subject,
    from: e.fromName || e.fromEmail,
    date: new Date(e.date).toISOString(),
    snippet: e.snippet,
    labels: e.labels,
    isUnread: e.isUnread,
    score: "score" in e ? e.score : undefined,
  }));
}

export const searchEmailsDefinition = {
  name: "search_emails",
  description:
    "Search emails using semantic similarity or filters. Use this to find relevant emails based on meaning, sender, date range, or labels.",
  inputSchema: searchEmailsSchema,
  execute: searchEmails,
};
