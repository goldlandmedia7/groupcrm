import { describe, expect, it } from "vitest";
import { createHash, createHmac } from "node:crypto";
import { verifyLiveKitWebhook } from "./livekitWebhook";

const API_KEY = "devkey";
const API_SECRET = "super-secret-livekit-key-32-chars!!";
const NOW = 1_800_000_000;

const b64url = (value: string | Buffer) =>
  Buffer.from(value)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

/** Signs a body the way LiveKit does. */
function sign(
  body: string,
  {
    secret = API_SECRET,
    iss = API_KEY,
    shaOf = body,
  }: { secret?: string; iss?: string; shaOf?: string } = {},
) {
  const header = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = b64url(
    JSON.stringify({
      iss,
      nbf: NOW - 10,
      exp: NOW + 300,
      sha256: createHash("sha256").update(shaOf).digest("base64"),
    }),
  );
  const signature = b64url(
    createHmac("sha256", secret).update(`${header}.${payload}`).digest(),
  );
  return `${header}.${payload}.${signature}`;
}

const body = JSON.stringify({
  event: "room_finished",
  id: "EV_1",
  room: { name: "GL-ROOM-1" },
});

const verify = (authorization: string | null, rawBody = body) =>
  verifyLiveKitWebhook({
    rawBody,
    authorization,
    apiKey: API_KEY,
    apiSecret: API_SECRET,
    nowSeconds: NOW,
  });

describe("verifyLiveKitWebhook", () => {
  it("accepts a genuine LiveKit delivery and returns the event", async () => {
    const event = await verify(sign(body));

    expect(event?.event).toBe("room_finished");
    expect(event?.room?.name).toBe("GL-ROOM-1");
  });

  it("rejects a delivery signed with another secret", async () => {
    expect(await verify(sign(body, { secret: "attacker-secret" }))).toBeNull();
  });

  it("rejects a delivery whose body was changed after signing", async () => {
    const tampered = body.replace("GL-ROOM-1", "GL-ROOM-2");

    expect(await verify(sign(body), tampered)).toBeNull();
  });

  it("rejects a token issued for another API key", async () => {
    expect(await verify(sign(body, { iss: "other-key" }))).toBeNull();
  });

  it("rejects a missing or malformed Authorization header", async () => {
    expect(await verify(null)).toBeNull();
    expect(await verify("not-a-jwt")).toBeNull();
  });
});
