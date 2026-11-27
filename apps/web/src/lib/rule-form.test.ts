import { expect, test } from "bun:test";
import { parseRuleForm } from "./rule-form";

function form(fields: Record<string, string>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
}

test("parses an AI rule, splitting lists on commas and newlines", () => {
  const r = parseRuleForm(
    form({
      name: "Clients",
      enabled: "on",
      fromAny: "@client.example.com, jane@example.com\nbob@example.com",
      sentDirectlyToMe: "yes",
      actionType: "ai",
      aiPrompt: "Reply warmly",
      replyAll: "on",
    }),
  );
  expect(r).toEqual({
    ok: true,
    rule: {
      name: "Clients",
      enabled: true,
      matcher: { fromAny: ["@client.example.com", "jane@example.com", "bob@example.com"], sentDirectlyToMe: true },
      action: { type: "ai", prompt: "Reply warmly", replyAll: true },
    },
  });
});

test("skip rule drops reply fields; unchecked boxes are false", () => {
  const r = parseRuleForm(form({ name: "Ignore", actionType: "skip", aiPrompt: "leftover" }));
  expect(r).toEqual({ ok: true, rule: { name: "Ignore", enabled: false, matcher: {}, action: { type: "skip" } } });
});

test("rejects missing name, bad regex, empty prompt, unknown model", () => {
  const r = parseRuleForm(form({ actionType: "ai", subjectRegex: "([", model: "gpt-4" }));
  expect(r.ok).toBe(false);
  if (!r.ok) {
    const all = r.errors.join("\n");
    expect(all).toContain("name");
    expect(all).toContain("Invalid regular expression");
    expect(all).toContain("action.prompt");
    expect(all).toContain("action.model");
  }
});
