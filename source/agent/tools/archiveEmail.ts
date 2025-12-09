import { z } from "zod";
import { updateEmail } from "../../db/queries/emails.js";
import { getSyncManager } from "../../sync/SyncManager.js";

export const archiveEmailSchema = z.object({
  emailIds: z.array(z.string()).describe("Array of email IDs to archive"),
  reason: z.string().optional().describe("Optional reason for archiving (for logging)"),
});

export type ArchiveEmailInput = z.infer<typeof archiveEmailSchema>;

export async function archiveEmail(input: ArchiveEmailInput) {
  const results = {
    success: [] as string[],
    failed: [] as string[],
  };

  const syncManager = await getSyncManager();

  for (const emailId of input.emailIds) {
    try {
      // Update local state
      await updateEmail(emailId, {
        labels: [], // Remove from INBOX
      });

      // Push to Gmail
      syncManager.pushLabels(emailId, [], ["INBOX"]);

      results.success.push(emailId);
    } catch (error) {
      results.failed.push(emailId);
    }
  }

  return {
    archived: results.success.length,
    failed: results.failed.length,
    message: `Archived ${results.success.length} emails. ${results.failed.length > 0 ? `${results.failed.length} failed.` : ""}`,
  };
}

export const archiveEmailDefinition = {
  name: "archive_email",
  description:
    "Archive one or more emails by removing them from the inbox. This does not delete them.",
  inputSchema: archiveEmailSchema,
  execute: archiveEmail,
};
