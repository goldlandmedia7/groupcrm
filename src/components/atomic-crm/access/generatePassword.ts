// No look-alike characters (0/O, 1/l/I), so a password read aloud or copied
// by hand still works.
const LETTERS = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ";
const DIGITS = "23456789";
const LENGTH = 14;

/** A random 14-character password with letters and at least two digits. */
export function generatePassword(): string {
  const all = LETTERS + DIGITS;
  const bytes = crypto.getRandomValues(new Uint32Array(LENGTH));
  const chars = Array.from(bytes, (n, i) =>
    i < 2 ? DIGITS[n % DIGITS.length] : all[n % all.length],
  );
  // Make sure a letter is present, then shuffle so digits are not always first.
  chars[2] = LETTERS[bytes[2] % LETTERS.length];
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}
