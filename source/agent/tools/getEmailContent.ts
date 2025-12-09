import { z } from "zod";
import { getEmailById } from "../../db/queries/emails.js";

export const getEmailContentSchema = z.object({
  emailId: z.string().describe("The email ID to fetch"),
  format: z
    .enum(["text", "html", "both"])
    .default("text")
    .describe("Content format to return"),
});

export type GetEmailContentInput = z.infer<typeof getEmailContentSchema>;

export async function getEmailContent(input: GetEmailContentInput) {
  const email = await getEmailById(input.emailId);

  if (!email) {
    throw new Error(`Email ${input.emailId} not found`);
  }

  let content: string | { text?: string; html?: string };

  if (input.format === "both") {
    content = {
      text: email.bodyText,
      html: email.bodyHtml,
    };
  } else if (input.format === "html") {
    content = email.bodyHtml || email.bodyText || "";
  } else {
    content = email.bodyText || "(No text content)";
  }

  return {
    id: email.id,
    subject: email.subject,
    from: email.fromName || email.fromEmail,
    to: email.toEmails,
    cc: email.ccEmails,
    date: new Date(email.date).toISOString(),
    labels: email.labels,
    isUnread: email.isUnread,
    isStarred: email.isStarred,
    content,
  };
}

export const getEmailContentDefinition = {
  name: "get_email_content",
  description:
    "Fetch the full content of an email, including body text. Use this when you need to read or summarize an email.",
  inputSchema: getEmailContentSchema,
  execute: getEmailContent,
};
