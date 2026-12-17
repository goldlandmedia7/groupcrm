// Pure helpers for Edge Function authentication. No Deno or network APIs here
// so they can be unit-tested in Node.

export type BearerTokenResult =
  { ok: true; token: string } | { ok: false; message: string };

/** Extracts the token from an `Authorization: Bearer <token>` header. */
export function readBearerToken(header: string | null): BearerTokenResult {
  if (!header) return { ok: false, message: "Missing authorization header" };
  const match = /^Bearer\s+([A-Za-z0-9._~+/=-]+)$/.exec(header.trim());
  if (!match) {
    return {
      ok: false,
      message: "Authorization header must be 'Bearer <token>'",
    };
  }
  // A session JWT has three dot-separated segments.
  if (match[1].split(".").length !== 3) {
    return { ok: false, message: "Invalid authentication token" };
  }
  return { ok: true, token: match[1] };
}

/**
 * The key used to call the Auth API on behalf of the caller. Only the public
 * publishable/anon key is acceptable: a service-role key here would make the
 * verification client privileged.
 */
export function resolveAuthClientKey(
  getEnv: (name: string) => string | undefined,
): string | null {
  for (const name of [
    "SB_PUBLISHABLE_KEY",
    "SUPABASE_PUBLISHABLE_KEY",
    "SUPABASE_ANON_KEY",
  ]) {
    const value = getEnv(name)?.trim();
    if (value) return value;
  }
  // Hosted projects expose new-style keys as a JSON map of name -> key.
  const keys = getEnv("SUPABASE_PUBLISHABLE_KEYS");
  if (keys) {
    try {
      const parsed = JSON.parse(keys) as Record<string, unknown>;
      const first = Object.values(parsed).find(
        (value): value is string => typeof value === "string" && value !== "",
      );
      if (first) return first;
    } catch {
      // Not JSON: ignore and report the key as missing.
    }
  }
  return null;
}
