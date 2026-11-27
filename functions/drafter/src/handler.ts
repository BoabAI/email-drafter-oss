import { AnthropicBedrock } from "@anthropic-ai/bedrock-sdk";
import { GetSecretValueCommand, SecretsManagerClient } from "@aws-sdk/client-secrets-manager";
import { buildDraftPrompt, decide, GraphClient, type GraphCredentials, GraphError, renderTemplate, textToHtml } from "@email-drafter/core";
import { DynamoStore } from "@email-drafter/core/dynamo-store";
import type { MailboxConfig } from "@email-drafter/core/schema";

const REGION = "ap-southeast-2";
const DAILY_AI_DRAFT_CAP = 50;

function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

async function graphCredentials(): Promise<GraphCredentials> {
  const arn = process.env.GRAPH_SECRET_ARN;
  if (!arn) {
    return { tenantId: env("GRAPH_TENANT_ID"), clientId: env("GRAPH_CLIENT_ID"), clientSecret: env("GRAPH_CLIENT_SECRET") };
  }
  const res = await new SecretsManagerClient({ region: REGION }).send(new GetSecretValueCommand({ SecretId: arn }));
  const parsed: unknown = JSON.parse(res.SecretString ?? "{}");
  if (typeof parsed !== "object" || parsed === null) throw new Error("Graph secret is not a JSON object");
  const { tenantId, clientId, clientSecret } = parsed as Record<string, unknown>;
  if (typeof tenantId !== "string" || typeof clientId !== "string" || typeof clientSecret !== "string") {
    throw new Error("Graph secret must contain tenantId, clientId and clientSecret");
  }
  return { tenantId, clientId, clientSecret };
}

// Reused across warm invocations.
let clients: { graph: GraphClient; store: DynamoStore; bedrock: AnthropicBedrock } | undefined;

async function getClients() {
  clients ??= {
    graph: new GraphClient(await graphCredentials()),
    store: new DynamoStore(env("TABLE_NAME"), REGION),
    bedrock: new AnthropicBedrock({ awsRegion: REGION }),
  };
  return clients;
}

async function writeWithAi(bedrock: AnthropicBedrock, model: string, system: string, user: string): Promise<string> {
  const response = await bedrock.messages.create({
    model,
    max_tokens: 16000,
    output_config: { effort: "medium" },
    system,
    messages: [{ role: "user", content: user }],
  });
  if (response.stop_reason === "refusal") throw new Error("the model declined to draft a reply");
  if (response.stop_reason === "max_tokens") throw new Error("the draft was cut off at the token limit");
  const text = response.content
    .filter((block) => block.type === "text")
    .map((block) => block.text)
    .join("")
    .trim();
  if (!text) throw new Error("the model returned an empty draft");
  return text;
}

export async function processMessage(mailbox: string, config: MailboxConfig, messageId: string, dryRun: boolean): Promise<string> {
  const { graph, store, bedrock } = await getClients();

  let email;
  try {
    email = await graph.getMessage(mailbox, messageId);
  } catch (err) {
    if (err instanceof GraphError && err.status === 404) return "gone"; // moved or deleted since the delta
    throw err;
  }

  const claimed = await store.claimMessage(mailbox, {
    internetMessageId: email.internetMessageId,
    receivedAt: email.receivedDateTime,
    from: email.from.address,
    subject: email.subject,
    outcome: "processing",
    detail: "",
  });
  if (!claimed) return "duplicate";

  try {
    const decision = decide(config.rules, email, mailbox);
    if (decision.outcome === "skipped") {
      await store.recordOutcome(mailbox, email.internetMessageId, { outcome: "skipped", detail: decision.reason });
      return "skipped";
    }

    const { rule } = decision;
    const action = rule.action;
    if (action.type === "skip") return "skipped"; // unreachable: decide() reports skip rules as skipped

    let text: string;
    if (action.type === "template") {
      text = renderTemplate(action.body, email);
    } else {
      if (!(await store.takeDailySlot(mailbox, DAILY_AI_DRAFT_CAP))) {
        await store.recordOutcome(mailbox, email.internetMessageId, {
          outcome: "skipped",
          detail: `daily limit of ${DAILY_AI_DRAFT_CAP} AI drafts reached`,
          ruleName: rule.name,
        });
        return "capped";
      }
      const thread = email.conversationId ? await graph.getThread(mailbox, email.conversationId) : [];
      const prompt = buildDraftPrompt({
        mailbox,
        note: config.note,
        instructions: action.prompt,
        email,
        thread: thread.length ? thread : [{ from: email.from, receivedDateTime: email.receivedDateTime, bodyText: email.bodyText }],
        replyAll: action.replyAll,
      });
      text = await writeWithAi(bedrock, action.model ?? config.defaultModel, prompt.system, prompt.user);
    }

    if (dryRun) {
      console.log(JSON.stringify({ level: "info", msg: "dry run: draft not created", mailbox, rule: rule.name, draftChars: text.length }));
      await store.recordOutcome(mailbox, email.internetMessageId, { outcome: "dry-run", detail: "draft not created (dry run)", ruleName: rule.name });
      return "dry-run";
    }

    const draft = await graph.createReplyDraft(mailbox, email.id, textToHtml(text), action.replyAll);
    await store.recordOutcome(mailbox, email.internetMessageId, { outcome: "drafted", detail: "", ruleName: rule.name, draftLink: draft.webLink });
    return "drafted";
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    await store.recordOutcome(mailbox, email.internetMessageId, { outcome: "error", detail: detail.slice(0, 500) });
    return "error";
  }
}

async function processMailbox(mailbox: string, dryRun: boolean): Promise<Record<string, number>> {
  const { graph, store } = await getClients();
  const config = await store.get(mailbox);
  if (!config?.enabled) return {};

  const previous = await store.getDeltaLink(mailbox);
  const changes = await graph.inboxChanges(mailbox, previous);
  const counts: Record<string, number> = previous ? {} : { baseline: 1 };
  for (const id of changes.messageIds) {
    const result = await processMessage(mailbox, config, id, dryRun);
    counts[result] = (counts[result] ?? 0) + 1;
  }
  await store.setDeltaLink(mailbox, changes.deltaLink);
  return counts;
}

/** Scheduled entry point: one pass over every enabled mailbox. Logs never contain email content. */
export async function handler(): Promise<{ mailboxes: number }> {
  const { store } = await getClients();
  const dryRun = process.env.GRAPH_DRY_RUN === "true";
  const mailboxes = await store.listEnabled();
  for (const mailbox of mailboxes) {
    try {
      const counts = await processMailbox(mailbox, dryRun);
      console.log(JSON.stringify({ level: "info", msg: "mailbox processed", mailbox, dryRun, ...counts }));
    } catch (err) {
      console.error(JSON.stringify({ level: "error", msg: "mailbox failed", mailbox, error: err instanceof Error ? err.message : String(err) }));
    }
  }
  return { mailboxes: mailboxes.length };
}
