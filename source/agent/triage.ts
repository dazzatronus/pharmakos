import { listTriageRules, addTrainingExample } from "../db/queries/rules.js";
import { updateEmail, listEmails } from "../db/queries/emails.js";
import { getSyncManager } from "../sync/SyncManager.js";
import type { Email, TriageRule, TriageCategory, TriageAction, TriageConditions } from "../types/email.js";

const CONFIDENCE_THRESHOLD = 0.85;

interface TriageResult {
  emailId: string;
  category: TriageCategory | null;
  action: TriageAction;
  confidence: number;
  matchedRule: string | null;
  autoApplied: boolean;
}

export async function triageEmail(email: Email): Promise<TriageResult> {
  const rules = await listTriageRules(true); // Only enabled rules

  for (const rule of rules) {
    const { matches, confidence } = evaluateRule(email, rule);

    if (matches && confidence >= CONFIDENCE_THRESHOLD) {
      return {
        emailId: email.id,
        category: inferCategory(rule),
        action: rule.action,
        confidence,
        matchedRule: rule.id,
        autoApplied: true,
      };
    }
  }

  // No high-confidence match
  const { category, confidence } = classifyEmail(email);

  return {
    emailId: email.id,
    category,
    action: "none",
    confidence,
    matchedRule: null,
    autoApplied: false,
  };
}

function evaluateRule(
  email: Email,
  rule: TriageRule
): { matches: boolean; confidence: number } {
  const conditions = rule.conditions;
  let matchCount = 0;
  let totalConditions = 0;

  if (conditions.senderPattern) {
    totalConditions++;
    try {
      const regex = new RegExp(conditions.senderPattern, "i");
      if (regex.test(email.fromEmail) || (email.fromName && regex.test(email.fromName))) {
        matchCount++;
      }
    } catch {
      // Invalid regex
    }
  }

  if (conditions.senderDomain) {
    totalConditions++;
    const domains = conditions.senderDomain.split("|");
    if (domains.some((d) => email.fromEmail.toLowerCase().includes(d.toLowerCase()))) {
      matchCount++;
    }
  }

  if (conditions.subjectPattern) {
    totalConditions++;
    try {
      const regex = new RegExp(conditions.subjectPattern, "i");
      if (regex.test(email.subject)) {
        matchCount++;
      }
    } catch {
      // Invalid regex
    }
  }

  if (conditions.bodyPattern && email.bodyText) {
    totalConditions++;
    try {
      const regex = new RegExp(conditions.bodyPattern, "i");
      if (regex.test(email.bodyText)) {
        matchCount++;
      }
    } catch {
      // Invalid regex
    }
  }

  if (conditions.hasLabel) {
    totalConditions++;
    if (email.labels.includes(conditions.hasLabel)) {
      matchCount++;
    }
  }

  if (conditions.isUnread !== undefined) {
    totalConditions++;
    if (email.isUnread === conditions.isUnread) {
      matchCount++;
    }
  }

  if (totalConditions === 0) {
    return { matches: false, confidence: 0 };
  }

  const confidence = matchCount / totalConditions;
  return { matches: matchCount > 0, confidence };
}

function classifyEmail(email: Email): { category: TriageCategory | null; confidence: number } {
  // Simple heuristic classification
  const fromLower = email.fromEmail.toLowerCase();
  const subjectLower = email.subject.toLowerCase();

  // Marketing patterns
  const marketingDomains = [
    "mailchimp",
    "sendgrid",
    "constantcontact",
    "marketing",
    "newsletter",
    "promo",
    "campaign",
    "hubspot",
    "salesforce",
  ];
  if (marketingDomains.some((d) => fromLower.includes(d))) {
    return { category: "marketing", confidence: 0.9 };
  }

  // Notification patterns
  const notificationDomains = [
    "github.com",
    "gitlab.com",
    "bitbucket.org",
    "circleci.com",
    "travis-ci",
    "jenkins",
    "jira",
    "confluence",
    "noreply",
    "no-reply",
    "notifications",
  ];
  if (notificationDomains.some((d) => fromLower.includes(d))) {
    return { category: "notification", confidence: 0.85 };
  }

  // Social patterns
  const socialDomains = [
    "linkedin.com",
    "twitter.com",
    "facebook.com",
    "instagram.com",
    "tiktok.com",
    "reddit.com",
  ];
  if (socialDomains.some((d) => fromLower.includes(d))) {
    return { category: "social", confidence: 0.9 };
  }

  // Transactional patterns
  const transactionalKeywords = ["receipt", "order", "shipping", "delivery", "invoice", "payment"];
  if (transactionalKeywords.some((k) => subjectLower.includes(k))) {
    return { category: "transactional", confidence: 0.7 };
  }

  return { category: null, confidence: 0 };
}

function inferCategory(rule: TriageRule): TriageCategory | null {
  const name = rule.name.toLowerCase();
  const desc = (rule.description || "").toLowerCase();

  if (name.includes("marketing") || desc.includes("marketing")) return "marketing";
  if (name.includes("notification") || desc.includes("notification")) return "notification";
  if (name.includes("social") || desc.includes("social")) return "social";
  if (name.includes("personal") || desc.includes("personal")) return "personal";
  if (name.includes("work") || desc.includes("work")) return "work";
  if (name.includes("transactional") || desc.includes("transactional")) return "transactional";

  return null;
}

export async function applyTriageResult(result: TriageResult): Promise<void> {
  if (result.action === "none") return;

  await updateEmail(result.emailId, {
    triageCategory: result.category || undefined,
    triageConfidence: result.confidence,
    triageAction: result.action,
  });

  if (result.action === "archive") {
    const syncManager = await getSyncManager();
    syncManager.pushLabels(result.emailId, [], ["INBOX"]);
  }
}

export async function trainFromFeedback(
  emailId: string,
  ruleId: string,
  isCorrect: boolean
): Promise<void> {
  await addTrainingExample(ruleId, emailId, isCorrect);

  if (!isCorrect) {
    // Mark as user override
    await updateEmail(emailId, { userOverride: true });
  }
}

export async function runTriageOnUnprocessed(): Promise<TriageResult[]> {
  // Get unprocessed emails (no triage action yet)
  const emails = await listEmails({
    limit: 100,
    isUnread: true,
  });

  const results: TriageResult[] = [];

  for (const email of emails) {
    if (email.triageAction) continue; // Already processed

    const result = await triageEmail(email);
    results.push(result);

    if (result.autoApplied) {
      await applyTriageResult(result);
    }
  }

  return results;
}

export type { TriageResult };
