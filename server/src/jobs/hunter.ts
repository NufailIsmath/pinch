import cron from "node-cron";
import { Expo, type ExpoPushMessage } from "expo-server-sdk";
import { unlimited } from "../billing/plan.js";
import { config, socialEnabled } from "../config.js";
import { ALERT_TEXT } from "../lib/alertText.js";
import { queueDeviceCheck } from "./queue.js";
import { pollDue } from "../social/ingest.js";
import { cellKey } from "../lib/geo.js";
import { newId } from "../lib/id.js";
import { store } from "../store.js";
import { matchesKeywords, offersFor, refreshArea } from "../sources/offers.js";
import { isWhatsApp, sendAlerts } from "../whatsapp/alerts.js";
import type { Alert, Category, Device, Offer, WatchItem } from "../types.js";

const expo = new Expo();

export function watchMatches(item: WatchItem, offer: Offer): boolean {
  switch (item.kind) {
    case "category":
      return offer.category === (item.category ?? item.label.toLowerCase());
    case "store":
      return offer.storeName.toLowerCase().includes(item.label.toLowerCase());
    default:
      // "groceries" typed as a product means the whole category.
      return offer.category === item.label.trim().toLowerCase() || matchesKeywords(offer, [item.label]);
  }
}

/** Categories worth scanning for a device: interests + watched categories + defaults. */
function categoriesFor(d: Device): Category[] {
  const set = new Set<Category>(d.interests.length ? d.interests : ["restaurants", "groceries"]);
  for (const w of d.watchlist) if (w.category) set.add(w.category);
  return [...set];
}

/** A signed-in phone follows its account's watchlist (shared by all the user's phones). */
async function withAccount(d: Device): Promise<Device> {
  if (!d.userId) return d;
  const user = await store.getUser(d.userId);
  if (!user) return d;
  return {
    ...d,
    watchlist: user.watchlist,
    interests: user.prefs?.interests.length ? user.prefs.interests : d.interests,
    radiusKm: user.prefs?.radiusKm ?? d.radiusKm,
  };
}

export const FLASH_HEAD_START_MS = 3_600_000;

/** A deal that ends today or tomorrow (Sri Lanka's date). */
export function isFlash(o: Offer, now = Date.now()) {
  if (!o.validUntil) return false;
  const tomorrow = new Date(now + 5.5 * 3_600_000 + 86_400_000).toISOString().slice(0, 10);
  return o.validUntil.slice(0, 10) <= tomorrow;
}

/** Find new offers for one device's watchlist and create alerts (+ push). */
export async function checkDevice(device: Device): Promise<Alert[]> {
  const d = await withAccount(device);
  if (!d.location || !d.watchlist.length) return [];
  const offers = (
    await Promise.all(categoriesFor(d).map((c) => offersFor(d.location!, c, d.radiusKm)))
  ).flat();

  // Pinch Pro hears about flash deals first; everyone else a little later.
  const early = unlimited(d.userId ? await store.getUser(d.userId) : undefined);
  const words = ALERT_TEXT[d.lang ?? "en"];
  let held = false;

  const notified = new Set(d.notifiedOfferIds);
  const fresh: Alert[] = [];
  for (const item of d.watchlist) {
    for (const o of offers) {
      if (notified.has(o.id) || !watchMatches(item, o)) continue;
      if (!early && isFlash(o) && Date.now() - Date.parse(o.foundAt) < FLASH_HEAD_START_MS) {
        held = true;
        continue;
      }
      notified.add(o.id);
      fresh.push({
        id: newId(),
        watchItemId: item.id,
        offerId: o.id,
        title: words.title(o.discountText, o.storeName),
        body: `${o.title}${o.distanceKm != null ? ` · ${words.away(o.distanceKm)}` : ""}`,
        createdAt: new Date().toISOString(),
        read: false,
      });
    }
  }
  // Look again once the head start is over. A key of its own: this job may be running now.
  if (held) await queueDeviceCheck(d.id, { key: "flash", delayMs: FLASH_HEAD_START_MS });
  if (!fresh.length) return [];

  await store.upsertDevice(d.id, {
    alerts: [...fresh, ...d.alerts].slice(0, 100),
    notifiedOfferIds: [...notified].slice(-1000),
  });
  await push(d, fresh);
  return fresh;
}

async function push(d: Device, alerts: Alert[]) {
  if (isWhatsApp(d.id)) return sendAlerts(d, alerts);
  if (!d.pushToken || !Expo.isExpoPushToken(d.pushToken)) return;
  const words = ALERT_TEXT[d.lang ?? "en"];
  const top = alerts.slice(0, 3);
  const messages: ExpoPushMessage[] = top.map((a) => ({
    to: d.pushToken!,
    sound: "default",
    title: a.title,
    body: a.body,
    data: { offerId: a.offerId },
  }));
  if (alerts.length > top.length) {
    messages.push({ to: d.pushToken, title: words.moreTitle, body: words.moreBody(alerts.length - top.length), data: {} });
  }
  for (const chunk of expo.chunkPushNotifications(messages)) {
    try {
      await expo.sendPushNotificationsAsync(chunk);
    } catch (err) {
      console.warn("[hunter] push failed", err);
    }
  }
}

/** One full sweep: refresh every active area, then match every watchlist. */
export async function runHunt() {
  const devices = await Promise.all((await store.allDevices()).filter((d) => d.location).map(withAccount));
  const areas = new Map<string, { device: Device; cats: Set<Category> }>();
  for (const d of devices) {
    const key = cellKey(d.location!);
    const entry = areas.get(key) ?? { device: d, cats: new Set<Category>() };
    for (const c of categoriesFor(d)) entry.cats.add(c);
    areas.set(key, entry);
  }
  console.log(`[hunter] sweeping ${areas.size} areas for ${devices.length} devices`);
  for (const { device, cats } of areas.values()) {
    for (const c of cats) {
      await refreshArea(device.location!, c, Math.max(device.radiusKm, 5)).catch((e) => console.warn("[hunter]", e));
    }
    // Then read the stores' own Instagram / Facebook posts directly.
    await pollDue({ geo: device.location!, radiusKm: Math.max(device.radiusKm, 5) }).catch((e) => console.warn("[hunter]", e));
  }
  let total = 0;
  for (const d of devices) total += (await checkDevice(d).catch(() => [])).length;
  console.log(`[hunter] sweep done, ${total} new alerts`);
}

/** Social accounts are cheap to check, so they run on their own, faster loop. */
export async function runSocialSweep() {
  const n = await pollDue();
  if (!n) return;
  let total = 0;
  for (const d of await store.allDevices()) total += (await checkDevice(d).catch(() => [])).length;
  console.log(`[social] polled ${n} accounts, ${total} new alerts`);
}

export function startHunter() {
  cron.schedule(config.scanCron, () => void runHunt());
  console.log(`[hunter] scheduled (${config.scanCron})`);
  if (socialEnabled.connect || socialEnabled.discovery) {
    cron.schedule(config.socialCron, () => void runSocialSweep());
    console.log(`[social] polling scheduled (${config.socialCron})`);
  }
}
