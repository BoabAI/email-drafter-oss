// One-off: copy the portal's local JSON store into DynamoDB.
// bun functions/drafter/scripts/migrate-file-store.ts <table> [dir]
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { DynamoStore } from "@email-drafter/core/dynamo-store";
import { mailboxConfigSchema } from "@email-drafter/core/schema";

const table = process.argv[2];
if (!table) throw new Error("usage: migrate-file-store.ts <table> [dir]");
const dir = process.argv[3] ?? "apps/web/.data/mailboxes";
const store = new DynamoStore(table);

for (const name of (await readdir(dir)).filter((n) => n.endsWith(".json"))) {
  const config = mailboxConfigSchema.parse(JSON.parse(await readFile(path.join(dir, name), "utf8")));
  await store.saveRules(config.mailbox, config.rules);
  // Always migrated switched off: enabling is a deliberate act in the portal.
  await store.saveSettings(config.mailbox, { enabled: false, note: config.note, defaultModel: config.defaultModel });
  console.log(`migrated ${config.mailbox}: ${config.rules.length} rule(s)`);
}
