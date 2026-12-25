import { ApiError, GoogleGenAI, ThinkingLevel, type GenerateContentConfig, type Part } from "@google/genai";
import { z } from "zod";
import { config } from "../config.js";

/**
 * Gemini backend (works on the free tier). Free-tier keys have low
 * per-minute and per-day request limits, so every call goes through one queue
 * that spaces requests out and backs off on 429s.
 */
export const gemini = config.aiProvider === "gemini" ? new GoogleGenAI({ apiKey: config.gemini.apiKey, apiVersion: "v1beta", httpOptions: { timeout: 120_000 } }) : null;

let nextSlot = 0;
let pausedUntil = 0;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** True while the daily quota is spent; callers fall back to cached or heuristic results. */
export const geminiPaused = () => Date.now() < pausedUntil;

async function slot() {
  const gap = 60_000 / Math.max(1, config.gemini.rpm);
  const now = Date.now();
  const at = Math.max(now, nextSlot);
  nextSlot = at + gap;
  if (at > now) await sleep(at - now);
}

/** "Please retry in 23.4s" / "retryDelay": "23s" -> ms */
export function retryDelayMs(message: string): number | null {
  const m = message.match(/retry(?:Delay"?:\s*"?| in )(\d+(?:\.\d+)?)s/i);
  return m ? Math.ceil(Number(m[1]) * 1000) : null;
}

/** Zod -> the JSON Schema subset Gemini's structured output accepts. */
export function toGeminiSchema(schema: z.ZodType): Record<string, unknown> {
  const json = z.toJSONSchema(schema, { target: "draft-2020-12", io: "output", unrepresentable: "any" }) as Record<string, unknown>;
  delete json.$schema;
  return json;
}

type Call = {
  system: string;
  parts: Part[];
  /** Use Google Search grounding. */
  search?: boolean;
  /** Ask for JSON matching this schema. */
  schema?: Record<string, unknown>;
  thinking?: ThinkingLevel;
};

export type GeminiResult = { text: string; sources: { uri: string; title: string | null }[] };

/** One rate-limited request with retries. Returns null when Gemini can't answer right now. */
export async function geminiGenerate(call: Call): Promise<GeminiResult | null> {
  if (!gemini || geminiPaused()) return null;
  const cfg: GenerateContentConfig = {
    systemInstruction: call.system,
    ...(call.search ? { tools: [{ googleSearch: {} }] } : {}),
    ...(call.schema ? { responseMimeType: "application/json", responseJsonSchema: call.schema } : {}),
    ...(call.thinking ? { thinkingConfig: { thinkingLevel: call.thinking } } : {}),
  };

  for (let attempt = 0; attempt < 4; attempt++) {
    await slot();
    try {
      const res = await gemini.models.generateContent({ model: config.gemini.model, contents: [{ role: "user", parts: call.parts }], config: cfg });
      const cand = res.candidates?.[0];
      const sources = (cand?.groundingMetadata?.groundingChunks ?? [])
        .map((c) => c.web)
        .filter((w): w is { uri: string; title?: string } => !!w?.uri)
        .map((w) => ({ uri: w.uri, title: w.title ?? null }));
      return { text: res.text ?? "", sources };
    } catch (err) {
      if (!(err instanceof ApiError)) throw err;
      if (err.status === 429) {
        if (/per\s*day|PerDay|daily/i.test(err.message)) {
          pausedUntil = Date.now() + 60 * 60_000;
          console.warn("[gemini] daily free-tier quota reached; pausing AI calls for an hour");
          return null;
        }
        await sleep(retryDelayMs(err.message) ?? 15_000 * (attempt + 1));
        continue;
      }
      if (err.status >= 500) {
        await sleep(5_000 * (attempt + 1));
        continue;
      }
      // Thinking level not supported by this model: retry without it.
      if (err.status === 400 && cfg.thinkingConfig && /thinking/i.test(err.message)) {
        delete cfg.thinkingConfig;
        continue;
      }
      throw err;
    }
  }
  // Say so: a silent empty result looks like "there are no deals".
  console.warn(`[gemini] gave up after retries${call.search ? "; if every search is refused, the key's plan may not include Google Search" : ""}`);
  return null;
}

/** Pull the first JSON value out of model text (handles ```json fences and chatter). */
export function extractJson(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = (fenced ? fenced[1] : text).trim();
  try {
    return JSON.parse(body);
  } catch {
    const start = body.search(/[[{]/);
    const end = Math.max(body.lastIndexOf("}"), body.lastIndexOf("]"));
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(body.slice(start, end + 1));
      } catch {
        /* fall through */
      }
    }
    return null;
  }
}

/** Structured output, validated with zod. */
export async function geminiJson<T extends z.ZodType>(schema: T, call: Omit<Call, "schema">): Promise<z.infer<T> | null> {
  const res = await geminiGenerate({ ...call, schema: toGeminiSchema(schema) });
  if (!res) return null;
  const parsed = schema.safeParse(extractJson(res.text));
  return parsed.success ? parsed.data : null;
}

/** Download an image and inline it (Gemini doesn't fetch arbitrary URLs itself). */
export async function imagePart(url: string, maxBytes = 4_000_000): Promise<Part | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    const type = res.headers.get("content-type")?.split(";")[0] ?? "";
    if (!res.ok || !/^image\/(jpeg|png|webp|heic|heif)$/.test(type)) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > maxBytes) return null;
    return { inlineData: { mimeType: type, data: buf.toString("base64") } };
  } catch {
    return null;
  }
}

export function logGeminiError(where: string, err: unknown) {
  if (err instanceof ApiError) console.error(`[${where}] Gemini error ${err.status}: ${err.message.slice(0, 300)}`);
  else console.error(`[${where}]`, err);
}

export { ThinkingLevel };
