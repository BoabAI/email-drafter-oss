import { DateTime } from "luxon";
import type { EmailAddress, IncomingEmail } from "./types";

export interface GraphCredentials {
  tenantId: string;
  clientId: string;
  clientSecret: string;
}

export class GraphError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(`Graph ${status} ${code}: ${message}`);
  }
}

interface GraphRecipient {
  emailAddress?: { name?: string; address?: string };
}

interface GraphMessage {
  id: string;
  internetMessageId?: string;
  conversationId?: string;
  from?: GraphRecipient;
  toRecipients?: GraphRecipient[];
  ccRecipients?: GraphRecipient[];
  subject?: string;
  body?: { contentType: string; content: string };
  hasAttachments?: boolean;
  importance?: string;
  receivedDateTime?: string;
  webLink?: string;
  internetMessageHeaders?: { name: string; value: string }[];
}

export interface ThreadMessage {
  from: EmailAddress;
  receivedDateTime: string;
  bodyText: string;
}

export interface Draft {
  id: string;
  webLink: string;
}

const GRAPH = "https://graph.microsoft.com/v1.0";
const MESSAGE_FIELDS =
  "id,internetMessageId,conversationId,from,toRecipients,ccRecipients,subject,body,hasAttachments,importance,receivedDateTime,internetMessageHeaders";

function address(r: GraphRecipient | undefined): EmailAddress {
  return { name: r?.emailAddress?.name, address: r?.emailAddress?.address ?? "" };
}

function importance(value: string | undefined): IncomingEmail["importance"] {
  return value === "low" || value === "high" ? value : "normal";
}

/** App-only Graph client for mailbox work. Raw fetch keeps the Lambda bundle small. */
export class GraphClient {
  private token: { value: string; expiresAt: number } | null = null;

  constructor(private readonly credentials: GraphCredentials) {}

  private async accessToken(): Promise<string> {
    if (this.token && this.token.expiresAt > Date.now() + 60_000) return this.token.value;
    const { tenantId, clientId, clientSecret } = this.credentials;
    const res = await fetch(`https://login.microsoftonline.com/${tenantId}/oauth2/v2.0/token`, {
      method: "POST",
      body: new URLSearchParams({
        grant_type: "client_credentials",
        client_id: clientId,
        client_secret: clientSecret,
        scope: "https://graph.microsoft.com/.default",
      }),
    });
    if (!res.ok) throw new GraphError(res.status, "TokenRequestFailed", "could not obtain an app-only token");
    const json = (await res.json()) as { access_token: string; expires_in: number };
    this.token = { value: json.access_token, expiresAt: Date.now() + json.expires_in * 1000 };
    return this.token.value;
  }

  private async request<T>(url: string, init: { method?: string; body?: unknown; textBody?: boolean } = {}): Promise<T> {
    const headers: Record<string, string> = { Authorization: `Bearer ${await this.accessToken()}` };
    if (init.body !== undefined) headers["Content-Type"] = "application/json";
    if (init.textBody) headers.Prefer = 'outlook.body-content-type="text"';
    const res = await fetch(url.startsWith("https://") ? url : `${GRAPH}${url}`, {
      method: init.method ?? "GET",
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
    if (!res.ok) {
      const err = (await res.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null;
      throw new GraphError(res.status, err?.error?.code ?? "Unknown", err?.error?.message ?? res.statusText);
    }
    return (await res.json()) as T;
  }

  private user(mailbox: string): string {
    return `/users/${encodeURIComponent(mailbox)}`;
  }

  /**
   * Ids of inbox messages created since `deltaLink`. With no deltaLink it only takes a
   * baseline and returns no ids, so enabling never backfills. The baseline filters on
   * "received from now on" (Graph bakes the filter into the deltaLink), which keeps the
   * first round to one small page instead of walking the whole inbox.
   */
  async inboxChanges(mailbox: string, deltaLink: string | null): Promise<{ messageIds: string[]; deltaLink: string }> {
    const now = DateTime.utc().toISO({ suppressMilliseconds: true });
    let url =
      deltaLink ??
      `${this.user(mailbox)}/mailFolders/inbox/messages/delta?$select=id&changeType=created&$filter=${encodeURIComponent(`receivedDateTime ge ${now}`)}`;
    const messageIds: string[] = [];
    for (;;) {
      const page = await this.request<{
        value: { id: string; "@removed"?: unknown }[];
        "@odata.nextLink"?: string;
        "@odata.deltaLink"?: string;
      }>(url);
      if (deltaLink) {
        for (const item of page.value) if (!item["@removed"]) messageIds.push(item.id);
      }
      if (page["@odata.deltaLink"]) return { messageIds, deltaLink: page["@odata.deltaLink"] };
      if (!page["@odata.nextLink"]) throw new GraphError(500, "NoDeltaLink", "delta response had neither nextLink nor deltaLink");
      url = page["@odata.nextLink"];
    }
  }

  /** Ids of the most recent inbox messages, newest first. */
  async recentInboxIds(mailbox: string, top: number): Promise<string[]> {
    const page = await this.request<{ value: { id: string }[] }>(
      `${this.user(mailbox)}/mailFolders/inbox/messages?$select=id&$orderby=receivedDateTime desc&$top=${top}`,
    );
    return page.value.map((m) => m.id);
  }

  async getMessage(mailbox: string, messageId: string): Promise<IncomingEmail & { receivedDateTime: string }> {
    const m = await this.request<GraphMessage>(
      `${this.user(mailbox)}/messages/${encodeURIComponent(messageId)}?$select=${MESSAGE_FIELDS}`,
      { textBody: true },
    );
    const headers: Record<string, string> = {};
    for (const h of m.internetMessageHeaders ?? []) headers[h.name.toLowerCase()] = h.value;
    return {
      id: m.id,
      internetMessageId: m.internetMessageId ?? m.id,
      conversationId: m.conversationId ?? "",
      from: address(m.from),
      to: (m.toRecipients ?? []).map(address),
      cc: (m.ccRecipients ?? []).map(address),
      subject: m.subject ?? "",
      bodyText: m.body?.content ?? "",
      hasAttachments: m.hasAttachments ?? false,
      importance: importance(m.importance),
      headers,
      receivedDateTime: m.receivedDateTime ?? "",
    };
  }

  /** Whole conversation, oldest first. Sorted here: Graph rejects $filter on conversationId combined with $orderby. */
  async getThread(mailbox: string, conversationId: string): Promise<ThreadMessage[]> {
    const filter = encodeURIComponent(`conversationId eq '${conversationId.replace(/'/g, "''")}'`);
    const page = await this.request<{ value: GraphMessage[] }>(
      `${this.user(mailbox)}/messages?$filter=${filter}&$select=from,receivedDateTime,body,isDraft&$top=25`,
      { textBody: true },
    );
    return page.value
      .filter((m) => !(m as GraphMessage & { isDraft?: boolean }).isDraft)
      .map((m) => ({
        from: address(m.from),
        receivedDateTime: m.receivedDateTime ?? "",
        bodyText: m.body?.content ?? "",
      }))
      .sort((a, b) => a.receivedDateTime.localeCompare(b.receivedDateTime));
  }

  /**
   * Self-test only: drops a synthetic received-looking email straight into the Inbox.
   * Nothing is sent. `Integer 0x0E07 = 1` (PidTagMessageFlags: read) stops Exchange marking it as a draft.
   */
  async seedInboxMessage(mailbox: string, from: EmailAddress, subject: string, text: string): Promise<string> {
    const created = await this.request<GraphMessage>(`${this.user(mailbox)}/mailFolders/inbox/messages`, {
      method: "POST",
      body: {
        subject,
        body: { contentType: "text", content: text },
        from: { emailAddress: from },
        sender: { emailAddress: from },
        toRecipients: [{ emailAddress: { address: mailbox } }],
        singleValueExtendedProperties: [{ id: "Integer 0x0E07", value: "1" }],
      },
    });
    const check = await this.request<{ isDraft?: boolean }>(`${this.user(mailbox)}/messages/${encodeURIComponent(created.id)}?$select=isDraft`);
    if (check.isDraft) throw new GraphError(500, "SeedIsDraft", "seeded message is still flagged as a draft, so it cannot be replied to");
    return created.id;
  }

  /** Newest draft in the mailbox, for verifying a run. */
  async latestDraft(mailbox: string): Promise<{ subject: string; createdDateTime: string; categories: string[]; bodyPreview: string; bodyHtml: string } | null> {
    const page = await this.request<{ value: (GraphMessage & { createdDateTime: string; categories?: string[]; bodyPreview?: string })[] }>(
      `${this.user(mailbox)}/mailFolders/drafts/messages?$top=1&$orderby=createdDateTime desc&$select=subject,createdDateTime,categories,bodyPreview,body`,
    );
    const d = page.value[0];
    if (!d) return null;
    return { subject: d.subject ?? "", createdDateTime: d.createdDateTime, categories: d.categories ?? [], bodyPreview: d.bodyPreview ?? "", bodyHtml: d.body?.content ?? "" };
  }

  /** Creates a reply draft in the mailbox's Drafts folder, with the thread quoted below `html`. */
  async createReplyDraft(mailbox: string, messageId: string, html: string, replyAll: boolean): Promise<Draft> {
    const base = `${this.user(mailbox)}/messages`;
    const draft = await this.request<GraphMessage>(
      `${base}/${encodeURIComponent(messageId)}/${replyAll ? "createReplyAll" : "createReply"}`,
      { method: "POST", body: {} },
    );
    // Read-modify-write rather than createReply's `comment`: our HTML stays intact above the quoted thread.
    const quoted = draft.body?.content ?? "";
    const block = `<div>${html}</div><br>`;
    const content = /<body[^>]*>/i.test(quoted) ? quoted.replace(/<body[^>]*>/i, (tag) => `${tag}${block}`) : `${block}${quoted}`;
    const updated = await this.request<GraphMessage>(`${base}/${encodeURIComponent(draft.id)}`, {
      method: "PATCH",
      body: { body: { contentType: "html", content }, categories: ["AI draft"] },
    });
    return { id: updated.id, webLink: updated.webLink ?? draft.webLink ?? "" };
  }
}
