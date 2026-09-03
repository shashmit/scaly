import { ConvexHttpClient } from "convex/browser";

/**
 * Builds a Convex client bound to one caller's identity.
 *
 * This MUST be per-request. `setAuth` mutates the client, so a shared
 * module-level singleton would leak one user's identity into another user's
 * concurrent request — the exact bug this refactor exists to eliminate.
 */
export function convexForToken(token: string): ConvexHttpClient {
  const convexUrl = process.env.CONVEX_URL;
  if (!convexUrl) {
    throw new Error("CONVEX_URL environment variable is required");
  }

  const client = new ConvexHttpClient(convexUrl);
  client.setAuth(token);
  return client;
}
