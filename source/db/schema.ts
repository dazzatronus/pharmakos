import type { Email, TriageRule, TriageCategory, TriageAction } from "../types/email.js";

// LanceDB schema definitions for emails and triage rules
// Note: LanceDB infers schema from the first inserted record

export interface EmailRecord {
  // Primary identifiers
  id: string;
  threadId: string;

  // Core metadata
  subject: string;
  fromEmail: string;
  fromName: string | null;
  toEmails: string; // JSON array
  ccEmails: string | null; // JSON array
  date: number; // Unix timestamp ms

  // Content
  snippet: string;
  bodyText: string | null;
  bodyHtml: string | null;

  // Gmail state
  labels: string; // JSON array
  isUnread: boolean;
  isStarred: boolean;
  isImportant: boolean;

  // Vector embedding (384 dimensions for all-MiniLM-L6-v2)
  vector: number[];

  // Triage metadata
  triageCategory: TriageCategory | null;
  triageConfidence: number | null;
  triageAction: TriageAction | null;
  userOverride: boolean;

  // Sync metadata
  historyId: string | null;
  syncedAt: number;
  indexedAt: number;
}

export interface TriageRuleRecord {
  id: string;
  name: string;
  description: string | null;

  // Rule conditions (JSON)
  conditions: string;

  // Action
  action: TriageAction;
  actionParams: string | null; // JSON

  // Priority and state
  priority: number;
  enabled: boolean;
  isBuiltin: boolean;

  // Training data
  positiveExamples: string | null; // JSON array of email IDs
  negativeExamples: string | null; // JSON array of email IDs

  createdAt: number;
  updatedAt: number;
}

export function emailToRecord(email: Email, vector: number[]): EmailRecord {
  return {
    id: email.id,
    threadId: email.threadId,
    subject: email.subject,
    fromEmail: email.fromEmail,
    fromName: email.fromName || null,
    toEmails: JSON.stringify(email.toEmails),
    ccEmails: email.ccEmails ? JSON.stringify(email.ccEmails) : null,
    date: email.date,
    snippet: email.snippet,
    bodyText: email.bodyText || null,
    bodyHtml: email.bodyHtml || null,
    labels: JSON.stringify(email.labels),
    isUnread: email.isUnread,
    isStarred: email.isStarred,
    isImportant: email.isImportant,
    vector,
    triageCategory: email.triageCategory || null,
    triageConfidence: email.triageConfidence || null,
    triageAction: email.triageAction || null,
    userOverride: email.userOverride || false,
    historyId: email.historyId || null,
    syncedAt: email.syncedAt || Date.now(),
    indexedAt: Date.now(),
  };
}

export function recordToEmail(record: EmailRecord): Email {
  return {
    id: record.id,
    threadId: record.threadId,
    subject: record.subject,
    fromEmail: record.fromEmail,
    fromName: record.fromName || undefined,
    toEmails: JSON.parse(record.toEmails),
    ccEmails: record.ccEmails ? JSON.parse(record.ccEmails) : undefined,
    date: record.date,
    snippet: record.snippet,
    bodyText: record.bodyText || undefined,
    bodyHtml: record.bodyHtml || undefined,
    labels: JSON.parse(record.labels),
    isUnread: record.isUnread,
    isStarred: record.isStarred,
    isImportant: record.isImportant,
    triageCategory: record.triageCategory || undefined,
    triageConfidence: record.triageConfidence || undefined,
    triageAction: record.triageAction || undefined,
    userOverride: record.userOverride,
    historyId: record.historyId || undefined,
    syncedAt: record.syncedAt,
  };
}

export function ruleToRecord(rule: TriageRule): TriageRuleRecord {
  return {
    id: rule.id,
    name: rule.name,
    description: rule.description || null,
    conditions: JSON.stringify(rule.conditions),
    action: rule.action,
    actionParams: rule.actionParams ? JSON.stringify(rule.actionParams) : null,
    priority: rule.priority,
    enabled: rule.enabled,
    isBuiltin: rule.isBuiltin,
    positiveExamples: rule.positiveExamples ? JSON.stringify(rule.positiveExamples) : null,
    negativeExamples: rule.negativeExamples ? JSON.stringify(rule.negativeExamples) : null,
    createdAt: rule.createdAt,
    updatedAt: rule.updatedAt,
  };
}

export function recordToRule(record: TriageRuleRecord): TriageRule {
  return {
    id: record.id,
    name: record.name,
    description: record.description || undefined,
    conditions: JSON.parse(record.conditions),
    action: record.action,
    actionParams: record.actionParams ? JSON.parse(record.actionParams) : undefined,
    priority: record.priority,
    enabled: record.enabled,
    isBuiltin: record.isBuiltin,
    positiveExamples: record.positiveExamples ? JSON.parse(record.positiveExamples) : undefined,
    negativeExamples: record.negativeExamples ? JSON.parse(record.negativeExamples) : undefined,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}
