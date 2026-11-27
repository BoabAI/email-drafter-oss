import { ConditionalCheckFailedException, DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, GetCommand, PutCommand, QueryCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { DateTime } from "luxon";
import { type Activity, activitySchema, type MailboxConfig, mailboxConfigSchema, mailboxSchema, type Settings } from "./schema";

const ACTIVITY_DAYS = 90;

/**
 * Single-table layout:
 *   CONFIG      / MBX#<smtp>            settings, managers, deltaLink (one Query lists every mailbox)
 *   MBX#<smtp>  / RULES                 ordered rule list (one item, so reorders are atomic)
 *   MBX#<smtp>  / MSG#<messageId>       activity log, metadata only, TTL
 *   MBX#<smtp>  / COUNT#<yyyy-mm-dd>    AI drafts created that UTC day
 */
export class DynamoStore {
  private readonly db: DynamoDBDocumentClient;

  constructor(
    private readonly table: string,
    region = "ap-southeast-2",
  ) {
    this.db = DynamoDBDocumentClient.from(new DynamoDBClient({ region }), {
      marshallOptions: { removeUndefinedValues: true },
    });
  }

  private mbx(mailbox: string): string {
    return `MBX#${mailboxSchema.parse(mailbox)}`;
  }

  private async configItem(mailbox: string): Promise<Record<string, unknown> | undefined> {
    const res = await this.db.send(new GetCommand({ TableName: this.table, Key: { pk: "CONFIG", sk: this.mbx(mailbox) } }));
    return res.Item;
  }

  async get(mailbox: string): Promise<MailboxConfig | null> {
    const [config, rules] = await Promise.all([
      this.configItem(mailbox),
      this.db.send(new GetCommand({ TableName: this.table, Key: { pk: this.mbx(mailbox), sk: "RULES" } })),
    ]);
    if (!config && !rules.Item) return null;
    return mailboxConfigSchema.parse({ ...config, mailbox, rules: rules.Item?.rules ?? [] });
  }

  private async allConfigs(): Promise<Record<string, unknown>[]> {
    const items: Record<string, unknown>[] = [];
    let start: Record<string, unknown> | undefined;
    do {
      const page = await this.db.send(
        new QueryCommand({
          TableName: this.table,
          KeyConditionExpression: "pk = :pk",
          ExpressionAttributeValues: { ":pk": "CONFIG" },
          ExclusiveStartKey: start,
        }),
      );
      items.push(...(page.Items ?? []));
      start = page.LastEvaluatedKey;
    } while (start);
    return items;
  }

  async listManagedBy(email: string): Promise<string[]> {
    const configs = await this.allConfigs();
    return configs
      .filter((c) => Array.isArray(c.managers) && c.managers.includes(email))
      .map((c) => String(c.mailbox));
  }

  async listEnabled(): Promise<string[]> {
    const configs = await this.allConfigs();
    return configs.filter((c) => c.enabled === true).map((c) => String(c.mailbox));
  }

  async saveRules(mailbox: string, rules: MailboxConfig["rules"]): Promise<void> {
    await this.db.send(new PutCommand({ TableName: this.table, Item: { pk: this.mbx(mailbox), sk: "RULES", rules } }));
  }

  /** Disabling also drops the deltaLink, so switching back on starts from "now" instead of backfilling the gap. */
  async saveSettings(mailbox: string, settings: Settings): Promise<void> {
    await this.db.send(
      new UpdateCommand({
        TableName: this.table,
        Key: { pk: "CONFIG", sk: this.mbx(mailbox) },
        UpdateExpression:
          "SET mailbox = :m, enabled = :e, note = :n, defaultModel = :d, managers = if_not_exists(managers, :none)" +
          (settings.enabled ? "" : " REMOVE deltaLink"),
        ExpressionAttributeValues: {
          ":m": mailboxSchema.parse(mailbox),
          ":e": settings.enabled,
          ":n": settings.note,
          ":d": settings.defaultModel,
          ":none": [],
        },
      }),
    );
  }

  async getDeltaLink(mailbox: string): Promise<string | null> {
    const link = (await this.configItem(mailbox))?.deltaLink;
    return typeof link === "string" ? link : null;
  }

  /** Only while the mailbox is still enabled, so a disable during a run isn't undone. */
  async setDeltaLink(mailbox: string, deltaLink: string): Promise<void> {
    try {
      await this.db.send(
        new UpdateCommand({
          TableName: this.table,
          Key: { pk: "CONFIG", sk: this.mbx(mailbox) },
          UpdateExpression: "SET deltaLink = :l",
          ConditionExpression: "enabled = :t",
          ExpressionAttributeValues: { ":l": deltaLink, ":t": true },
        }),
      );
    } catch (err) {
      if (!(err instanceof ConditionalCheckFailedException)) throw err;
    }
  }

  /** First caller wins. False means this message was already handled (delta can return it more than once). */
  async claimMessage(mailbox: string, activity: Activity): Promise<boolean> {
    try {
      await this.db.send(
        new PutCommand({
          TableName: this.table,
          Item: {
            pk: this.mbx(mailbox),
            sk: `MSG#${activity.internetMessageId}`,
            ...activity,
            expiresAt: DateTime.utc().plus({ days: ACTIVITY_DAYS }).toUnixInteger(),
          },
          ConditionExpression: "attribute_not_exists(pk)",
        }),
      );
      return true;
    } catch (err) {
      if (err instanceof ConditionalCheckFailedException) return false;
      throw err;
    }
  }

  async recordOutcome(
    mailbox: string,
    internetMessageId: string,
    result: Pick<Activity, "outcome" | "detail" | "ruleName" | "draftLink">,
  ): Promise<void> {
    await this.db.send(
      new UpdateCommand({
        TableName: this.table,
        Key: { pk: this.mbx(mailbox), sk: `MSG#${internetMessageId}` },
        UpdateExpression: "SET outcome = :o, detail = :d, ruleName = :r, draftLink = :l",
        ExpressionAttributeValues: {
          ":o": result.outcome,
          ":d": result.detail,
          ":r": result.ruleName ?? null,
          ":l": result.draftLink ?? null,
        },
      }),
    );
  }

  /** Atomically takes one of today's AI-draft slots. False once the daily cap is reached. */
  async takeDailySlot(mailbox: string, cap: number): Promise<boolean> {
    const now = DateTime.utc();
    try {
      await this.db.send(
        new UpdateCommand({
          TableName: this.table,
          Key: { pk: this.mbx(mailbox), sk: `COUNT#${now.toISODate()}` },
          UpdateExpression: "ADD used :one SET expiresAt = :ttl",
          ConditionExpression: "attribute_not_exists(used) OR used < :cap",
          ExpressionAttributeValues: { ":one": 1, ":cap": cap, ":ttl": now.plus({ days: 7 }).toUnixInteger() },
        }),
      );
      return true;
    } catch (err) {
      if (err instanceof ConditionalCheckFailedException) return false;
      throw err;
    }
  }

  async recentActivity(mailbox: string, limit = 50): Promise<Activity[]> {
    const items: Record<string, unknown>[] = [];
    let start: Record<string, unknown> | undefined;
    do {
      const page = await this.db.send(
        new QueryCommand({
          TableName: this.table,
          KeyConditionExpression: "pk = :pk AND begins_with(sk, :msg)",
          ExpressionAttributeValues: { ":pk": this.mbx(mailbox), ":msg": "MSG#" },
          ExclusiveStartKey: start,
        }),
      );
      items.push(...(page.Items ?? []));
      start = page.LastEvaluatedKey;
    } while (start);
    return items
      .map((i) => activitySchema.parse({ ...i, ruleName: i.ruleName ?? undefined, draftLink: i.draftLink ?? undefined }))
      .sort((a, b) => b.receivedAt.localeCompare(a.receivedAt))
      .slice(0, limit);
  }
}
