import { describe, expect, it } from "vitest";
import { createHmac } from "node:crypto";
import { mintLiveKitAdminJwt, mintLiveKitJwt } from "./livekitToken";

function decodeJwtPart(part: string) {
  const padded = part.replace(/-/g, "+").replace(/_/g, "/");
  const json = Buffer.from(padded, "base64").toString("utf8");
  return JSON.parse(json);
}

describe("mintLiveKitJwt", () => {
  it("creates a valid HS256 LiveKit access token with roomJoin and host grant", async () => {
    const now = 1700000000;
    const { token, expiresAt } = await mintLiveKitJwt({
      apiKey: "devkey",
      apiSecret: "super-secret-livekit-key-32-chars!!",
      room: "GL-ROOM-12345",
      identity: "user-42",
      name: "Navas (MD)",
      metadata: JSON.stringify({ role: "host" }),
      isHost: true,
      ttlSeconds: 1800,
      nowSeconds: now,
    });

    const parts = token.split(".");
    expect(parts).toHaveLength(3);

    const header = decodeJwtPart(parts[0]);
    const payload = decodeJwtPart(parts[1]);

    expect(header).toEqual({ alg: "HS256", typ: "JWT" });
    expect(payload.iss).toBe("devkey");
    expect(payload.sub).toBe("user-42");
    expect(payload.name).toBe("Navas (MD)");
    expect(payload.nbf).toBe(now);
    expect(payload.exp).toBe(now + 1800);
    expect(payload.video).toEqual({
      roomJoin: true,
      room: "GL-ROOM-12345",
      canPublish: true,
      canSubscribe: true,
      canPublishData: true,
      roomAdmin: true,
    });
    expect(expiresAt).toBe(new Date((now + 1800) * 1000).toISOString());
  });

  it("restricts roomAdmin to false for non-host / guest participants", async () => {
    const { token } = await mintLiveKitJwt({
      apiKey: "devkey",
      apiSecret: "super-secret-livekit-key-32-chars!!",
      room: "AT-ROOM-999",
      identity: "guest:abc",
      name: "Client Consultant",
      isHost: false,
    });

    const payload = decodeJwtPart(token.split(".")[1]);
    expect(payload.sub).toBe("guest:abc");
    expect(payload.video.roomAdmin).toBe(false);
    expect(payload.video.roomJoin).toBe(true);
    expect(payload.video.room).toBe("AT-ROOM-999");
  });
});

describe("mintLiveKitAdminJwt", () => {
  it("signs a short-lived admin token that may remove participants and end the room", async () => {
    const now = 1700000000;
    const secret = "super-secret-livekit-key-32-chars!!";
    const token = await mintLiveKitAdminJwt({
      apiKey: "devkey",
      apiSecret: secret,
      room: "GL-ROOM-abc",
      nowSeconds: now,
    });

    const [header, payload, signature] = token.split(".");
    expect(decodeJwtPart(header)).toEqual({ alg: "HS256", typ: "JWT" });
    expect(decodeJwtPart(payload)).toEqual({
      iss: "devkey",
      nbf: now,
      exp: now + 60,
      // roomCreate is what LiveKit's DeleteRoom (End Room) requires.
      video: { roomAdmin: true, roomCreate: true, room: "GL-ROOM-abc" },
    });
    const expected = createHmac("sha256", secret)
      .update(`${header}.${payload}`)
      .digest("base64url");
    expect(signature).toBe(expected);
  });
});
