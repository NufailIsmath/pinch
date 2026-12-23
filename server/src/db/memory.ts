import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { distanceKm } from "../lib/geo.js";
import { countsAs, REPORTS_TO_HIDE } from "./repo.js";
import type { Job, EventCount, OfferEvent, AuthProvider, Category, Community, Report, ReportReason, Vote, Device, Geo, Offer, SocialAccount, User, UserData } from "../types.js";
import { emptyUserData, isExpiredOffer, newDevice, type NewUser, type ProfilePatch, type Repo, type ScanEntry } from "./repo.js";

type Data = {
  devices: Record<string, Device>;
  /** key: `${cell}|${category}` */
  offerCache: Record<string, ScanEntry>;
  social: Record<string, SocialAccount>;
  users: Record<string, User>;
  deleted: Record<string, string>;
  counters: Record<string, { n: number; until: number }>;
  temps: Record<string, { value: unknown; until: number }>;
  jobs: Record<string, Job & { runAt: number; lockedUntil: number; again: boolean; attempts: number; seq: number }>;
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
  private data: Data = { devices: {}, offerCache: {}, social: {}, users: {}, deleted: {}, counters: {}, temps: {}, jobs: {}, votes: {}, shares: {}, reports: {}, moderation: {}, events: {} };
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

  async findByAuthId(authId: string) {
    const u = Object.values(this.data.users).find((x) => x.authId === authId);
    return u && clone(u);
  }

  async getUser(id: string) {
    const u = this.data.users[id];
    return u && clone(u);
  }

  async createUser(input: NewUser) {
    const existing = await this.findByAuthId(input.authId);
    if (existing) return existing;
    const user: User = { id: randomUUID(), ...input, proUntil: null, billingEventAt: 0, createdAt: new Date().toISOString(), ...emptyUserData() };
    this.data.users[user.id] = user;
    this.persist();
    return clone(user);
  }

  async updateProfile(id: string, patch: ProfilePatch) {
    const u = this.data.users[id];
    if (!u) return undefined;
    for (const k of ["email", "name"] as const) if (patch[k] && !u[k]) u[k] = patch[k]!;
    if (patch.providers) u.providers = patch.providers;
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

  async setPro(authId: string, proUntil: string | null, eventAt: number) {
    const u = Object.values(this.data.users).find((x) => x.authId === authId);
    if (!u || eventAt < (u.billingEventAt ?? 0)) return;
    Object.assign(u, { proUntil, billingEventAt: eventAt });
    this.persist();
  }

  async deleteUser(id: string) {
    const u = this.data.users[id];
    if (u?.authId) this.data.deleted[u.authId] = new Date().toISOString();
    delete this.data.users[id];
    for (const d of Object.values(this.data.devices)) if (d.userId === id) d.userId = null;
    this.persist();
  }

  async isDeleted(authId: string) {
    return authId in this.data.deleted;
  }

  // Shared state

  async count(key: string, ttlMs: number, by = 1) {
    const now = Date.now();
    let c = this.data.counters[key];
    if (!c || c.until <= now) c = { n: 0, until: now + ttlMs };
    if (by) {
      c.n += by;
      this.data.counters[key] = c;
      if (Object.keys(this.data.counters).length > 20_000) for (const [k, v] of Object.entries(this.data.counters)) if (v.until <= now) delete this.data.counters[k];
      this.persist();
    }
    return c.n;
  }

  async putTemp(key: string, value: unknown, ttlMs: number) {
    for (const [k, v] of Object.entries(this.data.temps)) if (v.until <= Date.now()) delete this.data.temps[k];
    this.data.temps[key] = { value: clone(value), until: Date.now() + ttlMs };
    this.persist();
  }

  async takeTemp<T>(key: string) {
    const t = this.data.temps[key];
    delete this.data.temps[key];
    this.persist();
    return t && t.until > Date.now() ? (t.value as T) : undefined;
  }

  // Jobs

  private seq = 0;

  async enqueue(job: Job) {
    const old = this.data.jobs[job.key];
    if (old) {
      old.payload = clone(job.payload);
      old.again = old.lockedUntil > Date.now();
    } else {
      this.data.jobs[job.key] = { ...clone(job), runAt: job.runAt ?? Date.now(), lockedUntil: 0, again: false, attempts: 0, seq: Date.now() * 1000 + (this.seq++ % 1000) };
    }
    this.persist();
  }

  async claimJob(opts: { noScans?: boolean } = {}) {
    const now = Date.now();
    const all = Object.values(this.data.jobs);
    const busy = new Set(all.filter((j) => j.group && j.lockedUntil >= now).map((j) => j.group));
    const job = all.filter((j) => j.runAt <= now && j.lockedUntil < now && !(j.group && busy.has(j.group)) && !(opts.noScans && j.kind === "scan")).sort((a, b) => Number(a.kind === "scan") - Number(b.kind === "scan") || a.seq - b.seq)[0];
    if (!job) return undefined;
    job.lockedUntil = now + 5 * 60_000;
    job.attempts++;
    this.persist();
    return clone({ key: job.key, kind: job.kind, payload: job.payload, group: job.group });
  }

  async finishJob(key: string, ok: boolean) {
    const job = this.data.jobs[key];
    if (!job) return;
    if (job.again) Object.assign(job, { again: false, lockedUntil: 0, attempts: 0, runAt: Date.now() });
    else if (!ok && job.attempts < 3) Object.assign(job, { lockedUntil: 0, runAt: Date.now() + 30_000 });
    else delete this.data.jobs[key];
    this.persist();
  }
}
