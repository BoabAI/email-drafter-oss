// Read-only check of Graph access: bun --env-file=apps/web/.env.local functions/drafter/scripts/graph-probe.ts [mailbox]
import { decide, GraphClient, GraphError } from "@email-drafter/core";

const mailbox = process.argv[2] ?? "you@example.com";
const graph = new GraphClient({
  tenantId: process.env.GRAPH_TENANT_ID ?? "",
  clientId: process.env.GRAPH_CLIENT_ID ?? "",
  clientSecret: process.env.GRAPH_CLIENT_SECRET ?? "",
});

try {
  const baseline = await graph.inboxChanges(mailbox, null);
  console.log("baseline ids:", baseline.messageIds.length, "deltaLink:", baseline.deltaLink.slice(0, 80) + "…");
  const again = await graph.inboxChanges(mailbox, baseline.deltaLink);
  console.log("changes since baseline:", again.messageIds.length);
} catch (err) {
  console.log("delta failed:", err instanceof GraphError ? err.message : err);
}
