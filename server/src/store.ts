import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync } from "node:fs";
import { join } from "node:path";
import { config } from "./config.js";
import type { Category, Device, Offer, SocialAccount } from "./types.js";

type CacheEntry = { offers: Offer[]; fetchedAt: number };

type Data = {
  devices: Record<string, Device>;
  /** key: `${cell}|${category}` */
  offerCache: Record<string, CacheEntry>;
  social: Record<string, SocialAccount>;
};

/**
 * Tiny JSON-file store. Good enough for a single instance / MVP;
 * swap for Postgres (+ PostGIS) when scaling out.
 */
class Store {
  private data: Data = { devices: {}, offerCache: {}, social: {} };
  private file: string;
  private timer: NodeJS.Timeout | null = null;

  constructor(dir: string) {
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    this.file = join(dir, "store.json");
    if (existsSync(this.file)) {
      try {
        this.data = { ...this.data, ...JSON.parse(readFileSync(this.file, "utf8")) };
      } catch {
        console.warn("[store] could not parse store.json, starting fresh");
      }
    }
  }

  private persist() {
    if (this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      const tmp = `${this.file}.tmp`;
      writeFileSync(tmp, JSON.stringify(this.data));
      renameSync(tmp, this.file);
    }, 250);
  }

  getDevice(id: string): Device | undefined {
    return this.data.devices[id];
  }

  upsertDevice(id: string, patch: Partial<Omit<Device, "id">>): Device {
    const existing: Device = this.data.devices[id] ?? {
      id,
      pushToken: null,
      location: null,
      radiusKm: 5,
      interests: [],
      watchlist: [],
      alerts: [],
      notifiedOfferIds: [],
      updatedAt: new Date().toISOString(),
    };
    const next = { ...existing, ...patch, id, updatedAt: new Date().toISOString() };
    this.data.devices[id] = next;
    this.persist();
    return next;
  }

  allDevices(): Device[] {
    return Object.values(this.data.devices);
  }

  getCached(cell: string, category: Category): CacheEntry | undefined {
    return this.data.offerCache[`${cell}|${category}`];
  }

  isFresh(entry: CacheEntry | undefined) {
    return !!entry && Date.now() - entry.fetchedAt < config.cacheTtlMinutes * 60_000;
  }

  setCached(cell: string, category: Category, offers: Offer[]) {
    this.data.offerCache[`${cell}|${category}`] = { offers, fetchedAt: Date.now() };
    this.persist();
  }

  findOffer(id: string): Offer | undefined {
    for (const entry of Object.values(this.data.offerCache)) {
      const hit = entry.offers.find((o) => o.id === id);
      if (hit) return hit;
    }
    for (const acc of Object.values(this.data.social)) {
      const hit = acc.offers.find((o) => o.id === id);
      if (hit) return hit;
    }
    return undefined;
  }

  getSocial(id: string): SocialAccount | undefined {
    return this.data.social[id];
  }

  allSocial(): SocialAccount[] {
    return Object.values(this.data.social);
  }

  putSocial(acc: SocialAccount) {
    this.data.social[acc.id] = acc;
    this.persist();
    return acc;
  }

  patchSocial(id: string, patch: Partial<SocialAccount>) {
    const cur = this.data.social[id];
    if (!cur) return undefined;
    return this.putSocial({ ...cur, ...patch, id });
  }

  removeSocial(id: string) {
    delete this.data.social[id];
    this.persist();
  }
}

export const store = new Store(config.dataDir);
