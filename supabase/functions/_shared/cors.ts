// Dynamic and secure CORS headers for Group CRM

/** Carries a browser's "trusted device" token for two-step login. */
export const DEVICE_TRUST_HEADER = "x-crm-device-trust";
const ALLOWED_ORIGINS = [
  "http://localhost:5173",
  "http://localhost:5174",
  "http://127.0.0.1:5173",
  "http://127.0.0.1:5174",
  "https://groupcrm.goldlandcontracting.ae",
  "https://qa-groupcrm.goldlandcontracting.ae",
  "https://groupcrm.ae",
  "https://app.groupcrm.ae",
  "https://casavera.ae",
  "https://goldland.ae",
  "https://abbadi.ae",
];

/**
 * The address pages have inside our Android and iPhone apps. Kept out of
 * ALLOWED_ORIGINS, which also decides where emailed setup links open: these
 * addresses exist only on the phone. Access is still decided by the user's token.
 */
const APP_ORIGINS = ["https://localhost", "capacitor://localhost"];

export function getCorsHeaders(req?: Request) {
  const origin = req?.headers.get("origin") ?? "";
  const isAllowed =
    ALLOWED_ORIGINS.includes(origin) ||
    APP_ORIGINS.includes(origin) ||
    origin.endsWith(".groupcrm.ae") ||
    origin.endsWith(".goldlandcontracting.ae") ||
    origin.endsWith(".vercel.app");
  return {
    "Access-Control-Allow-Origin": isAllowed
      ? origin
      : origin
        ? ALLOWED_ORIGINS[0]
        : "*",
    "Access-Control-Allow-Headers":
      "authorization, x-client-info, apikey, content-type, x-hub-signature-256, x-crm-device-trust",
    "Access-Control-Allow-Methods": "POST, GET, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Credentials": "true",
  };
}

export const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-hub-signature-256",
  "Access-Control-Allow-Methods": "POST, GET, PATCH, DELETE, OPTIONS",
};

/**
 * Handle OPTIONS requests for CORS preflight.
 */
export function OptionsMiddleware(
  req: Request,
  next: (req: Request) => Promise<Response>,
) {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: getCorsHeaders(req) });
  }

  return next(req);
}

/**
 * Where account-setup and password-reset links should open: the CRM site the
 * admin is using, when it is one of ours. Without it Supabase falls back to
 * the project's Site URL. Preview hosts (*.vercel.app) are not accepted here,
 * since anyone can create one.
 */
export function authRedirectUrl(req: Request): string | undefined {
  const origin = req.headers.get("origin") ?? "";
  let host = "";
  try {
    const url = new URL(origin);
    if (url.origin !== origin) return undefined;
    host = url.hostname;
  } catch {
    return undefined;
  }
  const isOurs =
    ALLOWED_ORIGINS.includes(origin) ||
    (origin.startsWith("https://") &&
      (host.endsWith(".goldlandcontracting.ae") ||
        host.endsWith(".groupcrm.ae")));
  // The site address only: the email template adds "/auth-callback.html",
  // and a link that lands on the home page is forwarded there too.
  return isOurs ? origin : undefined;
}
