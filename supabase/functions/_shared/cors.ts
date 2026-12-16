// Dynamic and secure CORS headers for Group CRM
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

export function getCorsHeaders(req?: Request) {
  const origin = req?.headers.get("origin") ?? "";
  const isAllowed =
    ALLOWED_ORIGINS.includes(origin) ||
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
      "authorization, x-client-info, apikey, content-type, x-hub-signature-256",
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
