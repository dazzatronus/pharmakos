import { z } from "zod";
import { getEmailById, updateEmail } from "../../db/queries/emails.js";
import { getSyncManager } from "../../sync/SyncManager.js";

export const labelEmailSchema = z.object({
  emailIds: z.array(z.string()).describe("Array of email IDs to modify"),
  addLabels: z.array(z.string()).optional().describe("Label names to add"),
  removeLabels: z.array(z.string()).optional().describe("Label names to remove"),
});

export type LabelEmailInput = z.infer<typeof labelEmailSchema>;

export async function labelEmail(input: LabelEmailInput) {
  const results = {
    success: [] as string[],
    failed: [] as string[],
  };

  const syncManager = await getSyncManager();
  const addLabels = input.addLabels || [];
  const removeLabels = input.removeLabels || [];

  for (const emailId of input.emailIds) {
    try {
      const email = await getEmailById(emailId);
      if (!email) {
        results.failed.push(emailId);
        continue;
      }

      // Update local labels
      let newLabels = [...email.labels];
      for (const label of removeLabels) {
        newLabels = newLabels.filter((l) => l !== label);
      }
      for (const label of addLabels) {
        if (!newLabels.includes(label)) {
          newLabels.push(label);
        }
      }

      await updateEmail(emailId, { labels: newLabels });

      // Push to Gmail
      syncManager.pushLabels(emailId, addLabels, removeLabels);

      results.success.push(emailId);
    } catch (error) {
      results.failed.push(emailId);
    }
  }

  return {
    modified: results.success.length,
    failed: results.failed.length,
    message: `Modified labels on ${results.success.length} emails.`,
  };
}

export const labelEmailDefinition = {
  name: "label_email",
  description: "Add or remove labels from emails. Use this to organize emails into categories.",
  inputSchema: labelEmailSchema,
  execute: labelEmail,
};
