/**
 * Svix webhook signature verification.
 *
 * The /clerk-webhook endpoint previously accepted any POST and forwarded it to
 * internal.users.upsertFromClerk / deleteFromClerk. Those functions are internal
 * and so unreachable from a client, but the webhook itself was an open door to
 * them — anyone who knew the deployment's site URL could POST
 * {"type":"user.deleted","data":{"id":"user_..."}} and delete a user's account
 * record, or mint arbitrary users. The original code carried a comment saying
 * "In a real implementation, you MUST verify the Svix signature here."
 *
 * Implemented with Web Crypto rather than the `svix` package to avoid adding a
 * dependency that would also need to work inside the Convex runtime.
 *
 * Scheme: HMAC-SHA256 over `${svix-id}.${svix-timestamp}.${body}`, keyed by the
 * base64-decoded portion of the `whsec_`-prefixed secret. `svix-signature` is a
 * space-separated list of `v1,<base64>` entries; any match is accepted.
 */

const TOLERANCE_SECONDS = 5 * 60;

const base64ToBytes = (b64: string): Uint8Array => {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
};

const bytesToBase64 = (bytes: ArrayBuffer): string => {
  const view = new Uint8Array(bytes);
  let binary = "";
  for (let i = 0; i < view.length; i++) binary += String.fromCharCode(view[i]);
  return btoa(binary);
};

/** Length-independent comparison, so timing does not reveal the expected value. */
const constantTimeEqual = (a: string, b: string): boolean => {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
};

export type SvixVerifyResult =
  | { ok: true }
  | { ok: false; reason: string };

export async function verifySvixSignature(opts: {
  body: string;
  secret: string;
  svixId: string | null;
  svixTimestamp: string | null;
  svixSignature: string | null;
}): Promise<SvixVerifyResult> {
  const { body, secret, svixId, svixTimestamp, svixSignature } = opts;

  if (!svixId || !svixTimestamp || !svixSignature) {
    return { ok: false, reason: "missing svix headers" };
  }

  const timestamp = Number(svixTimestamp);
  if (!Number.isFinite(timestamp)) {
    return { ok: false, reason: "malformed svix-timestamp" };
  }

  // Rejects replay of an old, validly-signed payload.
  const skew = Math.abs(Math.floor(Date.now() / 1000) - timestamp);
  if (skew > TOLERANCE_SECONDS) {
    return { ok: false, reason: `timestamp outside tolerance (${skew}s)` };
  }

  const secretPart = secret.startsWith("whsec_") ? secret.slice(6) : secret;

  let keyBytes: Uint8Array;
  try {
    keyBytes = base64ToBytes(secretPart);
  } catch {
    return { ok: false, reason: "webhook secret is not valid base64" };
  }

  const key = await crypto.subtle.importKey(
    "raw",
    keyBytes as unknown as ArrayBuffer,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );

  const signed = `${svixId}.${svixTimestamp}.${body}`;
  const mac = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(signed) as unknown as ArrayBuffer
  );
  const expected = bytesToBase64(mac);

  // Header may carry several versioned signatures during secret rotation.
  const provided = svixSignature
    .split(" ")
    .map((part) => part.trim())
    .filter((part) => part.startsWith("v1,"))
    .map((part) => part.slice(3));

  if (provided.length === 0) {
    return { ok: false, reason: "no v1 signature present" };
  }

  const matched = provided.some((candidate) =>
    constantTimeEqual(candidate, expected)
  );

  return matched ? { ok: true } : { ok: false, reason: "signature mismatch" };
}
