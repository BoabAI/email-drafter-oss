import Link from "next/link";
import { listMailboxes, requireMailbox } from "@/lib/access";
import { authDisabled } from "@/lib/auth-config";

export default async function MailboxLayout({ children, params }: LayoutProps<"/mailboxes/[mailbox]">) {
  const { user, mailbox } = await requireMailbox((await params).mailbox);
  const mailboxes = await listMailboxes(user);

  return (
    <div className="mx-auto w-full max-w-3xl px-6 py-8">
      <header className="mb-8 flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 pb-4 dark:border-zinc-800">
        <Link href="/" className="font-semibold">Email Drafter</Link>
        <nav className="flex flex-wrap gap-2 text-sm">
          {mailboxes.map((m) => (
            <Link
              key={m}
              href={`/mailboxes/${encodeURIComponent(m)}/rules`}
              className={`rounded px-2 py-1 ${m === mailbox ? "bg-zinc-900 text-white dark:bg-white dark:text-zinc-900" : "text-zinc-500"}`}
            >
              {m}
            </Link>
          ))}
        </nav>
        <span className="text-xs text-zinc-500">
          {user.email}
          {authDisabled() && <strong className="ml-2 rounded bg-amber-200 px-1.5 py-0.5 text-amber-900">auth off</strong>}
        </span>
      </header>
      <nav className="mb-6 flex gap-4 text-sm">
        <Link href={`/mailboxes/${encodeURIComponent(mailbox)}/rules`} className="hover:underline">Rules</Link>
        <Link href={`/mailboxes/${encodeURIComponent(mailbox)}/activity`} className="hover:underline">Activity</Link>
        <Link href={`/mailboxes/${encodeURIComponent(mailbox)}/settings`} className="hover:underline">Settings</Link>
      </nav>
      {children}
    </div>
  );
}
