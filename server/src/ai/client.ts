import Anthropic from "@anthropic-ai/sdk";
import { config } from "../config.js";

export const ai = config.aiProvider === "anthropic" ? new Anthropic({ maxRetries: 3, timeout: 5 * 60_000 }) : null;

/** Server-side fallback: if the primary model declines, the API re-runs on a suitable model. */
export const FALLBACK: { betas: Anthropic.AnthropicBeta[]; fallbacks: "default" } = {
  betas: ["server-side-fallback-2026-07-01"],
  fallbacks: "default",
};

export function logAiError(where: string, err: unknown) {
  if (err instanceof Anthropic.RateLimitError) console.warn(`[${where}] rate limited`);
  else if (err instanceof Anthropic.AuthenticationError) console.error(`[${where}] invalid AI credentials`);
  else if (err instanceof Anthropic.APIError) console.error(`[${where}] AI error ${err.status}: ${err.message}`);
  else console.error(`[${where}]`, err);
}
