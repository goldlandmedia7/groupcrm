// Unambiguous alphabet (no 0/O, 1/I/L) for codes people read aloud or type.
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

function randomChars(length: number, alphabet: string): string {
  // Rejection sampling keeps every character equally likely.
  const limit = 256 - (256 % alphabet.length);
  const out: string[] = [];
  while (out.length < length) {
    const bytes = crypto.getRandomValues(new Uint8Array(length * 2));
    for (const byte of bytes) {
      if (byte < limit && out.length < length) {
        out.push(alphabet[byte % alphabet.length]);
      }
    }
  }
  return out.join("");
}

/**
 * Public guest join code, e.g. "GL-K7MP-2QXD": about 40 bits of entropy, so
 * links cannot be enumerated the way the old 5-digit codes could.
 */
export function generateJoinCode(prefix: string): string {
  return `${prefix}-${randomChars(4, CODE_ALPHABET)}-${randomChars(4, CODE_ALPHABET)}`;
}

/** LiveKit room name, independent of the (shareable) join code. */
export function generateRoomName(prefix: string): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join(
    "",
  );
  return `${prefix}-ROOM-${hex}`;
}
