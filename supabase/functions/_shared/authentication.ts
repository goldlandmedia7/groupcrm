// Based on https://github.com/supabase/supabase/blob/master/examples/edge-functions/supabase/functions/_shared/jwt/default.ts
import * as jose from "jsr:@panva/jose@6";
import { createClient, type User } from "jsr:@supabase/supabase-js@2";
import { createErrorResponse } from "./utils.ts";

const SUPABASE_URL =
  Deno.env.get("SUPABASE_URL") ?? Deno.env.get("VITE_SUPABASE_URL") ?? "";
const SUPABASE_JWT_ISSUER =
  Deno.env.get("SB_JWT_ISSUER") ??
  (SUPABASE_URL ? `${SUPABASE_URL}/auth/v1` : "");

let jwksCache: any = null;
function getJwtKeys() {
  if (!jwksCache && SUPABASE_URL) {
    try {
      jwksCache = jose.createRemoteJWKSet(
        new URL(`${SUPABASE_URL}/auth/v1/.well-known/jwks.json`),
      );
    } catch {
      // Ignore URL initialization errors in mock/local test
    }
  }
  return jwksCache;
}

function getAuthToken(req: Request) {
  const authHeader =
    req.headers.get("authorization") || req.headers.get("Authorization");
  if (!authHeader) {
    throw new Error("Missing authorization header");
  }
  const [bearer, token] = authHeader.split(" ");
  if (bearer !== "Bearer" || !token) {
    throw new Error(`Auth header is not 'Bearer {token}'`);
  }

  return token;
}

function verifySupabaseJWT(jwt: string) {
  const keys = getJwtKeys();
  if (!keys) {
    throw new Error("JWKS endpoint uninitialized");
  }
  return jose.jwtVerify(jwt, keys, {
    issuer: SUPABASE_JWT_ISSUER,
  });
}

/**
 * Validates the Authorization header to ensure that a user is authenticated.
 */
export const AuthMiddleware = async (
  req: Request,
  next: (req: Request) => Promise<Response>,
) => {
  if (req.method === "OPTIONS") return await next(req);

  try {
    const token = getAuthToken(req);
    const isValidJWT = await verifySupabaseJWT(token);

    if (isValidJWT) return await next(req);

    return createErrorResponse(401, "Invalid authentication");
  } catch (e) {
    return createErrorResponse(401, e?.toString() || "Unauthorized");
  }
};

/**
 * Get the authenticated user using the authorization header.
 * User will be undefined for OPTIONS requests.
 */
export const UserMiddleware = async (
  req: Request,
  next: (req: Request, user: User) => Promise<Response>,
) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204 });

  try {
    const authHeader =
      req.headers.get("Authorization") || req.headers.get("authorization");
    if (!authHeader) {
      return createErrorResponse(401, "Missing Authorization header");
    }

    const publishableKey =
      Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ??
      Deno.env.get("SUPABASE_ANON_KEY") ??
      Deno.env.get("SB_PUBLISHABLE_KEY") ??
      Deno.env.get("VITE_SB_PUBLISHABLE_KEY") ??
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ??
      "";
    if (!publishableKey) {
      return createErrorResponse(
        500,
        "Supabase Edge Function is missing its anon or publishable API key.",
      );
    }
    const localClient = createClient(SUPABASE_URL, publishableKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data, error: authError } = await localClient.auth.getUser();
    if (!data?.user || authError) {
      return createErrorResponse(
        401,
        "Unauthorized: Invalid or expired session",
      );
    }

    return await next(req, data.user);
  } catch (err: any) {
    return createErrorResponse(
      401,
      err?.message || err?.toString() || "Unauthorized",
    );
  }
};
