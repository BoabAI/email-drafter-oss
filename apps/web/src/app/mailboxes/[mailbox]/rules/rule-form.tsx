"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import type { Rule } from "@email-drafter/core";
import { MODELS } from "@email-drafter/core/schema";
import type { RuleFormState } from "./actions";

const input = "w-full rounded border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900";
const label = "block text-sm font-medium mb-1";
const hint = "mt-1 text-xs text-zinc-500";

function triValue(v: boolean | undefined): string {
  return v === undefined ? "" : v ? "yes" : "no";
}

/** Flat field values in the same shape the form submits. */
function fieldsFrom(rule: Rule | undefined): Record<string, string> {
  const m = rule?.matcher ?? {};
  const a = rule?.action;
  const fields: Record<string, string> = {
    name: rule?.name ?? "",
    fromAny: m.fromAny?.join("\n") ?? "",
    sentDirectlyToMe: triValue(m.sentDirectlyToMe),
    subjectContains: m.subjectContains?.join(", ") ?? "",
    subjectRegex: m.subjectRegex ?? "",
    bodyContains: m.bodyContains?.join(", ") ?? "",
    hasAttachments: triValue(m.hasAttachments),
    importance: m.importance ?? "",
    actionType: a?.type ?? "ai",
    aiPrompt: a?.type === "ai" ? a.prompt : "",
    model: a?.type === "ai" ? (a.model ?? "") : "",
    templateBody: a?.type === "template" ? a.body : "",
  };
  if (rule?.enabled ?? true) fields.enabled = "on";
  if (a && a.type !== "skip" && a.replyAll) fields.replyAll = "on";
  return fields;
}

export function RuleForm({
  rule,
  backHref,
  action,
}: {
  rule?: Rule;
  backHref: string;
  action: (prev: RuleFormState, form: FormData) => Promise<RuleFormState>;
}) {
  const [state, formAction, pending] = useActionState(action, { errors: [] });
  const v = state.values ?? fieldsFrom(rule);
  const [actionType, setActionType] = useState(v.actionType);

  return (
    <form key={state.attempt} action={formAction} className="space-y-8">
      {state.errors.length > 0 && (
        <ul role="alert" className="rounded border border-red-300 bg-red-50 p-3 text-sm text-red-800">
          {state.errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}

      <section className="space-y-4">
        <div>
          <label className={label} htmlFor="name">Rule name</label>
          <input className={input} id="name" name="name" required maxLength={100} defaultValue={v.name} />
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="enabled" defaultChecked={v.enabled === "on"} /> Enabled
        </label>
      </section>

      <section className="space-y-4">
        <h2 className="text-lg font-semibold">When an email matches</h2>
        <p className={hint}>Every field you fill in must match. Leave everything blank to match all email.</p>
        <div>
          <label className={label} htmlFor="fromAny">From</label>
          <textarea className={input} id="fromAny" name="fromAny" rows={2} defaultValue={v.fromAny} />
          <p className={hint}>Addresses or @domains, one per line. Any one may match.</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className={label} htmlFor="sentDirectlyToMe">Addressed to</label>
            <select className={input} id="sentDirectlyToMe" name="sentDirectlyToMe" defaultValue={v.sentDirectlyToMe}>
              <option value="">To or Cc</option>
              <option value="yes">To line only</option>
              <option value="no">Cc only</option>
            </select>
          </div>
          <div>
            <label className={label} htmlFor="hasAttachments">Attachments</label>
            <select className={input} id="hasAttachments" name="hasAttachments" defaultValue={v.hasAttachments}>
              <option value="">Any</option>
              <option value="yes">Has attachments</option>
              <option value="no">No attachments</option>
            </select>
          </div>
          <div>
            <label className={label} htmlFor="importance">Importance</label>
            <select className={input} id="importance" name="importance" defaultValue={v.importance}>
              <option value="">Any</option>
              <option value="high">High</option>
              <option value="normal">Normal</option>
              <option value="low">Low</option>
            </select>
          </div>
        </div>
        <div>
          <label className={label} htmlFor="subjectContains">Subject contains</label>
          <input className={input} id="subjectContains" name="subjectContains" defaultValue={v.subjectContains} />
          <p className={hint}>Comma-separated words or phrases. Any one may match.</p>
        </div>
        <div>
          <label className={label} htmlFor="subjectRegex">Subject matches regex</label>
          <input className={`${input} font-mono`} id="subjectRegex" name="subjectRegex" maxLength={200} defaultValue={v.subjectRegex} />
        </div>
        <div>
          <label className={label} htmlFor="bodyContains">Body contains</label>
          <input className={input} id="bodyContains" name="bodyContains" defaultValue={v.bodyContains} />
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="text-lg font-semibold">Then</h2>
        <select
          className={input}
          name="actionType"
          aria-label="Action"
          defaultValue={v.actionType}
          onChange={(e) => setActionType(e.target.value)}
        >
          <option value="ai">Draft a reply with AI</option>
          <option value="template">Draft a reply from a fixed template</option>
          <option value="skip">Do nothing (skip this email)</option>
        </select>

        {actionType === "ai" && (
          <>
            <div>
              <label className={label} htmlFor="aiPrompt">Prompt</label>
              <textarea className={input} id="aiPrompt" name="aiPrompt" rows={8} defaultValue={v.aiPrompt} />
              <p className={hint}>The AI also sees the full email thread.</p>
            </div>
            <div>
              <label className={label} htmlFor="model">Model</label>
              <select className={input} id="model" name="model" defaultValue={v.model}>
                <option value="">Mailbox default</option>
                {MODELS.map((id) => (
                  <option key={id} value={id}>{id}</option>
                ))}
              </select>
            </div>
          </>
        )}

        {actionType === "template" && (
          <div>
            <label className={label} htmlFor="templateBody">Template</label>
            <textarea className={input} id="templateBody" name="templateBody" rows={8} defaultValue={v.templateBody} />
            <p className={hint}>
              Variables: {"{{sender.firstName}}"}, {"{{sender.name}}"}, {"{{sender.email}}"}, {"{{subject}}"}
            </p>
          </div>
        )}

        {actionType !== "skip" && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="replyAll" defaultChecked={v.replyAll === "on"} /> Reply to all
          </label>
        )}
      </section>

      <div className="flex gap-3">
        <button type="submit" disabled={pending} className="rounded bg-zinc-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50 dark:bg-white dark:text-zinc-900">
          {pending ? "Saving…" : "Save rule"}
        </button>
        <Link href={backHref} className="rounded px-4 py-2 text-sm">Cancel</Link>
      </div>
    </form>
  );
}
