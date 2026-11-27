import { z } from "zod";

/** Strict on purpose: the mailbox address is used as a storage key. */
export const mailboxSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9._+-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/, "Invalid mailbox address");

const list = z.array(z.string().trim().min(1).max(200)).max(50);

function isValidRegex(source: string): boolean {
  try {
    new RegExp(source);
    return true;
  } catch {
    return false;
  }
}

export const matcherSchema = z.object({
  fromAny: list.optional(),
  sentDirectlyToMe: z.boolean().optional(),
  subjectContains: list.optional(),
  subjectRegex: z.string().max(200).refine(isValidRegex, "Invalid regular expression").optional(),
  bodyContains: list.optional(),
  hasAttachments: z.boolean().optional(),
  importance: z.enum(["low", "normal", "high"]).optional(),
});

/** Bedrock AU inference profiles (in-country routing). The first is the default. */
export const MODELS = [
  "au.anthropic.claude-opus-5",
  "au.anthropic.claude-sonnet-5",
  "au.anthropic.claude-haiku-4-5-20251001-v1:0",
] as const;

export const actionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("skip") }),
  z.object({ type: z.literal("template"), body: z.string().trim().min(1).max(10_000), replyAll: z.boolean() }),
  z.object({
    type: z.literal("ai"),
    prompt: z.string().trim().min(1).max(10_000),
    model: z.enum(MODELS).optional(),
    replyAll: z.boolean(),
  }),
]);

export const ruleInputSchema = z.object({
  name: z.string().trim().min(1).max(100),
  enabled: z.boolean(),
  matcher: matcherSchema,
  action: actionSchema,
});

export const ruleSchema = ruleInputSchema.extend({ id: z.string().min(1) });

export const settingsSchema = z.object({
  /** Drafting is off until the user switches it on; only mail arriving after that is considered. */
  enabled: z.boolean().default(false),
  /** Short "about me / tone / standing facts" note given to the AI with every draft. */
  note: z.string().trim().max(4000).default(""),
  defaultModel: z.enum(MODELS).default(MODELS[0]),
});

export const mailboxConfigSchema = settingsSchema.extend({
  mailbox: mailboxSchema,
  /** Lower-cased portal user emails allowed to manage this mailbox, besides its owner. */
  managers: z.array(z.string()).default([]),
  rules: z.array(ruleSchema).default([]),
});

/** One processed inbound email. Metadata only: bodies are never stored. */
export const activitySchema = z.object({
  internetMessageId: z.string(),
  receivedAt: z.string(),
  from: z.string(),
  subject: z.string(),
  outcome: z.enum(["processing", "skipped", "drafted", "dry-run", "error"]),
  detail: z.string().default(""),
  ruleName: z.string().optional(),
  draftLink: z.string().optional(),
});

export type Activity = z.infer<typeof activitySchema>;

export type Settings = z.infer<typeof settingsSchema>;

export type RuleInput = z.infer<typeof ruleInputSchema>;
export type MailboxConfig = z.infer<typeof mailboxConfigSchema>;
