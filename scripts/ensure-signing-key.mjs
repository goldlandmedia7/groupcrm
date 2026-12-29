// Creates supabase/signing_keys.json for the local Supabase stack when it is
// missing. The key signs local sessions only, is different on every computer,
// and must never be committed or imported into a hosted project.
import { generateKeyPairSync, randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const file = fileURLToPath(
  new URL("../supabase/signing_keys.json", import.meta.url),
);
const { privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
const key = {
  ...privateKey.export({ format: "jwk" }),
  kid: randomUUID(),
  use: "sig",
  key_ops: ["sign", "verify"],
  alg: "ES256",
  ext: true,
};

try {
  // "wx" refuses to replace a key that already exists.
  writeFileSync(file, `${JSON.stringify([key], null, 2)}\n`, {
    flag: "wx",
    mode: 0o600,
  });
  console.warn("Created a local signing key: supabase/signing_keys.json");
} catch (error) {
  if (error.code !== "EEXIST") throw error;
}
