import { createClient, type User } from "jsr:@supabase/supabase-js@2";
import { createErrorResponse } from "./utils.ts";
import { readBearerToken, resolveAuthClientKey } from "./authToken.ts";

const SUPABASE_URL =
  Deno.env.get("SUPABASE_URL") ?? Deno.env.get("VITE_SUPABASE_URL") ?? "";

// The user verified for a request, so UserMiddleware does not ask the Auth
// API a second time.
const verifiedUsers = new WeakMap<Request, User>();

type VerifyResult =
  { ok: true; user: User } | { ok: false; status: number; message: string };

/**
 * Verifies the caller's session with the Auth API (`auth.getUser`). This
 * accepts every signing key the project uses (legacy HS256 secret and new
 * asymmetric keys) and rejects revoked or expired sessions. A local JWKS
 * check alone rejected every session on projects still signing with the
 * legacy secret, which made user-access, users, merge_contacts and
 * update_password return 401 for signed-in users.
 */
async function verifyRequest(req: Request): Promise<VerifyResult> {
  const cached = verifiedUsers.get(req);
  if (cached) return { ok: true, user: cached };

  const bearer = readBearerToken(
    req.headers.get("Authorization") ?? req.headers.get("authorization"),
  );
  if (!bearer.ok) return { ok: false, status: 401, message: bearer.message };

  const key = resolveAuthClientKey((name) => Deno.env.get(name));
  if (!SUPABASE_URL || !key) {
    console.error(
      "Edge Function auth is misconfigured: SUPABASE_URL or a publishable/anon key is missing.",
    );
    return {
      ok: false,
      status: 500,
      message: "Authentication is not configured for this function.",
    };
  }

  try {
    const client = createClient(SUPABASE_URL, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data, error } = await client.auth.getUser(bearer.token);
    if (error || !data?.user) {
      return {
        ok: false,
        status: 401,
        message:
          "Your session is invalid or has expired. Please sign in again.",
      };
    }
    verifiedUsers.set(req, data.user);
    return { ok: true, user: data.user };
  } catch (error) {
    console.error("Session verification failed", error);
    return {
      ok: false,
      status: 401,
      message: "Your session could not be verified. Please sign in again.",
    };
  }
}

/** Rejects requests without a valid, current session. */
export const AuthMiddleware = async (
  req: Request,
  next: (req: Request) => Promise<Response>,
) => {
  if (req.method === "OPTIONS") return await next(req);
  const result = await verifyRequest(req);
  if (!result.ok) return createErrorResponse(result.status, result.message);
  return await next(req);
};

/**
 * Passes the authenticated user to `next`. User is undefined for OPTIONS
 * requests, which get an empty 204.
 */
export const UserMiddleware = async (
  req: Request,
  next: (req: Request, user: User) => Promise<Response>,
) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204 });
  const result = await verifyRequest(req);
  if (!result.ok) return createErrorResponse(result.status, result.message);
  return await next(req, result.user);
};
