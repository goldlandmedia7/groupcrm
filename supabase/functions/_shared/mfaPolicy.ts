// Pure helpers for the admin two-step login rule. No Deno or network APIs
// here so they can be unit-tested in Node.

export const MFA_REQUIRED_MESSAGE =
  "Two-step verification is required for this action. Sign in again and enter the code from your authenticator app.";

/**
 * Reads the authenticator assurance level ("aal1" or "aal2") from a session
 * JWT. Only call this with a token the Auth API has already verified: the
 * payload is decoded here, not checked.
 */
export function readTokenAal(token: string): string | null {
  const payload = token.split(".")[1];
  if (!payload) return null;
  try {
    const base64 = payload.replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
    const claims = JSON.parse(atob(padded)) as { aal?: unknown };
    return typeof claims.aal === "string" ? claims.aal : null;
  } catch {
    return null;
  }
}

/** True when the session is strong enough for someone with this requirement. */
export function isMfaSatisfied(
  requiresMfa: boolean,
  aal: string | null,
): boolean {
  return !requiresMfa || aal === "aal2";
}
