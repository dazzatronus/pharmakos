import * as lancedb from "@lancedb/lancedb";
import * as path from "path";
import type { EmailRecord, TriageRuleRecord } from "./schema.js";

const DATA_DIR = process.env.PHARMAKOS_DATA_PATH || path.join(process.cwd(), "data");

let db: lancedb.Connection | null = null;
let emailsTable: lancedb.Table | null = null;
let rulesTable: lancedb.Table | null = null;

export async function initializeDatabase(): Promise<void> {
  db = await lancedb.connect(DATA_DIR);
}

export async function getEmailsTable(): Promise<lancedb.Table> {
  if (!db) {
    await initializeDatabase();
  }

  if (!emailsTable) {
    const tables = await db!.tableNames();
    if (tables.includes("emails")) {
      emailsTable = await db!.openTable("emails");
    } else {
      // Create table with a dummy record to establish schema
      // Will be overwritten by actual data
      const dummyRecord: EmailRecord = {
        id: "__dummy__",
        threadId: "__dummy__",
        subject: "",
        fromEmail: "",
        fromName: "", // Force String type
        toEmails: "[]",
        ccEmails: "[]", // Force String type
        date: 0,
        snippet: "",
        bodyText: "", // Force String type
        bodyHtml: "", // Force String type
        labels: "[]",
        isUnread: false,
        isStarred: false,
        isImportant: false,
        vector: new Array(384).fill(0),
        triageCategory: "personal", // Force String type
        triageConfidence: 0, // Force Number type
        triageAction: "none", // Force String type
        userOverride: false,
        historyId: "", // Force String type
        syncedAt: 0,
        indexedAt: 0,
      };

      emailsTable = await db!.createTable("emails", [dummyRecord] as any);

      // Delete dummy record
      await emailsTable.delete('id = "__dummy__"');
    }
  }

  return emailsTable;
}

export async function getRulesTable(): Promise<lancedb.Table> {
  if (!db) {
    await initializeDatabase();
  }

  if (!rulesTable) {
    const tables = await db!.tableNames();
    if (tables.includes("triage_rules")) {
      rulesTable = await db!.openTable("triage_rules");
    } else {
      // Create with built-in rules
      const builtinRules: TriageRuleRecord[] = [
        {
          id: "builtin-marketing",
          name: "Marketing Emails",
          description: "Auto-archive promotional and marketing emails",
          conditions: JSON.stringify({
            senderDomain: "mailchimp.com|sendgrid.net|marketing|newsletter|promo",
          }),
          action: "archive",
          actionParams: null,
          priority: 100,
          enabled: true,
          isBuiltin: true,
          positiveExamples: null,
          negativeExamples: null,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        },
        {
          id: "builtin-notifications",
          name: "Automated Notifications",
          description: "Auto-archive CI/CD and automated alerts",
          conditions: JSON.stringify({
            senderDomain: "github.com|gitlab.com|bitbucket.org|circleci.com|travis-ci.org|noreply",
          }),
          action: "archive",
          actionParams: null,
          priority: 90,
          enabled: true,
          isBuiltin: true,
          positiveExamples: null,
          negativeExamples: null,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        },
        {
          id: "builtin-social",
          name: "Social Media",
          description: "Auto-archive social media notifications",
          conditions: JSON.stringify({
            senderDomain: "linkedin.com|twitter.com|facebook.com|instagram.com",
          }),
          action: "archive",
          actionParams: null,
          priority: 80,
          enabled: true,
          isBuiltin: true,
          positiveExamples: null,
          negativeExamples: null,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        },
      ];

      rulesTable = await db!.createTable("triage_rules", builtinRules as any);
    }
  }

  return rulesTable;
}

export async function closeDatabase(): Promise<void> {
  emailsTable = null;
  rulesTable = null;
  db = null;
}

export { db };
