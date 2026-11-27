import { requireMailbox } from "@/lib/access";
import { saveRule } from "../actions";
import { RuleForm } from "../rule-form";

export default async function NewRulePage({ params }: PageProps<"/mailboxes/[mailbox]/rules/new">) {
  const { mailbox } = await requireMailbox((await params).mailbox);
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">New rule</h1>
      <RuleForm backHref={`/mailboxes/${encodeURIComponent(mailbox)}/rules`} action={saveRule.bind(null, mailbox, null)} />
    </div>
  );
}
