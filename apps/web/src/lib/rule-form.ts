import { type RuleInput, ruleInputSchema } from "@email-drafter/core/schema";

function text(form: FormData, key: string): string {
  const v = form.get(key);
  return typeof v === "string" ? v.trim() : "";
}

function lines(form: FormData, key: string): string[] | undefined {
  const items = text(form, key)
    .split(/[\n,]/)
    .map((s) => s.trim())
    .filter(Boolean);
  return items.length ? items : undefined;
}

function triState(form: FormData, key: string): boolean | undefined {
  const v = text(form, key);
  return v === "yes" ? true : v === "no" ? false : undefined;
}

export type ParsedRule = { ok: true; rule: RuleInput } | { ok: false; errors: string[] };

export function parseRuleForm(form: FormData): ParsedRule {
  const type = text(form, "actionType");
  const replyAll = form.get("replyAll") === "on";
  const action =
    type === "template"
      ? { type, body: text(form, "templateBody"), replyAll }
      : type === "ai"
        ? { type, prompt: text(form, "aiPrompt"), model: text(form, "model") || undefined, replyAll }
        : { type };

  const result = ruleInputSchema.safeParse({
    name: text(form, "name"),
    enabled: form.get("enabled") === "on",
    matcher: {
      fromAny: lines(form, "fromAny"),
      sentDirectlyToMe: triState(form, "sentDirectlyToMe"),
      subjectContains: lines(form, "subjectContains"),
      subjectRegex: text(form, "subjectRegex") || undefined,
      bodyContains: lines(form, "bodyContains"),
      hasAttachments: triState(form, "hasAttachments"),
      importance: text(form, "importance") || undefined,
    },
    action,
  });

  if (result.success) return { ok: true, rule: result.data };
  return { ok: false, errors: result.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`) };
}
