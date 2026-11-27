export interface EmailAddress {
  name?: string;
  address: string;
}

/** The subset of a Graph message the rules engine needs. */
export interface IncomingEmail {
  id: string;
  internetMessageId: string;
  conversationId: string;
  from: EmailAddress;
  to: EmailAddress[];
  cc: EmailAddress[];
  subject: string;
  bodyText: string;
  hasAttachments: boolean;
  importance: "low" | "normal" | "high";
  /** Header names lower-cased. */
  headers: Record<string, string>;
}

/** All set fields must match (AND). An empty matcher matches everything. */
export interface Matcher {
  /** Full addresses or `@domain` suffixes, case-insensitive. Any one matches. */
  fromAny?: string[];
  /** Mailbox address must appear in To (not just Cc). */
  sentDirectlyToMe?: boolean;
  subjectContains?: string[];
  subjectRegex?: string;
  bodyContains?: string[];
  hasAttachments?: boolean;
  importance?: IncomingEmail["importance"];
}

export type Action =
  | { type: "skip" }
  | { type: "template"; body: string; replyAll: boolean }
  | { type: "ai"; prompt: string; model?: string; replyAll: boolean };

export interface Rule {
  id: string;
  name: string;
  enabled: boolean;
  matcher: Matcher;
  action: Action;
}

export type Decision =
  | { outcome: "skipped"; reason: string; ruleId?: string }
  | { outcome: "matched"; rule: Rule };
