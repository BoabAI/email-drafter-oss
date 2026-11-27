export function authDisabled(): boolean {
  return process.env.AUTH_DISABLED === "true";
}

/**
 * Called once at server start and again on every dev-identity lookup. Keyed on
 * APP_STAGE rather than NODE_ENV because Amplify builds always run with
 * NODE_ENV=production, including dev branches.
 */
export function assertAuthConfig(): void {
  if (authDisabled() && process.env.APP_STAGE === "prod") {
    throw new Error("AUTH_DISABLED=true is not allowed when APP_STAGE=prod");
  }
}
