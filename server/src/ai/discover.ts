import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { ai, FALLBACK, logAiError } from "./client.js";
import { config } from "../config.js";
import { describeArea } from "../lib/geo.js";
import { countryCode, localCurrency } from "../lib/currency.js";
import { CATEGORIES, SOURCE_TYPES, CategorySchema, SourceTypeSchema, type Category, type Geo } from "../types.js";

/** Raw offer as reported by the discovery agent (before normalisation). */
export const RawOfferSchema = z.object({
  title: z.string(),
  description: z.string().nullable(),
  store_name: z.string(),
  store_address: z.string().nullable(),
  category: CategorySchema,
  discount_text: z.string(),
  discount_percent: z.number().nullable(),
  price: z.number().nullable(),
  original_price: z.number().nullable(),
  currency: z.string().nullable(),
  promo_code: z.string().nullable(),
  conditions: z.string().nullable(),
  valid_until: z.string().nullable(),
  source_url: z.string(),
  source_type: SourceTypeSchema,
  image_url: z.string().nullable(),
  latitude: z.number().nullable(),
  longitude: z.number().nullable(),
  tags: z.array(z.string()),
  /** The store's social accounts, when seen. Pinch follows them for future offers. */
  instagram_username: z.string().nullable().optional(),
  facebook_page: z.string().nullable().optional(),
});
export type RawOffer = z.infer<typeof RawOfferSchema>;
const ReportSchema = z.object({ offers: z.array(RawOfferSchema) });

const nullable = (type: string, description: string) => ({ type: [type, "null"], description });

const REPORT_TOOL: Anthropic.Beta.Messages.BetaTool = {
  name: "report_offers",
  description:
    "Submit the verified, currently-active offers you found. Call exactly once, at the end, with every offer that passed verification (an empty list is fine).",
  strict: true,
  input_schema: {
    type: "object",
    additionalProperties: false,
    required: ["offers"],
    properties: {
      offers: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: [
            "title", "description", "store_name", "store_address", "category", "discount_text",
            "discount_percent", "price", "original_price", "currency", "promo_code", "conditions",
            "valid_until", "source_url", "source_type", "image_url", "latitude", "longitude", "tags",
            "instagram_username", "facebook_page",
          ],
          properties: {
            title: { type: "string", description: "Short, punchy offer title, e.g. '2-for-1 Large Pizzas'" },
            description: nullable("string", "One sentence with the useful details"),
            store_name: { type: "string" },
            store_address: nullable("string", "Branch address near the user, if known"),
            category: { type: "string", enum: [...CATEGORIES] },
            discount_text: { type: "string", description: "Badge text, e.g. '30% OFF', 'BOGO', 'Rs. 500 off'" },
            discount_percent: nullable("number", "Effective percent off, if computable"),
            price: nullable("number", "Deal price"),
            original_price: nullable("number", "Price before discount"),
            currency: nullable("string", "ISO 4217 code"),
            promo_code: nullable("string", "Code to enter at checkout, if any"),
            conditions: nullable("string", "Key terms: min spend, card-only, days of week…"),
            valid_until: nullable("string", "Expiry date as YYYY-MM-DD"),
            source_url: { type: "string", description: "Exact page or social post where the offer was found" },
            source_type: { type: "string", enum: [...SOURCE_TYPES] },
            image_url: nullable("string", "Direct image URL from the source, if one was seen"),
            latitude: nullable("number", "Store latitude if known"),
            longitude: nullable("number", "Store longitude if known"),
            tags: { type: "array", items: { type: "string" }, description: "e.g. ['vegan','weekend','delivery']" },
            instagram_username: nullable("string", "The store's own Instagram username without @, if you saw it"),
            facebook_page: nullable("string", "The store's Facebook Page username or numeric id (from facebook.com/<this>), if you saw it"),
          },
        },
      },
    },
  },
};

const SYSTEM = `You are Pinch's deal hunter. Your job is to automatically find real, currently-active promotions near a user so they never have to search manually.

How to work:
1. Use web_search to look across: store and restaurant websites, supermarket weekly flyers, deal/coupon aggregators, delivery apps' promo pages, bank/card partner offers, and social media posts (Instagram, Facebook, TikTok, X) from local businesses.
2. Prefer offers that are specific (store + discount + terms) and local to the area given. Chain-wide offers are fine if the chain has a branch in the area.
3. Verify: skip anything expired, undated posts older than ~30 days, vague "best prices" marketing, and anything you cannot tie to a source URL. Never invent offers, prices, codes or coordinates — use null when unknown.
4. Note each store's own Instagram username and Facebook Page when you come across them; Pinch follows those accounts directly afterwards.
5. Finish by calling report_offers once with up to 12 offers, best first. Do not write a prose summary.`;

export type DiscoveryRequest = {
  geo: Geo;
  category: Category;
  keywords?: string[];
  radiusKm: number;
};

export async function discoverOffers(req: DiscoveryRequest): Promise<RawOffer[]> {
  if (!ai) return [];
  const today = new Date().toISOString().slice(0, 10);
  const area = describeArea(req.geo);
  const cur = localCurrency(req.geo);
  const focus = req.keywords?.length ? ` Focus especially on: ${req.keywords.join(", ")}.` : "";

  const tools: Anthropic.Beta.Messages.BetaToolUnion[] = [
    {
      type: "web_search_20260318",
      name: "web_search",
      max_uses: config.maxSearchesPerDiscovery,
      user_location: {
        type: "approximate",
        city: req.geo.city ?? null,
        region: req.geo.region ?? null,
        country: countryCode(req.geo),
        timezone: req.geo.timezone ?? null,
      },
    },
    REPORT_TOOL,
  ];

  const messages: Anthropic.Beta.Messages.BetaMessageParam[] = [
    {
      role: "user",
      content:
        `Today is ${today}. Find active ${req.category} promotions and offers within ~${req.radiusKm} km of ${area} ` +
        `(coordinates ${req.geo.lat.toFixed(4)}, ${req.geo.lng.toFixed(4)}).${focus}` +
        (cur ? ` Prices there are usually in ${cur}; report the currency as an ISO 4217 code.` : ""),
    },
  ];

  let container: string | undefined;
  try {
    // Manual loop: resume server-tool pauses, stop as soon as the report arrives.
    for (let turn = 0; turn < 6; turn++) {
      const res = await ai.beta.messages.create({
        model: config.model,
        max_tokens: 16000,
        ...FALLBACK,
        output_config: { effort: "medium" },
        cache_control: { type: "ephemeral" },
        system: SYSTEM,
        tools,
        messages,
        ...(container ? { container } : {}),
      });
      if (res.container?.id) container = res.container.id;

      const report = res.content.find(
        (b): b is Anthropic.Beta.Messages.BetaToolUseBlock => b.type === "tool_use" && b.name === "report_offers",
      );
      if (report) {
        const parsed = ReportSchema.safeParse(report.input);
        if (!parsed.success) {
          console.warn("[discover] report failed validation", parsed.error.issues.slice(0, 3));
          return [];
        }
        return parsed.data.offers;
      }

      if (res.stop_reason === "pause_turn") {
        messages.push({ role: "assistant", content: res.content });
        continue;
      }
      if (res.stop_reason === "refusal" || res.stop_reason === "max_tokens") {
        console.warn(`[discover] stopped: ${res.stop_reason}`);
        return [];
      }
      // Ended without reporting: nudge once to submit what it found.
      messages.push({ role: "assistant", content: res.content });
      messages.push({ role: "user", content: "Submit what you found now with report_offers." });
    }
  } catch (err) {
    logAiError("discover", err);
  }
  return [];
}
