import { ConvexHttpClient } from "convex/browser";

if (!process.env.CONVEX_URL) {
  throw new Error("CONVEX_URL environment variable is required");
}

const CONVEX_URL = process.env.CONVEX_URL;

/**
 * Builds a Convex client bound to one caller's identity.
 *
 * This MUST be per-request. `setAuth` mutates the client, so a shared
 * module-level singleton would leak one user's identity into another user's
 * concurrent request — the exact bug this refactor exists to eliminate.
 */
export function convexForToken(token: string): ConvexHttpClient {
  const client = new ConvexHttpClient(CONVEX_URL);
  client.setAuth(token);
  return client;
}

/**
 * Unauthenticated client. Convex functions now derive the user from the token,
 * so this can only reach functions that require no identity. Kept for
 * completeness; prefer `req.convex`.
 */
export const anonymousConvexClient = new ConvexHttpClient(CONVEX_URL);
