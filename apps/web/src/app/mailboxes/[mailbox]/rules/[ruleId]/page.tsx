import { notFound } from "next/navigation";
import { requireMailbox } from "@/lib/access";
import { store } from "@/lib/store";
import { saveRule } from "../actions";
import { RuleForm } from "../rule-form";

export default async function EditRulePage({ params }: PageProps<"/mailboxes/[mailbox]/rules/[ruleId]">) {
  const { mailbox: raw, ruleId } = await params;
  const { mailbox } = await requireMailbox(raw);
  const rule = (await store.get(mailbox))?.rules.find((r) => r.id === ruleId);
  if (!rule) notFound();
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Edit rule</h1>
      <RuleForm rule={rule} backHref={`/mailboxes/${encodeURIComponent(mailbox)}/rules`} action={saveRule.bind(null, mailbox, ruleId)} />
    </div>
  );
}
