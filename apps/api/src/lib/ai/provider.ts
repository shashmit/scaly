import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { createHash } from "crypto";
import { ApiError } from "../../middleware/errorHandler";

/**
 * The agent runs on OpenAI GPT-5.6 Luna. OPENROUTER_MODEL can override it
 * (any tool-calling OpenRouter slug), but the fallback is the same model so a
 * missing env var never silently switches providers.
 */
export const AGENT_MODEL_ID =
  process.env.OPENROUTER_MODEL ?? "openai/gpt-5.6-luna";

/**
 * OpenRouter uses session_id for provider stickiness, while OpenAI uses
 * prompt_cache_key to improve cache affinity. Hashing keeps both values stable
 * and within OpenAI's 64-character limit without sending our conversation id.
 */
export function cacheOptionsForConversation(conversationId: string) {
  const cacheKey = createHash("sha256").update(conversationId).digest("hex");

  return {
    openrouter: {
      session_id: cacheKey,
      prompt_cache_key: cacheKey,
    },
  };
}

type OpenRouterProvider = ReturnType<typeof createOpenRouter>;

let cached: OpenRouterProvider | null = null;

/**
 * Initialised on first use, not at import time, so the rest of the API keeps
 * working when no AI key is configured — only the AI routes fail, with a 503.
 */
function provider(): OpenRouterProvider {
  if (cached) return cached;

  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    throw new ApiError(
      503,
      "AI is not configured on this server (OPENROUTER_API_KEY is missing)"
    );
  }

  cached = createOpenRouter({
    apiKey,
    // Identifies the app in OpenRouter's dashboard and rankings.
    appName: "Scaly",
    appUrl: process.env.FRONTEND_URL ?? "http://localhost:5173",
  });

  return cached;
}

export function agentModel() {
  return provider()(AGENT_MODEL_ID);
}
