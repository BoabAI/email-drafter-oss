import { DateTime } from "luxon";
import { requireMailbox } from "@/lib/access";
import { store } from "@/lib/store";

const badge: Record<string, string> = {
  drafted: "bg-green-100 text-green-800",
  "dry-run": "bg-blue-100 text-blue-800",
  skipped: "bg-zinc-100 text-zinc-600",
  processing: "bg-amber-100 text-amber-800",
  error: "bg-red-100 text-red-800",
};

export default async function ActivityPage({ params }: PageProps<"/mailboxes/[mailbox]/activity">) {
  const { mailbox } = await requireMailbox((await params).mailbox);
  const activity = await store.recentActivity(mailbox);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Activity</h1>
        <p className="text-sm text-zinc-500">The last 50 emails checked. Only sender, subject and outcome are kept, for 90 days.</p>
      </div>
      {activity.length === 0 ? (
        <p className="rounded border border-dashed border-zinc-300 p-8 text-center text-sm text-zinc-500 dark:border-zinc-700">
          Nothing yet. New email is checked every 5 minutes once drafting is switched on in Settings.
        </p>
      ) : (
        <ul className="divide-y divide-zinc-200 rounded border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
          {activity.map((a) => (
            <li key={a.internetMessageId} className="flex items-start gap-3 p-4">
              <span className={`mt-0.5 rounded px-2 py-0.5 text-xs font-medium ${badge[a.outcome] ?? ""}`}>{a.outcome}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{a.subject || "(no subject)"}</p>
                <p className="truncate text-sm text-zinc-500">
                  {a.from} · {DateTime.fromISO(a.receivedAt, { zone: "utc" }).setZone("Australia/Sydney").toFormat("d LLL, h:mm a")}
                  {a.ruleName && ` · rule: ${a.ruleName}`}
                  {a.detail && ` · ${a.detail}`}
                </p>
              </div>
              {a.draftLink && (
                <a href={a.draftLink} target="_blank" rel="noreferrer" className="text-sm underline">Open draft</a>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
