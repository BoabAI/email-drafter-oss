import { describe, expect, test } from "bun:test";
import { decide, globalSkipReason, matches, renderTemplate } from "./engine";
import type { IncomingEmail, Rule } from "./types";

const MAILBOX = "you@example.com";

function email(overrides: Partial<IncomingEmail> = {}): IncomingEmail {
  return {
    id: "m1",
    internetMessageId: "<m1@example.com>",
    conversationId: "c1",
    from: { name: "Jane Citizen", address: "jane@client.example.com" },
    to: [{ address: MAILBOX }],
    cc: [],
    subject: "Quote request for AI workshop",
    bodyText: "Hi there, could you send through pricing?",
    hasAttachments: false,
    importance: "normal",
    headers: {},
    ...overrides,
  };
}

function rule(overrides: Partial<Rule>): Rule {
  return {
    id: "r1",
    name: "rule",
    enabled: true,
    matcher: {},
    action: { type: "ai", prompt: "Reply politely", replyAll: false },
    ...overrides,
  };
}

describe("globalSkipReason", () => {
  test("normal email is not skipped", () => {
    expect(globalSkipReason(email(), MAILBOX)).toBeNull();
  });
  test("own mail, case-insensitive", () => {
    expect(globalSkipReason(email({ from: { address: "You@EXAMPLE.com" } }), MAILBOX)).toBe("sent by mailbox owner");
  });
  test("no-reply senders", () => {
    for (const a of ["noreply@example.com", "no-reply@example.com", "DoNotReply@example.com", "mailer-daemon@example.com"]) {
      expect(globalSkipReason(email({ from: { address: a } }), MAILBOX)).toBe("no-reply sender");
    }
  });
  test("auto-submitted, but not Auto-Submitted: no", () => {
    expect(globalSkipReason(email({ headers: { "auto-submitted": "auto-replied" } }), MAILBOX)).toBe("auto-submitted");
    expect(globalSkipReason(email({ headers: { "auto-submitted": "no" } }), MAILBOX)).toBeNull();
  });
  test("newsletters", () => {
    expect(globalSkipReason(email({ headers: { "list-unsubscribe": "<mailto:u@example.com>" } }), MAILBOX)).toBe("mailing list");
  });
});

describe("matches", () => {
  test("empty matcher is a catch-all", () => {
    expect(matches({}, email(), MAILBOX)).toBe(true);
  });
  test("fromAny: exact address and @domain suffix", () => {
    expect(matches({ fromAny: ["JANE@client.example.com"] }, email(), MAILBOX)).toBe(true);
    expect(matches({ fromAny: ["@client.example.com"] }, email(), MAILBOX)).toBe(true);
    expect(matches({ fromAny: ["@other.com"] }, email(), MAILBOX)).toBe(false);
    expect(matches({ fromAny: ["client.example.com"] }, email(), MAILBOX)).toBe(false);
  });
  test("fields are AND-ed", () => {
    expect(matches({ fromAny: ["@client.example.com"], subjectContains: ["quote"] }, email(), MAILBOX)).toBe(true);
    expect(matches({ fromAny: ["@client.example.com"], subjectContains: ["invoice"] }, email(), MAILBOX)).toBe(false);
  });
  test("sentDirectlyToMe distinguishes To from Cc", () => {
    const ccOnly = email({ to: [{ address: "other@example.com" }], cc: [{ address: MAILBOX }] });
    expect(matches({ sentDirectlyToMe: true }, ccOnly, MAILBOX)).toBe(false);
    expect(matches({ sentDirectlyToMe: false }, ccOnly, MAILBOX)).toBe(true);
  });
  test("subjectRegex; invalid regex never matches", () => {
    expect(matches({ subjectRegex: "^quote\\s" }, email(), MAILBOX)).toBe(true);
    expect(matches({ subjectRegex: "([" }, email(), MAILBOX)).toBe(false);
  });
  test("bodyContains, hasAttachments, importance", () => {
    expect(matches({ bodyContains: ["PRICING"] }, email(), MAILBOX)).toBe(true);
    expect(matches({ hasAttachments: true }, email(), MAILBOX)).toBe(false);
    expect(matches({ importance: "high" }, email({ importance: "high" }), MAILBOX)).toBe(true);
  });
});

describe("decide", () => {
  test("first match wins", () => {
    const rules = [
      rule({ id: "a", matcher: { subjectContains: ["invoice"] } }),
      rule({ id: "b", matcher: { subjectContains: ["quote"] } }),
      rule({ id: "c" }),
    ];
    const d = decide(rules, email(), MAILBOX);
    expect(d.outcome === "matched" && d.rule.id).toBe("b");
  });
  test("disabled rules are ignored", () => {
    const rules = [rule({ id: "a", enabled: false }), rule({ id: "b" })];
    const d = decide(rules, email(), MAILBOX);
    expect(d.outcome === "matched" && d.rule.id).toBe("b");
  });
  test("skip action stops evaluation", () => {
    const rules = [rule({ id: "a", name: "Ignore client", action: { type: "skip" } }), rule({ id: "b" })];
    expect(decide(rules, email(), MAILBOX)).toEqual({ outcome: "skipped", reason: "rule: Ignore client", ruleId: "a" });
  });
  test("no match → skipped; global skips beat rules", () => {
    expect(decide([], email(), MAILBOX)).toEqual({ outcome: "skipped", reason: "no rule matched" });
    const d = decide([rule({})], email({ from: { address: "noreply@example.com" } }), MAILBOX);
    expect(d).toEqual({ outcome: "skipped", reason: "no-reply sender" });
  });
});

describe("renderTemplate", () => {
  test("fills variables and leaves unknown ones", () => {
    expect(renderTemplate("Hi {{sender.firstName}}, re {{ subject }} {{nope}}", email())).toBe(
      "Hi Jane, re Quote request for AI workshop {{nope}}",
    );
  });
  test("falls back to the address when the sender has no display name", () => {
    expect(renderTemplate("{{sender.firstName}}", email({ from: { address: "bob@example.com" } }))).toBe("bob");
  });
});
