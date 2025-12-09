import Anthropic from "@anthropic-ai/sdk";
import { SYSTEM_PROMPT } from "./prompts/system.js";
import { info, error } from "../utils/logger.js";
import { searchEmailsDefinition, type SearchEmailsInput } from "./tools/searchEmails.js";
import { archiveEmailDefinition, type ArchiveEmailInput } from "./tools/archiveEmail.js";
import { labelEmailDefinition, type LabelEmailInput } from "./tools/labelEmail.js";
import { getEmailContentDefinition, type GetEmailContentInput } from "./tools/getEmailContent.js";
import { manageTriageRulesDefinition, type ManageTriageRulesInput } from "./tools/triageRules.js";

const MODEL = "claude-sonnet-4-5-20250929";

const anthropic = new Anthropic();

const tools: Anthropic.Tool[] = [
  {
    name: searchEmailsDefinition.name,
    description: searchEmailsDefinition.description,
    input_schema: {
      type: "object" as const,
      properties: {
        query: { type: "string", description: "Natural language search query" },
        from: { type: "string", description: "Filter by sender" },
        to: { type: "string", description: "Filter by recipient" },
        subject: { type: "string", description: "Filter by subject" },
        label: { type: "string", description: "Filter by label" },
        isUnread: { type: "boolean", description: "Filter by read status" },
        dateAfter: { type: "string", description: "Filter after date (ISO 8601)" },
        dateBefore: { type: "string", description: "Filter before date (ISO 8601)" },
        limit: { type: "number", description: "Max results", default: 10 },
      },
    },
  },
  {
    name: archiveEmailDefinition.name,
    description: archiveEmailDefinition.description,
    input_schema: {
      type: "object" as const,
      properties: {
        emailIds: {
          type: "array",
          items: { type: "string" },
          description: "Email IDs to archive",
        },
        reason: { type: "string", description: "Reason for archiving" },
      },
      required: ["emailIds"],
    },
  },
  {
    name: labelEmailDefinition.name,
    description: labelEmailDefinition.description,
    input_schema: {
      type: "object" as const,
      properties: {
        emailIds: {
          type: "array",
          items: { type: "string" },
          description: "Email IDs to modify",
        },
        addLabels: {
          type: "array",
          items: { type: "string" },
          description: "Labels to add",
        },
        removeLabels: {
          type: "array",
          items: { type: "string" },
          description: "Labels to remove",
        },
      },
      required: ["emailIds"],
    },
  },
  {
    name: getEmailContentDefinition.name,
    description: getEmailContentDefinition.description,
    input_schema: {
      type: "object" as const,
      properties: {
        emailId: { type: "string", description: "Email ID to fetch" },
        format: {
          type: "string",
          enum: ["text", "html", "both"],
          description: "Content format",
          default: "text",
        },
      },
      required: ["emailId"],
    },
  },
  {
    name: manageTriageRulesDefinition.name,
    description: manageTriageRulesDefinition.description,
    input_schema: {
      type: "object" as const,
      properties: {
        action: {
          type: "string",
          enum: ["create", "update", "delete", "list", "get"],
          description: "Action to perform",
        },
        ruleId: { type: "string", description: "Rule ID for update/delete/get" },
        rule: {
          type: "object",
          description: "Rule configuration",
          properties: {
            name: { type: "string" },
            description: { type: "string" },
            conditions: { type: "object" },
            action: { type: "string", enum: ["archive", "label", "delete", "none"] },
            actionParams: { type: "object" },
            priority: { type: "number" },
            enabled: { type: "boolean" },
          },
        },
      },
      required: ["action"],
    },
  },
];

async function executeTool(
  name: string,
  input: unknown
): Promise<{ result: unknown; isError: boolean }> {
  info("tool", `Details: ${name}`, input);

  try {
    let result: unknown;

    switch (name) {
      case "search_emails":
        result = await searchEmailsDefinition.execute(input as SearchEmailsInput);
        break;
      case "archive_email":
        result = await archiveEmailDefinition.execute(input as ArchiveEmailInput);
        break;
      case "label_email":
        result = await labelEmailDefinition.execute(input as LabelEmailInput);
        break;
      case "get_email_content":
        result = await getEmailContentDefinition.execute(input as GetEmailContentInput);
        break;
      case "manage_triage_rules":
        result = await manageTriageRulesDefinition.execute(input as ManageTriageRulesInput);
        break;
      default:
        throw new Error(`Unknown tool: ${name}`);
    }

    info("tool", `Success: ${name}`, result);
    return { result, isError: false };
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : "Unknown error";
    error("tool", `Failed: ${name}`, errorMessage);
    return {
      result: errorMessage,
      isError: true,
    };
  }
}

export interface AgentMessage {
  type: "text" | "tool_use" | "tool_result";
  content: string;
  toolName?: string;
  toolInput?: unknown;
  isError?: boolean;
}

export async function* runAgent(
  userMessage: string,
  conversationHistory: Anthropic.MessageParam[] = []
): AsyncGenerator<AgentMessage> {
  const messages: Anthropic.MessageParam[] = [
    ...conversationHistory,
    { role: "user", content: userMessage },
  ];

  let continueLoop = true;

  while (continueLoop) {
    const response = await anthropic.messages.create({
      model: MODEL,
      max_tokens: 4096,
      system: SYSTEM_PROMPT,
      tools,
      messages,
    });

    // Add assistant message to history
    messages.push({ role: "assistant", content: response.content });

    const toolResults: Anthropic.ToolResultBlockParam[] = [];

    // Process response content
    for (const block of response.content) {
      if (block.type === "text") {
        yield { type: "text", content: block.text };
      } else if (block.type === "tool_use") {
        yield {
          type: "tool_use",
          content: `Calling ${block.name}...`,
          toolName: block.name,
          toolInput: block.input,
        };

        // Execute tool
        const { result, isError } = await executeTool(block.name, block.input);

        yield {
          type: "tool_result",
          content: JSON.stringify(result, null, 2),
          toolName: block.name,
          isError,
        };

        toolResults.push({
          type: "tool_result",
          tool_use_id: block.id,
          content: JSON.stringify(result),
          is_error: isError,
        });
      }
    }

    // If we executed tools, add the results to history
    if (toolResults.length > 0) {
      messages.push({
        role: "user",
        content: toolResults,
      });
    }

    // Check if we should continue
    continueLoop = response.stop_reason === "tool_use";
  }
}

export { tools, MODEL };
