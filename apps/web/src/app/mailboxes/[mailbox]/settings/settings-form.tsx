"use client";

import { useActionState } from "react";
import { MODELS, type Settings } from "@email-drafter/core/schema";
import type { SettingsFormState } from "./actions";

const input = "w-full rounded border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900";
const label = "block text-sm font-medium mb-1";
const hint = "mt-1 text-xs text-zinc-500";

export function SettingsForm({
  settings,
  action,
}: {
  settings: Settings;
  action: (prev: SettingsFormState, form: FormData) => Promise<SettingsFormState>;
}) {
  const [state, formAction, pending] = useActionState(action, { errors: [] });

  return (
    <form key={state.saves} action={formAction} className="space-y-6">
      {state.errors.length > 0 && (
        <ul role="alert" className="rounded border border-red-300 bg-red-50 p-3 text-sm text-red-800">
          {state.errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}

      <div>
        <label className="flex items-center gap-2 text-sm font-medium">
          <input type="checkbox" name="enabled" defaultChecked={settings.enabled} /> Draft replies for this mailbox
        </label>
        <p className={hint}>Only email that arrives after you switch this on is considered. Nothing is ever sent.</p>
      </div>

      <div>
        <label className={label} htmlFor="note">About me</label>
        <textarea className={input} id="note" name="note" rows={8} maxLength={4000} defaultValue={settings.note} />
        <p className={hint}>Who you are, how you like to write, and standing facts. The AI reads this with every draft.</p>
      </div>

      <div>
        <label className={label} htmlFor="defaultModel">Default model</label>
        <select className={input} id="defaultModel" name="defaultModel" defaultValue={settings.defaultModel}>
          {MODELS.map((id) => (
            <option key={id} value={id}>{id}</option>
          ))}
        </select>
        <p className={hint}>Used by AI rules that don&apos;t pick their own.</p>
      </div>

      <div className="flex items-center gap-3">
        <button type="submit" disabled={pending} className="rounded bg-zinc-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50 dark:bg-white dark:text-zinc-900">
          {pending ? "Saving…" : "Save settings"}
        </button>
        {state.saves !== undefined && state.errors.length === 0 && !pending && <span role="status" className="text-sm text-green-700">Saved</span>}
      </div>
    </form>
  );
}
