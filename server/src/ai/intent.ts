import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { ai, FALLBACK, logAiError } from "./client.js";
import { gemini, geminiJson, logGeminiError, ThinkingLevel } from "./gemini.js";
import { config } from "../config.js";
import { CATEGORIES, IntentSchema, type Category, type Intent } from "../types.js";

const SYSTEM = `You are the assistant inside Pinch, a mobile app that automatically finds promotions, discounts and deals near the user.
Turn the user's request (often spoken, casual, possibly with typos) into a search intent.

Rules:
- categories: pick 1-3 from: ${CATEGORIES.join(", ")}. "food"/"dinner"/"pizza" -> restaurants; "coffee" -> cafes; "medicine" -> pharmacy; "petrol"/"gas" -> fuel.
- keywords: specific products, cuisines or brands mentioned (e.g. "pizza", "Nike", "milk"). Empty if none.
- radiusKm: honour explicit distances; "near me"/"around here" = 3; walking = 1; default to the user's preferred radius.
- maxPrice / minDiscountPercent: only if stated, else null. maxPrice is a plain number in the user's local currency.
- when: "now" if they want it immediately (hungry, tonight), "this_week" if planning, else "today" or "any".
- reply: one short, warm sentence (max 18 words) confirming what you're hunting for, in the language of the request. No emojis. Never ask questions.
- keywords are always in English, whatever language the request is in.`;

/** Someone is waiting, and the proxy gives up at 30s: past this, understand the words ourselves. */
const PATIENCE_MS = 10_000;

export async function parseIntent(text: string, defaultRadiusKm: number, currency?: string | null): Promise<Intent> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<Intent>((resolve) => (timer = setTimeout(() => resolve(heuristicIntent(text, defaultRadiusKm)), PATIENCE_MS)));
  return Promise.race([askModel(text, defaultRadiusKm, currency), late]).finally(() => clearTimeout(timer));
}

async function askModel(text: string, defaultRadiusKm: number, currency?: string | null): Promise<Intent> {
  const prompt = `Preferred radius: ${defaultRadiusKm} km.${currency ? `\nLocal currency: ${currency}.` : ""}\nRequest: ${text}`;
  if (gemini) {
    try {
      const intent = await geminiJson(IntentSchema, { system: SYSTEM, parts: [{ text: prompt }], thinking: ThinkingLevel.LOW });
      if (!intent) return heuristicIntent(text, defaultRadiusKm);
      if (intent.categories.length === 0) intent.categories = ["other"];
      return intent;
    } catch (err) {
      logGeminiError("intent", err);
      return heuristicIntent(text, defaultRadiusKm);
    }
  }
  if (!ai) return heuristicIntent(text, defaultRadiusKm);
  try {
    const res = await ai.beta.messages.parse({
      model: config.model,
      max_tokens: 2048,
      ...FALLBACK,
      output_config: { effort: "low", format: betaZodOutputFormat(IntentSchema) },
      system: SYSTEM,
      messages: [{ role: "user", content: prompt }],
    });
    if (res.stop_reason === "refusal" || !res.parsed_output) return heuristicIntent(text, defaultRadiusKm);
    const intent = res.parsed_output;
    if (intent.categories.length === 0) intent.categories = ["other"];
    return intent;
  } catch (err) {
    logAiError("intent", err);
    return heuristicIntent(text, defaultRadiusKm);
  }
}

const KEYWORDS: Record<Category, string[]> = {
  restaurants: ["restaurant", "food", "eat", "dinner", "lunch", "breakfast", "pizza", "burger", "sushi", "takeaway", "hungry", "meal", "biryani", "kottu"],
  groceries: ["grocery", "groceries", "supermarket", "vegetable", "fruit", "milk", "bread", "rice", "eggs", "market"],
  cafes: ["coffee", "cafe", "café", "latte", "tea", "bakery", "dessert", "cake"],
  fashion: ["clothes", "fashion", "shoes", "dress", "shirt", "jeans", "sneakers", "apparel"],
  electronics: ["phone", "laptop", "electronics", "tv", "headphones", "gadget", "computer"],
  beauty: ["beauty", "salon", "makeup", "cosmetics", "skincare", "spa", "haircut"],
  pharmacy: ["pharmacy", "medicine", "chemist", "drugstore", "vitamins"],
  fuel: ["fuel", "petrol", "gas", "diesel"],
  entertainment: ["movie", "cinema", "concert", "games", "fun", "tickets"],
  home: ["furniture", "home", "kitchen", "decor", "appliance"],
  travel: ["hotel", "flight", "travel", "trip", "stay"],
  other: [],
};

/** Offline fallback so the app still works without an AI key. */
export function heuristicIntent(text: string, defaultRadiusKm: number): Intent {
  const t = text.toLowerCase();
  const categories = (Object.keys(KEYWORDS) as Category[]).filter((c) => KEYWORDS[c].some((k) => t.includes(k)));
  const keywords = Object.values(KEYWORDS).flat().filter((k) => t.includes(k) && !["food", "eat", "hungry"].includes(k));
  const km = t.match(/(\d+(?:\.\d+)?)\s*(km|kilomet)/);
  const pct = t.match(/(\d{1,2})\s*%/);
  const price = t.match(/(?:under|below|less than|max)\s*(?:[a-z]{2,3}\.?\s?|[^\w\s]{1,2}\s?)?(\d+(?:[.,]\d+)?)/);
  const cats = categories.length ? categories.slice(0, 3) : (["restaurants", "groceries"] as Category[]);
  return {
    categories: cats,
    keywords: [...new Set(keywords)].slice(0, 5),
    radiusKm: km ? Number(km[1]) : /walk/.test(t) ? 1 : defaultRadiusKm,
    maxPrice: price ? Number(price[1].replace(",", ".")) : null,
    minDiscountPercent: pct ? Number(pct[1]) : null,
    when: /now|tonight|hungry|right away/.test(t) ? "now" : /week/.test(t) ? "this_week" : "today",
    reply: `On it — hunting ${cats.join(" & ")} deals near you.`,
  };
}
