"use server";

import { revalidatePath } from "next/cache";
import { requireMailbox } from "@/lib/access";
import { settingsSchema } from "@email-drafter/core/schema";
import { store } from "@/lib/store";

export interface SettingsFormState {
  errors: string[];
  /** Number of successful saves; the form remounts on it so fields show the stored values after React's post-action reset. */
  saves?: number;
}

export async function saveSettings(
  rawMailbox: string,
  prev: SettingsFormState,
  form: FormData,
): Promise<SettingsFormState> {
  const { mailbox } = await requireMailbox(rawMailbox);
  const parsed = settingsSchema.safeParse({
    enabled: form.get("enabled") === "on",
    note: form.get("note"),
    defaultModel: form.get("defaultModel"),
  });
  if (!parsed.success) {
    return { errors: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`), saves: prev.saves };
  }
  await store.saveSettings(mailbox, parsed.data);
  revalidatePath(`/mailboxes/${encodeURIComponent(mailbox)}/settings`);
  return { errors: [], saves: (prev.saves ?? 0) + 1 };
}
