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

  return {
    token: await signHs256(header, payload, apiSecret),
    expiresAt: new Date((nowSeconds + ttlSeconds) * 1000).toISOString(),
  };
}

export interface LiveKitAdminTokenOptions {
  apiKey: string;
  apiSecret: string;
  room: string;
  ttlSeconds?: number;
  nowSeconds?: number;
}

/**
 * Short-lived token for LiveKit's server API (RoomService: DeleteRoom,
 * RemoveParticipant). LiveKit accepts only "Authorization: Bearer <this>"
 * there. RemoveParticipant needs roomAdmin on the room and DeleteRoom needs
 * roomCreate: without it LiveKit refuses to end the room. It cannot join.
 */
export async function mintLiveKitAdminJwt({
  apiKey,
  apiSecret,
  room,
  ttlSeconds = 60,
  nowSeconds = Math.floor(Date.now() / 1000),
}: LiveKitAdminTokenOptions): Promise<string> {
  return signHs256(
    { alg: "HS256", typ: "JWT" },
    {
      iss: apiKey,
      nbf: nowSeconds,
      exp: nowSeconds + ttlSeconds,
      video: { roomAdmin: true, roomCreate: true, room },
    },
    apiSecret,
  );
}

/**
 * Short-lived token that can only list rooms (RoomService.ListRooms): used
 * to learn which meeting rooms still have people in them. It cannot join,
 * create, end or moderate any room.
 */
export async function mintLiveKitRoomListJwt({
  apiKey,
  apiSecret,
  ttlSeconds = 60,
  nowSeconds = Math.floor(Date.now() / 1000),
}: Omit<LiveKitAdminTokenOptions, "room">): Promise<string> {
  return signHs256(
    { alg: "HS256", typ: "JWT" },
    {
      iss: apiKey,
      nbf: nowSeconds,
      exp: nowSeconds + ttlSeconds,
      video: { roomList: true },
    },
    apiSecret,
  );
}

async function signHs256(
  header: Record<string, unknown>,
  payload: Record<string, unknown>,
  apiSecret: string,
): Promise<string> {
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
  return `${signingInput}.${encodedSignature}`;
}
