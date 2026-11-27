import Link from "next/link";
import type { Rule } from "@email-drafter/core";
import { requireMailbox } from "@/lib/access";
import { store } from "@/lib/store";
import { deleteRule, moveRule, toggleRule } from "./actions";

function describeAction(rule: Rule): string {
  if (rule.action.type === "skip") return "Skip";
  return `${rule.action.type === "ai" ? "AI draft" : "Template draft"}${rule.action.replyAll ? " · reply all" : ""}`;
}

function describeMatcher(rule: Rule): string {
  const m = rule.matcher;
  const parts = [
    m.fromAny?.length && `from ${m.fromAny.join(" / ")}`,
    m.sentDirectlyToMe !== undefined && (m.sentDirectlyToMe ? "on To line" : "Cc only"),
    m.subjectContains?.length && `subject has ${m.subjectContains.join(" / ")}`,
    m.subjectRegex && `subject ~ /${m.subjectRegex}/`,
    m.bodyContains?.length && `body has ${m.bodyContains.join(" / ")}`,
    m.hasAttachments !== undefined && (m.hasAttachments ? "has attachments" : "no attachments"),
    m.importance && `${m.importance} importance`,
  ].filter(Boolean);
  return parts.length ? parts.join(", ") : "all email";
}

const button = "rounded border border-zinc-300 px-2 py-1 text-xs disabled:opacity-30 dark:border-zinc-700";

export default async function RulesPage({ params }: PageProps<"/mailboxes/[mailbox]/rules">) {
  const { mailbox } = await requireMailbox((await params).mailbox);
  const rules = (await store.get(mailbox))?.rules ?? [];
  const base = `/mailboxes/${encodeURIComponent(mailbox)}/rules`;

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Rules</h1>
          <p className="text-sm text-zinc-500">Checked top to bottom. The first rule that matches decides; no match means no draft.</p>
        </div>
        <Link href={`${base}/new`} className="rounded bg-zinc-900 px-4 py-2 text-sm font-medium text-white dark:bg-white dark:text-zinc-900">
          New rule
        </Link>
      </div>

      {rules.length === 0 ? (
        <p className="rounded border border-dashed border-zinc-300 p-8 text-center text-sm text-zinc-500 dark:border-zinc-700">
          No rules yet, so nothing is drafted for {mailbox}.
        </p>
      ) : (
        <ol className="divide-y divide-zinc-200 rounded border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
          {rules.map((rule, i) => (
            <li key={rule.id} className={`flex items-center gap-4 p-4 ${rule.enabled ? "" : "opacity-50"}`}>
              <span className="w-6 text-sm tabular-nums text-zinc-400">{i + 1}</span>
              <div className="min-w-0 flex-1">
                <Link href={`${base}/${rule.id}`} className="font-medium hover:underline">{rule.name}</Link>
                <p className="truncate text-sm text-zinc-500">
                  {describeMatcher(rule)} → {describeAction(rule)}
                </p>
              </div>
              <form className="flex gap-1">
                <button className={button} formAction={moveRule.bind(null, mailbox, rule.id, -1)} disabled={i === 0} aria-label={`Move ${rule.name} up`}>↑</button>
                <button className={button} formAction={moveRule.bind(null, mailbox, rule.id, 1)} disabled={i === rules.length - 1} aria-label={`Move ${rule.name} down`}>↓</button>
                <button className={button} formAction={toggleRule.bind(null, mailbox, rule.id)}>{rule.enabled ? "Disable" : "Enable"}</button>
                <button className={`${button} text-red-600`} formAction={deleteRule.bind(null, mailbox, rule.id)}>Delete</button>
              </form>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
