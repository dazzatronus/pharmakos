import { getRulesTable } from "../index.js";
import { ruleToRecord, recordToRule } from "../schema.js";
import type { TriageRuleRecord } from "../schema.js";
import type { TriageRule, TriageConditions, TriageAction } from "../../types/email.js";

export async function listTriageRules(onlyEnabled: boolean = false): Promise<TriageRule[]> {
  const table = await getRulesTable();

  let query = table.query();
  if (onlyEnabled) {
    query = query.where("enabled = true");
  }

  const results = await query.toArray();

  // Sort by priority (lower number = higher priority)
  return (results as TriageRuleRecord[])
    .map((r) => recordToRule(r))
    .sort((a, b) => a.priority - b.priority);
}

export async function getTriageRule(id: string): Promise<TriageRule | null> {
  const table = await getRulesTable();
  const results = await table.query().where(`id = "${id}"`).limit(1).toArray();

  if (results.length === 0) return null;
  return recordToRule(results[0] as TriageRuleRecord);
}

export async function createTriageRule(rule: Omit<TriageRule, "id" | "createdAt" | "updatedAt">): Promise<TriageRule> {
  const table = await getRulesTable();

  const now = Date.now();
  const newRule: TriageRule = {
    ...rule,
    id: `rule-${now}-${Math.random().toString(36).slice(2, 8)}`,
    createdAt: now,
    updatedAt: now,
  };

  const record = ruleToRecord(newRule);
  await table.add([record]);

  return newRule;
}

export async function updateTriageRule(
  id: string,
  updates: Partial<Omit<TriageRule, "id" | "createdAt">>
): Promise<TriageRule> {
  const table = await getRulesTable();
  const existing = await getTriageRule(id);

  if (!existing) {
    throw new Error(`Triage rule ${id} not found`);
  }

  // Don't allow modifying builtin rules' core settings
  if (existing.isBuiltin && (updates.conditions || updates.action)) {
    throw new Error("Cannot modify core settings of builtin rules");
  }

  const updatedRule: TriageRule = {
    ...existing,
    ...updates,
    updatedAt: Date.now(),
  };

  // Delete and re-insert (LanceDB doesn't have native update)
  await table.delete(`id = "${id}"`);
  const record = ruleToRecord(updatedRule);
  await table.add([record]);

  return updatedRule;
}

export async function deleteTriageRule(id: string): Promise<void> {
  const rule = await getTriageRule(id);

  if (!rule) {
    throw new Error(`Triage rule ${id} not found`);
  }

  if (rule.isBuiltin) {
    throw new Error("Cannot delete builtin rules. Disable them instead.");
  }

  const table = await getRulesTable();
  await table.delete(`id = "${id}"`);
}

export async function toggleTriageRule(id: string, enabled: boolean): Promise<TriageRule> {
  return updateTriageRule(id, { enabled });
}

export async function addTrainingExample(
  id: string,
  emailId: string,
  isPositive: boolean
): Promise<TriageRule> {
  const rule = await getTriageRule(id);

  if (!rule) {
    throw new Error(`Triage rule ${id} not found`);
  }

  const field = isPositive ? "positiveExamples" : "negativeExamples";
  const existing = rule[field] || [];

  if (existing.includes(emailId)) {
    return rule; // Already added
  }

  return updateTriageRule(id, {
    [field]: [...existing, emailId],
  });
}

export async function removeTrainingExample(
  id: string,
  emailId: string,
  isPositive: boolean
): Promise<TriageRule> {
  const rule = await getTriageRule(id);

  if (!rule) {
    throw new Error(`Triage rule ${id} not found`);
  }

  const field = isPositive ? "positiveExamples" : "negativeExamples";
  const existing = rule[field] || [];

  return updateTriageRule(id, {
    [field]: existing.filter((id) => id !== emailId),
  });
}
