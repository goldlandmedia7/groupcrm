export interface LiveKitGrantOptions {
  apiKey: string;
  apiSecret: string;
  room: string;
  identity: string;
  name?: string;
  metadata?: string;
  isHost?: boolean;
  ttlSeconds?: number;
  nowSeconds?: number;
}

function toBase64Url(input: Uint8Array | string): string {
  const bytes =
    typeof input === "string" ? new TextEncoder().encode(input) : input;
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

/**
 * Mints a standard LiveKit HS256 Access Token JWT using Web Crypto API.
 * Compatible with both Deno Edge Functions and Node.js test environments.
 */
export async function mintLiveKitJwt({
  apiKey,
  apiSecret,
  room,
  identity,
  name,
  metadata,
  isHost = false,
  ttlSeconds = 1800,
  nowSeconds = Math.floor(Date.now() / 1000),
}: LiveKitGrantOptions): Promise<{ token: string; expiresAt: string }> {
  const header = { alg: "HS256", typ: "JWT" };
  const payload = {
    iss: apiKey,
    sub: identity,
    nbf: nowSeconds,
    exp: nowSeconds + ttlSeconds,
    name: name || identity,
    ...(metadata ? { metadata } : {}),
    video: {
      roomJoin: true,
      room,
      canPublish: true,
      canSubscribe: true,
      canPublishData: true,
      roomAdmin: isHost,
    },
  };

  const encodedHeader = toBase64Url(JSON.stringify(header));
  const encodedPayload = toBase64Url(JSON.stringify(payload));
  const signingInput = `${encodedHeader}.${encodedPayload}`;

  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(apiSecret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );

  const signature = await crypto.subtle.sign(
    "HMAC",
    cryptoKey,
    new TextEncoder().encode(signingInput),
  );

  const encodedSignature = toBase64Url(new Uint8Array(signature));
  return {
    token: `${signingInput}.${encodedSignature}`,
    expiresAt: new Date((nowSeconds + ttlSeconds) * 1000).toISOString(),
  };
}
