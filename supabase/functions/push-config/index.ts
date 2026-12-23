// AUTHENTICATED endpoint (gateway verify_jwt = true). Returns the public
// application server key browsers need to subscribe to push. Only the public
// half of the VAPID key pair ever leaves this function.
import * as webpush from "jsr:@negrel/webpush@0.5.0";
import { OptionsMiddleware } from "../_shared/cors.ts";
import { UserMiddleware } from "../_shared/authentication.ts";
import { jsonResponse } from "../_shared/meetingDb.ts";

let publicKey: Promise<string> | null = null;
const loadPublicKey = () =>
  (publicKey ??= webpush
    .importVapidKeys(JSON.parse(Deno.env.get("VAPID_KEYS_JSON") ?? "null"), {
      extractable: false,
    })
    .then((keys) => webpush.exportApplicationServerKey(keys)));

Deno.serve((req: Request) =>
  OptionsMiddleware(req, (req) =>
    UserMiddleware(req, async (req) => {
      if (req.method !== "GET" && req.method !== "POST") {
        return jsonResponse(req, 405, { message: "Method Not Allowed" });
      }
      if (!Deno.env.get("VAPID_KEYS_JSON")) {
        return jsonResponse(req, 503, {
          message: "Notifications are not set up on the server yet.",
        });
      }
      try {
        return jsonResponse(req, 200, { publicKey: await loadPublicKey() });
      } catch {
        publicKey = null;
        console.error("push-config could not read the VAPID keys");
        return jsonResponse(req, 500, {
          message: "Notifications are not set up correctly on the server.",
        });
      }
    }),
  ),
);
