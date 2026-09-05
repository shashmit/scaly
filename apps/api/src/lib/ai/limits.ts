import type { ConvexHttpClient } from "convex/browser";
import { api } from "../../../../../convex/_generated/api";
import { ApiError } from "../../middleware/errorHandler";

/** Quota consumption is transactional and shared across all API instances. */
export async function assertWithinRateLimit(convex: ConvexHttpClient) {
  const result = await convex.mutation(api.ai.consumeQuota, {});
  if (!result.allowed) {
    throw new ApiError(
      429,
      `Too many AI requests. Try again in ${result.retryAfterSeconds}s.`,
      { retryAfterSeconds: result.retryAfterSeconds },
    );
  }
}
