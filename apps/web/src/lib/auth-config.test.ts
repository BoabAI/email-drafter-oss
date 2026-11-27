import { afterEach, expect, test } from "bun:test";
import { assertAuthConfig } from "./auth-config";

afterEach(() => {
  delete process.env.AUTH_DISABLED;
  delete process.env.APP_STAGE;
});

test("auth can be disabled outside prod", () => {
  process.env.AUTH_DISABLED = "true";
  process.env.APP_STAGE = "dev";
  expect(() => assertAuthConfig()).not.toThrow();
});

test("refuses AUTH_DISABLED in prod", () => {
  process.env.AUTH_DISABLED = "true";
  process.env.APP_STAGE = "prod";
  expect(() => assertAuthConfig()).toThrow(/not allowed/);
});

test("prod with auth enabled is fine", () => {
  process.env.APP_STAGE = "prod";
  expect(() => assertAuthConfig()).not.toThrow();
});
