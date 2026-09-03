import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { ApiError } from "../../middleware/errorHandler";

/**
 * The agent runs on Gemini 3.5 Flash Lite. OPENROUTER_MODEL can override it
 * (any tool-calling OpenRouter slug), but the fallback is the same model so a
 * missing env var never silently switches providers.
 */
export const AGENT_MODEL_ID =
  process.env.OPENROUTER_MODEL ?? "google/gemini-3.5-flash-lite";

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
