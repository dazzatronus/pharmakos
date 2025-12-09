import { z } from "zod";
import {
  listTriageRules,
  getTriageRule,
  createTriageRule,
  updateTriageRule,
  deleteTriageRule,
} from "../../db/queries/rules.js";
import type { TriageConditions, TriageAction } from "../../types/email.js";

const conditionsSchema = z.object({
  senderPattern: z.string().optional().describe("Regex pattern for sender"),
  subjectPattern: z.string().optional().describe("Regex pattern for subject"),
  bodyPattern: z.string().optional().describe("Regex pattern for body"),
  senderDomain: z.string().optional().describe("Exact domain match"),
  hasLabel: z.string().optional().describe("Must have this label"),
  isUnread: z.boolean().optional().describe("Must be unread"),
});

const ruleSchema = z.object({
  name: z.string().optional(),
  description: z.string().optional(),
  conditions: conditionsSchema.optional(),
  action: z.enum(["archive", "label", "delete", "none"]).optional(),
  actionParams: z.record(z.string()).optional(),
  priority: z.number().optional(),
  enabled: z.boolean().optional(),
});

export const manageTriageRulesSchema = z.object({
  action: z
    .enum(["create", "update", "delete", "list", "get"])
    .describe("The action to perform"),
  ruleId: z.string().optional().describe("Rule ID for update/delete/get actions"),
  rule: ruleSchema.optional().describe("Rule configuration for create/update"),
});

export type ManageTriageRulesInput = z.infer<typeof manageTriageRulesSchema>;

export async function manageTriageRules(input: ManageTriageRulesInput) {
  switch (input.action) {
    case "list": {
      const rules = await listTriageRules();
      return {
        rules: rules.map((r) => ({
          id: r.id,
          name: r.name,
          description: r.description,
          action: r.action,
          priority: r.priority,
          enabled: r.enabled,
          isBuiltin: r.isBuiltin,
        })),
      };
    }

    case "get": {
      if (!input.ruleId) {
        throw new Error("ruleId is required for get action");
      }
      const rule = await getTriageRule(input.ruleId);
      if (!rule) {
        throw new Error(`Rule ${input.ruleId} not found`);
      }
      return { rule };
    }

    case "create": {
      if (!input.rule) {
        throw new Error("rule configuration is required for create action");
      }
      if (!input.rule.name || !input.rule.conditions || !input.rule.action) {
        throw new Error("name, conditions, and action are required");
      }

      const newRule = await createTriageRule({
        name: input.rule.name,
        description: input.rule.description,
        conditions: input.rule.conditions as TriageConditions,
        action: input.rule.action as TriageAction,
        actionParams: input.rule.actionParams,
        priority: input.rule.priority || 50,
        enabled: input.rule.enabled ?? true,
        isBuiltin: false,
      });

      return { message: `Created rule: ${newRule.id}`, rule: newRule };
    }

    case "update": {
      if (!input.ruleId) {
        throw new Error("ruleId is required for update action");
      }
      if (!input.rule) {
        throw new Error("rule configuration is required for update action");
      }

      const updatedRule = await updateTriageRule(input.ruleId, {
        name: input.rule.name,
        description: input.rule.description,
        conditions: input.rule.conditions as TriageConditions,
        action: input.rule.action as TriageAction,
        actionParams: input.rule.actionParams,
        priority: input.rule.priority,
        enabled: input.rule.enabled,
      });

      return { message: `Updated rule: ${input.ruleId}`, rule: updatedRule };
    }

    case "delete": {
      if (!input.ruleId) {
        throw new Error("ruleId is required for delete action");
      }

      await deleteTriageRule(input.ruleId);
      return { message: `Deleted rule: ${input.ruleId}` };
    }
  }
}

export const manageTriageRulesDefinition = {
  name: "manage_triage_rules",
  description:
    "Create, update, delete, or list automatic triage rules. Rules determine how emails are automatically categorized and handled.",
  inputSchema: manageTriageRulesSchema,
  execute: manageTriageRules,
};
