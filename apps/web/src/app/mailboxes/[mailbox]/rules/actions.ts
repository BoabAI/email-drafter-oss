"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireMailbox } from "@/lib/access";
import { parseRuleForm } from "@/lib/rule-form";
import { store } from "@/lib/store";

export interface RuleFormState {
  errors: string[];
  /** Submitted fields, echoed back so a failed save doesn't wipe the form. */
  values?: Record<string, string>;
  /** Changes on every failed save; the form remounts on it (React doesn't restore <select> defaults after its post-action reset). */
  attempt?: number;
}

function submitted(form: FormData): Record<string, string> {
  const values: Record<string, string> = {};
  for (const [key, value] of form.entries()) {
    if (typeof value === "string" && !key.startsWith("$")) values[key] = value;
  }
  return values;
}

function rulesPath(mailbox: string): string {
  return `/mailboxes/${encodeURIComponent(mailbox)}/rules`;
}

export async function saveRule(
  rawMailbox: string,
  ruleId: string | null,
  prev: RuleFormState,
  form: FormData,
): Promise<RuleFormState> {
  const { mailbox } = await requireMailbox(rawMailbox);
  const parsed = parseRuleForm(form);
  if (!parsed.ok) return { errors: parsed.errors, values: submitted(form), attempt: (prev.attempt ?? 0) + 1 };

  const rules = (await store.get(mailbox))?.rules ?? [];
  if (ruleId === null) {
    rules.push({ id: randomUUID(), ...parsed.rule });
  } else {
    const index = rules.findIndex((r) => r.id === ruleId);
    if (index === -1) return { errors: ["This rule no longer exists."], values: submitted(form), attempt: (prev.attempt ?? 0) + 1 };
    rules[index] = { id: ruleId, ...parsed.rule };
  }
  await store.saveRules(mailbox, rules);
  revalidatePath(rulesPath(mailbox));
  redirect(rulesPath(mailbox));
}

export async function deleteRule(rawMailbox: string, ruleId: string): Promise<void> {
  const { mailbox } = await requireMailbox(rawMailbox);
  const rules = (await store.get(mailbox))?.rules ?? [];
  await store.saveRules(mailbox, rules.filter((r) => r.id !== ruleId));
  revalidatePath(rulesPath(mailbox));
}

export async function toggleRule(rawMailbox: string, ruleId: string): Promise<void> {
  const { mailbox } = await requireMailbox(rawMailbox);
  const rules = (await store.get(mailbox))?.rules ?? [];
  await store.saveRules(mailbox, rules.map((r) => (r.id === ruleId ? { ...r, enabled: !r.enabled } : r)));
  revalidatePath(rulesPath(mailbox));
}

export async function moveRule(rawMailbox: string, ruleId: string, direction: -1 | 1): Promise<void> {
  const { mailbox } = await requireMailbox(rawMailbox);
  const rules = (await store.get(mailbox))?.rules ?? [];
  const from = rules.findIndex((r) => r.id === ruleId);
  const to = from + direction;
  const moving = rules[from];
  const displaced = rules[to];
  if (!moving || !displaced) return;
  rules[from] = displaced;
  rules[to] = moving;
  await store.saveRules(mailbox, rules);
  revalidatePath(rulesPath(mailbox));
}
