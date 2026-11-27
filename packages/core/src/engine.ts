import type { Decision, IncomingEmail, Matcher, Rule } from "./types";

const NO_REPLY = /^(no-?reply|do-?not-?reply|mailer-daemon|postmaster|bounces?)@/i;

/** Emails that should never get a draft, whatever the user's rules say. */
export function globalSkipReason(email: IncomingEmail, mailbox: string): string | null {
  const from = email.from.address.toLowerCase();
  if (from === mailbox.toLowerCase()) return "sent by mailbox owner";
  if (NO_REPLY.test(from)) return "no-reply sender";

  const autoSubmitted = email.headers["auto-submitted"];
  if (autoSubmitted && autoSubmitted.toLowerCase() !== "no") return "auto-submitted";
  if (email.headers["x-auto-response-suppress"]) return "auto-response suppressed";
  if (email.headers["list-unsubscribe"] || email.headers["list-id"]) return "mailing list";
  const precedence = email.headers["precedence"]?.toLowerCase();
  if (precedence === "bulk" || precedence === "junk" || precedence === "list") return "bulk mail";

  return null;
}

function containsAny(haystack: string, needles: string[]): boolean {
  const h = haystack.toLowerCase();
  return needles.some((n) => h.includes(n.toLowerCase()));
}

function fromMatches(address: string, patterns: string[]): boolean {
  const a = address.toLowerCase();
  return patterns.some((p) => {
    const pattern = p.trim().toLowerCase();
    return pattern.startsWith("@") ? a.endsWith(pattern) : a === pattern;
  });
}

function regexMatches(source: string, subject: string): boolean {
  try {
    return new RegExp(source, "i").test(subject);
  } catch {
    return false;
  }
}

export function matches(matcher: Matcher, email: IncomingEmail, mailbox: string): boolean {
  const m = matcher;
  if (m.fromAny?.length && !fromMatches(email.from.address, m.fromAny)) return false;
  if (m.sentDirectlyToMe !== undefined) {
    const direct = email.to.some((t) => t.address.toLowerCase() === mailbox.toLowerCase());
    if (direct !== m.sentDirectlyToMe) return false;
  }
  if (m.subjectContains?.length && !containsAny(email.subject, m.subjectContains)) return false;
  if (m.subjectRegex && !regexMatches(m.subjectRegex, email.subject)) return false;
  if (m.bodyContains?.length && !containsAny(email.bodyText, m.bodyContains)) return false;
  if (m.hasAttachments !== undefined && email.hasAttachments !== m.hasAttachments) return false;
  if (m.importance && email.importance !== m.importance) return false;
  return true;
}

/** First enabled rule that matches wins. No match means no draft. */
export function decide(rules: Rule[], email: IncomingEmail, mailbox: string): Decision {
  const skip = globalSkipReason(email, mailbox);
  if (skip) return { outcome: "skipped", reason: skip };

  const rule = rules.find((r) => r.enabled && matches(r.matcher, email, mailbox));
  if (!rule) return { outcome: "skipped", reason: "no rule matched" };
  if (rule.action.type === "skip") {
    return { outcome: "skipped", reason: `rule: ${rule.name}`, ruleId: rule.id };
  }
  return { outcome: "matched", rule };
}

/** Fills `{{sender.name}}`, `{{sender.firstName}}`, `{{sender.email}}`, `{{subject}}`. Plain text in, plain text out; `textToHtml` escapes it for the draft. */
export function renderTemplate(body: string, email: IncomingEmail): string {
  const name = email.from.name?.trim() || email.from.address;
  const vars: Record<string, string> = {
    "sender.name": name,
    "sender.firstName": name.split(/[\s@]/)[0] ?? name,
    "sender.email": email.from.address,
    subject: email.subject,
  };
  return body.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (whole, key: string) => {
    const value = vars[key];
    return value ?? whole;
  });
}
