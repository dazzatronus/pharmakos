export type TriageCategory =
  | "marketing"
  | "notification"
  | "social"
  | "personal"
  | "work"
  | "transactional";

export type TriageAction = "archive" | "label" | "delete" | "none";

export interface Email {
  id: string;
  threadId: string;
  subject: string;
  fromEmail: string;
  fromName?: string;
  toEmails: string[];
  ccEmails?: string[];
  date: number;
  snippet: string;
  bodyText?: string;
  bodyHtml?: string;
  labels: string[];
  isUnread: boolean;
  isStarred: boolean;
  isImportant: boolean;
  triageCategory?: TriageCategory;
  triageConfidence?: number;
  triageAction?: TriageAction;
  userOverride?: boolean;
  historyId?: string;
  syncedAt?: number;
}

export interface TriageConditions {
  senderPattern?: string;
  subjectPattern?: string;
  bodyPattern?: string;
  senderDomain?: string;
  hasLabel?: string;
  isUnread?: boolean;
}

export interface TriageRule {
  id: string;
  name: string;
  description?: string;
  conditions: TriageConditions;
  action: TriageAction;
  actionParams?: Record<string, string>;
  priority: number;
  enabled: boolean;
  isBuiltin: boolean;
  positiveExamples?: string[];
  negativeExamples?: string[];
  createdAt: number;
  updatedAt: number;
}

export interface EmailSearchFilters {
  from?: string;
  to?: string;
  subject?: string;
  label?: string;
  isUnread?: boolean;
  dateAfter?: number;
  dateBefore?: number;
}
