// Crockford base32: no I, L, O, U, so a code read aloud or off a photo survives.
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const PREFIX = "SCL";
const BODY_LENGTH = 8;

/** A fresh code in normalised form: "SCL" + 8 alphabet chars. */
export function generateConnectCode(): string {
  const bytes = new Uint8Array(BODY_LENGTH);
  crypto.getRandomValues(bytes);
  let body = "";
  for (const b of bytes) body += ALPHABET[b % ALPHABET.length];
  return PREFIX + body;
}

/**
 * User input -> normalised form, or "" when it cannot be a code. Accepts any
 * mix of case, hyphens and spaces, and the common misreads (I/L->1, O->0).
 */
export function normalizeConnectCode(input: string): string {
  const compact = input.toUpperCase().replace(/[\s-]/g, "");
  // Prefix first: it contains an L, so the misread fix-ups below must only
  // touch the body.
  if (!compact.startsWith(PREFIX)) return "";
  const body = compact.slice(PREFIX.length).replace(/[IL]/g, "1").replace(/O/g, "0");
  if (body.length !== BODY_LENGTH) return "";
  for (const ch of body) if (!ALPHABET.includes(ch)) return "";
  return PREFIX + body;
}

/** Normalised -> "SCL-XXXX-XXXX" for display. */
export function formatConnectCode(stored: string): string {
  const body = stored.slice(PREFIX.length);
  return `${PREFIX}-${body.slice(0, 4)}-${body.slice(4)}`;
}
