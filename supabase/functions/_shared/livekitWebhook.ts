// Verifies LiveKit webhook calls. LiveKit signs each delivery with a JWT in
// the Authorization header: HS256 with our API secret, `iss` = our API key,
// and a `sha256` claim holding the base64 SHA-256 of the exact request body.
// Anything that does not match is rejected, so a forged call cannot end a
// meeting.

export interface LiveKitWebhookEvent {
  event: string;
  id?: string;
  room?: { name?: string; num_participants?: number };
}

const textEncoder = new TextEncoder();

function base64UrlToBytes(part: string): Uint8Array {
  const base64 = part.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

/** Constant-time comparison, so timing cannot reveal a valid signature. */
function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

/**
 * Returns the parsed event when the delivery is genuine, otherwise null.
 * `authorization` may carry a "Bearer " prefix or not (LiveKit sends none).
 */
export async function verifyLiveKitWebhook({
  rawBody,
  authorization,
  apiKey,
  apiSecret,
  nowSeconds = Math.floor(Date.now() / 1000),
}: {
  rawBody: string;
  authorization: string | null;
  apiKey: string;
  apiSecret: string;
  nowSeconds?: number;
}): Promise<LiveKitWebhookEvent | null> {
  const token = authorization?.replace(/^Bearer\s+/i, "").trim();
  const parts = token?.split(".");
  if (!parts || parts.length !== 3) return null;
  const [header, payload, signature] = parts;

  let claims: Record<string, unknown>;
  try {
    const head = JSON.parse(new TextDecoder().decode(base64UrlToBytes(header)));
    if (head.alg !== "HS256") return null;
    claims = JSON.parse(new TextDecoder().decode(base64UrlToBytes(payload)));
  } catch {
    return null;
  }

  const key = await crypto.subtle.importKey(
    "raw",
    textEncoder.encode(apiSecret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const expected = new Uint8Array(
    await crypto.subtle.sign(
      "HMAC",
      key,
      textEncoder.encode(`${header}.${payload}`),
    ),
  );
  if (!sameBytes(expected, base64UrlToBytes(signature))) return null;

  if (claims.iss !== apiKey) return null;
  const leeway = 60;
  if (typeof claims.exp === "number" && claims.exp + leeway < nowSeconds)
    return null;
  if (typeof claims.nbf === "number" && claims.nbf - leeway > nowSeconds)
    return null;

  const digest = new Uint8Array(
    await crypto.subtle.digest("SHA-256", textEncoder.encode(rawBody)),
  );
  if (
    typeof claims.sha256 !== "string" ||
    claims.sha256 !== bytesToBase64(digest)
  )
    return null;

  try {
    const event = JSON.parse(rawBody) as LiveKitWebhookEvent;
    return typeof event.event === "string" ? event : null;
  } catch {
    return null;
  }
}
