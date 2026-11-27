import "server-only";
import { mkdir, readdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { DynamoStore } from "@email-drafter/core/dynamo-store";
import { type Activity, type MailboxConfig, mailboxConfigSchema, mailboxSchema, type Settings } from "@email-drafter/core/schema";

export interface MailboxStore {
  get(mailbox: string): Promise<MailboxConfig | null>;
  /** Mailboxes where `email` is listed as a manager. */
  listManagedBy(email: string): Promise<string[]>;
  saveRules(mailbox: string, rules: MailboxConfig["rules"]): Promise<void>;
  saveSettings(mailbox: string, settings: Settings): Promise<void>;
  recentActivity(mailbox: string): Promise<Activity[]>;
}

/** Offline development store, used when TABLE_NAME is not set: one JSON file per mailbox. The drafter never reads it. */
class FileStore implements MailboxStore {
  constructor(private readonly dir: string) {}

  private file(mailbox: string): string {
    return path.join(this.dir, `${mailboxSchema.parse(mailbox)}.json`);
  }

  async get(mailbox: string): Promise<MailboxConfig | null> {
    try {
      return mailboxConfigSchema.parse(JSON.parse(await readFile(this.file(mailbox), "utf8")));
    } catch (err) {
      if (err instanceof Error && "code" in err && err.code === "ENOENT") return null;
      throw err;
    }
  }

  async listManagedBy(email: string): Promise<string[]> {
    let names: string[];
    try {
      names = await readdir(this.dir);
    } catch {
      return [];
    }
    const configs = await Promise.all(
      names.filter((n) => n.endsWith(".json")).map((n) => this.get(n.slice(0, -".json".length))),
    );
    return configs.filter((c) => c?.managers.includes(email)).map((c) => c!.mailbox);
  }

  async saveRules(mailbox: string, rules: MailboxConfig["rules"]): Promise<void> {
    await this.update(mailbox, { rules });
  }

  async saveSettings(mailbox: string, settings: Settings): Promise<void> {
    await this.update(mailbox, settings);
  }

  async recentActivity(): Promise<Activity[]> {
    return [];
  }

  private async update(mailbox: string, changes: Partial<MailboxConfig>): Promise<void> {
    const existing = (await this.get(mailbox)) ?? mailboxConfigSchema.parse({ mailbox });
    const config: MailboxConfig = { ...existing, ...changes, mailbox: existing.mailbox };
    await mkdir(this.dir, { recursive: true });
    const tmp = `${this.file(mailbox)}.${process.pid}.tmp`;
    await writeFile(tmp, JSON.stringify(config, null, 2));
    await rename(tmp, this.file(mailbox));
  }
}

export const store: MailboxStore = process.env.TABLE_NAME
  ? new DynamoStore(process.env.TABLE_NAME)
  : new FileStore(process.env.DATA_DIR ?? path.join(process.cwd(), ".data", "mailboxes"));
