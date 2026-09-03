import { ApiError } from "../../middleware/errorHandler";

/**
 * Minimal per-user rate limit for the AI endpoints, which call a paid API on
 * behalf of an authenticated user. Without this, one enthusiastic user (or a
 * stuck retry loop in the client) can run up an unbounded bill.
 *
 * CAVEAT: this counter is in-process, so it resets on restart and does not hold
 * across multiple API instances. It is a guardrail, not a quota system — move
 * the counter into Convex if the API is ever scaled horizontally.
 */
const WINDOW_MS = 60_000;
const MAX_REQUESTS_PER_WINDOW = Number(process.env.AI_RATE_LIMIT_PER_MINUTE ?? 10);

const recentRequests = new Map<string, number[]>();

export function assertWithinRateLimit(userId: string) {
  const now = Date.now();
  const recent = (recentRequests.get(userId) ?? []).filter(
    (at) => now - at < WINDOW_MS
  );

  if (recent.length >= MAX_REQUESTS_PER_WINDOW) {
    const retryInSeconds = Math.ceil(
      (WINDOW_MS - (now - recent[0])) / 1000
    );
    throw new ApiError(
      429,
      `Too many AI requests. Try again in ${retryInSeconds}s.`
    );
  }

  recent.push(now);
  recentRequests.set(userId, recent);

  // Opportunistic cleanup so the map cannot grow without bound.
  if (recentRequests.size > 5000) {
    for (const [key, times] of recentRequests) {
      if (times.every((at) => now - at >= WINDOW_MS)) recentRequests.delete(key);
    }
  }
}
