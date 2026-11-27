import "server-only";
import { assertAuthConfig, authDisabled } from "./auth-config";

export interface PortalUser {
  /** Cognito `sub` once federation is wired up (phase 4); fixed id in dev. */
  sub: string;
  email: string;
}

export async function getCurrentUser(): Promise<PortalUser> {
  if (authDisabled()) {
    assertAuthConfig();
    return { sub: "dev-user", email: (process.env.DEV_USER_EMAIL ?? "you@example.com").toLowerCase() };
  }
  // Phase 4: verify the Cognito session cookie here.
  throw new Error("Sign-in is not configured yet. Set AUTH_DISABLED=true for local development.");
}
