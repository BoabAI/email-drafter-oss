import { requireMailbox } from "@/lib/access";
import { settingsSchema } from "@email-drafter/core/schema";
import { store } from "@/lib/store";
import { saveSettings } from "./actions";
import { SettingsForm } from "./settings-form";

export default async function SettingsPage({ params }: PageProps<"/mailboxes/[mailbox]/settings">) {
  const { mailbox } = await requireMailbox((await params).mailbox);
  const settings = settingsSchema.parse((await store.get(mailbox)) ?? {});
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Settings</h1>
      <SettingsForm settings={settings} action={saveSettings.bind(null, mailbox)} />
    </div>
  );
}
