// Draft replies for N random recent inbox emails, using one ad-hoc AI instruction instead of the saved rules.
// TABLE_NAME=… bun --env-file=apps/web/.env.local functions/drafter/scripts/draft-random.ts [count] [mailbox]
import { globalSkipReason, GraphClient } from "@email-drafter/core";
import { DynamoStore } from "@email-drafter/core/dynamo-store";
import { processMessage } from "../src/handler";

const count = Number(process.argv[2] ?? 5);
const mailbox = process.argv[3] ?? "you@example.com";
const POOL = 150;

const graph = new GraphClient({
  tenantId: process.env.GRAPH_TENANT_ID ?? "",
  clientId: process.env.GRAPH_CLIENT_ID ?? "",
  clientSecret: process.env.GRAPH_CLIENT_SECRET ?? "",
});
const store = new DynamoStore(process.env.TABLE_NAME ?? "");
const saved = await store.get(mailbox);
if (!saved) throw new Error(`no settings for ${mailbox}`);

const config = {
  ...saved,
  rules: [
    {
      id: "adhoc-random-sample",
      name: "Ad-hoc: random inbox sample",
      enabled: true,
      matcher: {},
      action: {
        type: "ai" as const,
        prompt:
          "Write the reply the mailbox owner would most plausibly send. Answer what is asked, keep it short, and if it is unclear what the sender needs, acknowledge the email and ask one clarifying question.",
        replyAll: false,
      },
    },
  ],
};

const ids = await graph.recentInboxIds(mailbox, POOL);
for (let i = ids.length - 1; i > 0; i--) {
  const j = Math.floor(Math.random() * (i + 1));
  [ids[i], ids[j]] = [ids[j]!, ids[i]!];
}

let drafted = 0;
let skipped = 0;
for (const id of ids) {
  if (drafted >= count) break;
  const email = await graph.getMessage(mailbox, id);
  // Not worth a reply (newsletters, no-reply, auto-replies): pick another instead of logging a skip.
  if (globalSkipReason(email, mailbox)) {
    skipped++;
    continue;
  }
  const result = await processMessage(mailbox, config, id, false);
  console.log(`${result.padEnd(9)} ${email.receivedDateTime.slice(0, 10)}  ${email.from.address}  |  ${email.subject.slice(0, 70)}`);
  if (result === "drafted") drafted++;
}
console.log(`\n${drafted} drafted; ${skipped} of the random picks passed over as newsletters / no-reply / automated`);
