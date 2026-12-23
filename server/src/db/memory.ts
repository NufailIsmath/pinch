import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { distanceKm } from "../lib/geo.js";
import { countsAs, REPORTS_TO_HIDE } from "./repo.js";
import type { EventCount, OfferEvent, AuthProvider, Category, Community, Report, ReportReason, Vote, Device, Geo, Offer, SocialAccount, User, UserData } from "../types.js";
import { emptyUserData, isExpiredOffer, newDevice, type NewUser, type Repo, type ScanEntry } from "./repo.js";

type Data = {
  devices: Record<string, Device>;
  /** key: `${cell}|${category}` */
  offerCache: Record<string, ScanEntry>;
  social: Record<string, SocialAccount>;
  users: Record<string, User>;
  sessions: Record<string, { userId: string; expiresAt: number }>;
  /** offerId -> voter -> answer */
  votes: Record<string, Record<string, { vote: Vote; at: string; net?: string | null }>>;
  shares: Record<string, { offer: Offer; at: string }>;
  events: Record<string, OfferEvent>;
  reports: Record<string, Record<string, { reason: ReportReason; note: string | null; net: string | null; at: string }>>;
  moderation: Record<string, boolean>;
};

const clone = <T>(v: T): T => structuredClone(v);

/** A JSON file on disk. Fine for one server and for trying Pinch out; use Postgres beyond that. */
export class MemoryRepo implements Repo {
  readonly kind = "memory" as const;
  private data: Data = { devices: {}, offerCache: {}, social: {}, users: {}, sessions: {}, votes: {}, shares: {}, reports: {}, moderation: {}, events: {} };
  private file: string | null;
  private timer: NodeJS.Timeout | null = null;

  /** Pass null to keep everything in memory only. */
  constructor(dir: string | null) {
    this.file = dir ? join(dir, "store.json") : null;
    if (!dir || !this.file) return;
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    if (existsSync(this.file)) {
      try {
        this.data = { ...this.data, ...JSON.parse(readFileSync(this.file, "utf8")) };
      } catch {
        console.warn("[store] could not parse store.json, starting fresh");
      }
    }
  }

  async init() {}

  async close() {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
      this.flush();
    }
  }

  private flush() {
    if (!this.file) return;
    const tmp = `${this.file}.tmp`;
    writeFileSync(tmp, JSON.stringify(this.data));
    renameSync(tmp, this.file);
  }

  private persist() {
    if (!this.file || this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.flush();
    }, 250);
  }

  // Devices

  async getDevice(id: string) {
    const d = this.data.devices[id];
    return d && clone(d);
  }

  async upsertDevice(id: string, patch: Partial<Omit<Device, "id">>) {
    const next = { ...(this.data.devices[id] ?? newDevice(id)), ...patch, id, updatedAt: new Date().toISOString() };
    this.data.devices[id] = next;
    this.persist();
    return clone(next);
  }

  async deleteDevice(id: string) {
    delete this.data.devices[id];
    this.persist();
  }

  async allDevices() {
    return Object.values(this.data.devices).map(clone);
  }

  async devicesForUser(userId: string) {
    return Object.values(this.data.devices).filter((d) => d.userId === userId).map(clone);
  }

  // Discovery cache

  async getScan(cell: string, category: Category) {
    const e = this.data.offerCache[`${cell}|${category}`];
    return e && clone(e);
  }

  async setScan(cell: string, category: Category, offers: Offer[]) {
    this.data.offerCache[`${cell}|${category}`] = { offers: clone(offers), fetchedAt: Date.now() };
    this.persist();
  }

  async findOffer(id: string) {
    for (const acc of Object.values(this.data.social)) {
      const hit = acc.offers.find((o) => o.id === id);
      if (hit) return clone(hit);
    }
    for (const entry of Object.values(this.data.offerCache)) {
      const hit = entry.offers.find((o) => o.id === id);
      if (hit) return clone(hit);
    }
    return undefined;
  }

  // Social

  async getSocial(id: string) {
    const a = this.data.social[id];
    return a && clone(a);
  }

  async allSocial() {
    return Object.values(this.data.social).map(clone);
  }

  async putSocial(acc: SocialAccount) {
    this.data.social[acc.id] = clone(acc);
    this.persist();
    return clone(acc);
  }

  async patchSocial(id: string, patch: Partial<SocialAccount>) {
    const cur = this.data.social[id];
    if (!cur) return undefined;
    return this.putSocial({ ...cur, ...patch, id });
  }

  async removeSocial(id: string) {
    delete this.data.social[id];
    this.persist();
  }

  async socialOffersNear(geo: Geo, category: Category, radiusKm: number) {
    const out: Offer[] = [];
    for (const a of Object.values(this.data.social)) {
      for (const o of a.offers) {
        if (o.category !== category || isExpiredOffer(o) || o.lat == null || o.lng == null) continue;
        if (distanceKm(geo, { lat: o.lat, lng: o.lng }) <= radiusKm) out.push(clone(o));
      }
    }
    return out;
  }

  // Feedback

  private lastVoteAt = 0;

  async vote(offerId: string, voter: string, vote: Vote, net: string | null = null) {
    // Strictly increasing, so "latest answer" is clear even within one millisecond.
    this.lastVoteAt = Math.max(Date.now(), this.lastVoteAt + 1);
    (this.data.votes[offerId] ??= {})[voter] = { vote, at: new Date(this.lastVoteAt).toISOString(), net };
    this.persist();
  }

  async community(offerIds: string[]) {
    const out = new Map<string, Community>();
    for (const id of new Set(offerIds)) {
      // Latest answer per person: a signed-in account, or a signed-out network.
      const latest = new Map<string, { vote: Vote; at: string }>();
      for (const [voter, v] of Object.entries(this.data.votes[id] ?? {})) {
        const who = countsAs(voter, v.net);
        const prev = latest.get(who);
        if (!prev || prev.at <= v.at) latest.set(who, v);
      }
      const votes = [...latest.values()];
      if (!votes.length) continue;
      const last = (v: Vote) => votes.filter((x) => x.vote === v).map((x) => x.at).sort().at(-1) ?? null;
      out.set(id, {
        valid: votes.filter((x) => x.vote === "valid").length,
        ended: votes.filter((x) => x.vote === "ended").length,
        lastValidAt: last("valid"),
        lastEndedAt: last("ended"),
      });
    }
    return out;
  }

  // Reports

  async report(offerId: string, voter: string, reason: ReportReason, note: string | null, net: string | null = null) {
    (this.data.reports[offerId] ??= {})[voter] = { reason, note, net, at: new Date().toISOString() };
    this.persist();
  }

  private reporters(offerId: string) {
    return new Set(Object.entries(this.data.reports[offerId] ?? {}).map(([voter, r]) => countsAs(voter, r.net))).size;
  }

  private isHidden(offerId: string) {
    return this.data.moderation[offerId] ?? this.reporters(offerId) >= REPORTS_TO_HIDE;
  }

  async reports(): Promise<Report[]> {
    return Object.entries(this.data.reports)
      .map(([offerId, byVoter]) => {
        const all = Object.values(byVoter);
        return {
          offerId,
          reasons: [...new Set(all.map((r) => r.reason))].sort(),
          reporters: this.reporters(offerId),
          notes: all.flatMap((r) => (r.note ? [r.note] : [])),
          lastAt: all.map((r) => r.at).sort().at(-1)!,
          hidden: this.isHidden(offerId),
        };
      })
      .sort((a, b) => b.lastAt.localeCompare(a.lastAt));
  }

  async moderate(offerId: string, hidden: boolean) {
    this.data.moderation[offerId] = hidden;
    this.persist();
  }

  async hiddenOffers(offerIds: string[]) {
    return new Set(offerIds.filter((id) => this.isHidden(id)));
  }

  // Events

  async addEvent(e: OfferEvent) {
    const key = `${e.offerId}|${e.kind}|${e.actor}|${e.day}`;
    if (this.data.events[key]) return;
    this.data.events[key] = e;
    // Keep the file from growing for ever: the dashboard only looks back 30 days.
    const old = new Date(Date.now() - 40 * 86_400_000).toISOString().slice(0, 10);
    for (const [k, v] of Object.entries(this.data.events)) if (v.day < old) delete this.data.events[k];
    this.persist();
  }

  async storeEvents(store: string, since: string): Promise<EventCount[]> {
    const counts = new Map<string, EventCount>();
    for (const e of Object.values(this.data.events)) {
      if (e.store !== store || e.day < since) continue;
      const key = `${e.offerId}|${e.kind}|${e.day}`;
      const row = counts.get(key) ?? { offerId: e.offerId, title: e.title, kind: e.kind, day: e.day, n: 0 };
      row.n++;
      counts.set(key, row);
    }
    return [...counts.values()];
  }

  // Shares

  async putShare(offer: Offer) {
    this.data.shares[offer.id] = { offer: clone(offer), at: new Date().toISOString() };
    this.persist();
  }

  async getShare(offerId: string) {
    const s = this.data.shares[offerId];
    return s && clone(s.offer);
  }

  // Users

  async findUser(provider: AuthProvider, sub: string) {
    const key = provider === "apple" ? "appleSub" : "googleSub";
    const u = Object.values(this.data.users).find((x) => x[key] === sub);
    return u && clone(u);
  }

  async getUser(id: string) {
    const u = this.data.users[id];
    return u && clone(u);
  }

  async createUser(input: NewUser) {
    const user: User = {
      id: randomUUID(),
      appleSub: input.provider === "apple" ? input.sub : null,
      googleSub: input.provider === "google" ? input.sub : null,
      email: input.email,
      name: input.name,
      createdAt: new Date().toISOString(),
      ...emptyUserData(),
    };
    this.data.users[user.id] = user;
    this.persist();
    return clone(user);
  }

  async updateProfile(id: string, patch: Partial<Pick<User, "appleSub" | "googleSub" | "email" | "name">> & { appleRefresh?: string | null }) {
    const u = this.data.users[id];
    if (!u) return undefined;
    for (const k of ["appleSub", "googleSub", "email", "name"] as const) if (patch[k] && !u[k]) u[k] = patch[k]!;
    if (patch.appleRefresh) u.appleRefresh = patch.appleRefresh;
    this.persist();
    return clone(u);
  }

  async setUserData(id: string, data: Partial<UserData>) {
    const u = this.data.users[id];
    if (!u) return undefined;
    const { changedAt, ...fields } = data;
    Object.assign(u, clone(fields));
    if (changedAt) u.changedAt = { ...u.changedAt, ...changedAt };
    this.persist();
    return clone(u);
  }

  async deleteUser(id: string) {
    delete this.data.users[id];
    for (const [k, s] of Object.entries(this.data.sessions)) if (s.userId === id) delete this.data.sessions[k];
    for (const d of Object.values(this.data.devices)) if (d.userId === id) d.userId = null;
    this.persist();
  }

  // Sessions

  async createSession(tokenHash: string, userId: string, expiresAt: Date) {
    this.data.sessions[tokenHash] = { userId, expiresAt: expiresAt.getTime() };
    this.persist();
  }

  async sessionUser(tokenHash: string) {
    const s = this.data.sessions[tokenHash];
    if (!s) return undefined;
    if (s.expiresAt < Date.now()) {
      delete this.data.sessions[tokenHash];
      this.persist();
      return undefined;
    }
    return this.getUser(s.userId);
  }

  async deleteSession(tokenHash: string) {
    delete this.data.sessions[tokenHash];
    this.persist();
  }
}
