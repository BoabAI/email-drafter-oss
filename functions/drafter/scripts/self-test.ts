// End-to-end check without sending any mail.
//   seed:   bun --env-file=apps/web/.env.local functions/drafter/scripts/self-test.ts seed [mailbox]
//   verify: bun --env-file=apps/web/.env.local functions/drafter/scripts/self-test.ts verify [mailbox]
// Needs an enabled rule whose subject filter contains "email drafter self-test".
import { GraphClient } from "@email-drafter/core";

const [command, mailbox = "you@example.com"] = process.argv.slice(2);
const graph = new GraphClient({
  tenantId: process.env.GRAPH_TENANT_ID ?? "",
  clientId: process.env.GRAPH_CLIENT_ID ?? "",
  clientSecret: process.env.GRAPH_CLIENT_SECRET ?? "",
});

if (command === "seed") {
  const id = await graph.seedInboxMessage(
    mailbox,
    { name: "Drafter Self-Test", address: "selftest@example.com" },
    "Email drafter self-test",
    "Hi there,\n\nThis is an automated self-test of the email drafter. Could you confirm which day next week suits you for a 30 minute call?\n\nThanks,\nSelf-Test",
  );
  console.log("seeded inbox message", id.slice(0, 24) + "…");
} else if (command === "verify") {
  const draft = await graph.latestDraft(mailbox);
  if (!draft) {
    console.log("no drafts found");
  } else {
    console.log(JSON.stringify({ ...draft, bodyHtml: undefined, quotesThread: /self-test of the email drafter/i.test(draft.bodyHtml), htmlChars: draft.bodyHtml.length }, null, 2));
  }
} else {
  console.log("usage: self-test.ts seed|verify [mailbox]");
}
