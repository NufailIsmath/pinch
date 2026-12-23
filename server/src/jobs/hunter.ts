import cron from "node-cron";
import { Expo, type ExpoPushMessage } from "expo-server-sdk";
import { config, socialEnabled } from "../config.js";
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
      return matchesKeywords(offer, [item.label]);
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

/** Find new offers for one device's watchlist and create alerts (+ push). */
export async function checkDevice(device: Device): Promise<Alert[]> {
  const d = await withAccount(device);
  if (!d.location || !d.watchlist.length) return [];
  const offers = (
    await Promise.all(categoriesFor(d).map((c) => offersFor(d.location!, c, d.radiusKm)))
  ).flat();

  const notified = new Set(d.notifiedOfferIds);
  const fresh: Alert[] = [];
  for (const item of d.watchlist) {
    for (const o of offers) {
      if (notified.has(o.id) || !watchMatches(item, o)) continue;
      notified.add(o.id);
      fresh.push({
        id: newId(),
        watchItemId: item.id,
        offerId: o.id,
        title: `${o.discountText} at ${o.storeName}`,
        body: `${o.title}${o.distanceKm != null ? ` · ${o.distanceKm} km away` : ""}`,
        createdAt: new Date().toISOString(),
        read: false,
      });
    }
  }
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
  const top = alerts.slice(0, 3);
  const messages: ExpoPushMessage[] = top.map((a) => ({
    to: d.pushToken!,
    sound: "default",
    title: a.title,
    body: a.body,
    data: { offerId: a.offerId },
  }));
  if (alerts.length > top.length) {
    messages.push({ to: d.pushToken, title: "More deals on your watchlist", body: `${alerts.length - top.length} more new offers near you`, data: {} });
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
