import "server-only";
import { notFound } from "next/navigation";
import { getCurrentUser, type PortalUser } from "./auth";
import { mailboxSchema } from "@email-drafter/core/schema";
import { store } from "./store";

/** A user's own mailbox, plus any mailbox an admin has made them a manager of. */
export async function listMailboxes(user: PortalUser): Promise<string[]> {
  const managed = await store.listManagedBy(user.email);
  return [user.email, ...managed.filter((m) => m !== user.email).sort()];
}

/** Route params arrive percent-encoded (`you%40example.com`); malformed escapes must 404, not throw. */
function safeDecode(raw: string): string | null {
  try {
    return decodeURIComponent(raw);
  } catch {
    return null;
  }
}

/**
 * Every page and action touching a mailbox goes through this. 404 rather than
 * 403 so the portal doesn't reveal which mailboxes are enrolled.
 */
export async function requireMailbox(raw: string): Promise<{ user: PortalUser; mailbox: string }> {
  const user = await getCurrentUser();
  const parsed = mailboxSchema.safeParse(safeDecode(raw));
  if (!parsed.success) notFound();
  const mailbox = parsed.data;
  if (mailbox !== user.email) {
    const config = await store.get(mailbox);
    if (!config?.managers.includes(user.email)) notFound();
  }
  return { user, mailbox };
}
