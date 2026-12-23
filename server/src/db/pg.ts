import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import postgres, { type Sql, type TransactionSql } from "postgres";

type Q = Sql | TransactionSql;
import type { Job, EventCount, EventKind, OfferEvent, AuthProvider, Category, Community, Report, ReportReason, Vote, Device, Geo, Offer, SocialAccount, User, UserData } from "../types.js";
import { isExpiredOffer, type NewUser, type ProfilePatch, type Repo, type ScanEntry, REPORTS_TO_HIDE } from "./repo.js";

const MIGRATIONS = join(dirname(fileURLToPath(import.meta.url)), "migrations");

type Json = Parameters<Sql["json"]>[0];
const j = (v: unknown) => v as Json;

type DeviceRow = {
  id: string;
  user_id: string | null;
  push_token: string | null;
  location: Device["location"];
  radius_km: number;
  interests: Device["interests"];
  watchlist: Device["watchlist"];
  alerts: Device["alerts"];
  notified_offer_ids: string[];
  whatsapp: Device["whatsapp"];
  lang: Device["lang"];
  updated_at: Date;
};

type UserRow = {
  id: string;
  auth_id: string;
  providers: User["providers"];
  pro_until: Date | null;
  billing_event_at: string;
  email: string | null;
  name: string | null;
  watchlist: User["watchlist"];
  saved: User["saved"];
  used: User["used"];
  prefs: User["prefs"];
  changed_at: User["changedAt"];
  created_at: Date;
  apple_refresh: string | null;
};

const toDevice = (r: DeviceRow): Device => ({
  id: r.id,
  userId: r.user_id,
  pushToken: r.push_token,
  location: r.location,
  radiusKm: Number(r.radius_km),
  interests: r.interests,
  watchlist: r.watchlist,
  alerts: r.alerts,
  whatsapp: r.whatsapp,
  lang: r.lang,
  notifiedOfferIds: r.notified_offer_ids,
  updatedAt: r.updated_at.toISOString(),
});

const toUser = (r: UserRow): User => ({
  id: r.id,
  authId: r.auth_id,
  providers: r.providers,
  proUntil: r.pro_until?.toISOString() ?? null,
  billingEventAt: Number(r.billing_event_at),
  appleRefresh: r.apple_refresh,
  email: r.email,
  name: r.name,
  watchlist: r.watchlist,
  saved: r.saved,
  used: r.used,
  prefs: r.prefs,
  changedAt: r.changed_at,
  createdAt: r.created_at.toISOString(),
});

const offerRows = (offers: Offer[], scope: string, accountId: string | null) =>
  offers.map((o, position) => ({
    id: o.id,
    scope,
    account_id: accountId,
    position,
    category: o.category,
    valid_until: o.validUntil,
    lat: o.lat,
    lng: o.lng,
    data: o,
  }));

const webScope = (cell: string, category: Category) => `web:${cell}|${category}`;
const socialScope = (id: string) => `social:${id}`;

/** Postgres + PostGIS. Runs its migrations on start. */
export class PgRepo implements Repo {
  readonly kind = "postgres" as const;
  readonly sql: Sql;

  constructor(url: string, opts: { max?: number } = {}) {
    this.sql = postgres(url, { max: opts.max ?? 10, onnotice: () => {} });
  }

  /** Apply any migration in ./migrations not yet recorded. Safe to run from several servers at once. */
  async init() {
    await this.sql.begin(async (tx) => {
      await tx`select pg_advisory_xact_lock(4206967)`;
      await tx`create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())`;
      const done = new Set((await tx<{ name: string }[]>`select name from schema_migrations`).map((r) => r.name));
      for (const file of readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).sort()) {
        if (done.has(file)) continue;
        await tx.unsafe(readFileSync(join(MIGRATIONS, file), "utf8"));
        await tx`insert into schema_migrations (name) values (${file})`;
        console.log(`[db] applied ${file}`);
      }
    });
  }

  async close() {
    await this.sql.end({ timeout: 5 });
  }

  // Devices

  async getDevice(id: string) {
    const [r] = await this.sql<DeviceRow[]>`select * from devices where id = ${id}`;
    return r && toDevice(r);
  }

  async upsertDevice(id: string, patch: Partial<Omit<Device, "id">>) {
    const cur = await this.getDevice(id);
    const d = { ...cur, ...patch };
    const [r] = await this.sql<DeviceRow[]>`
      insert into devices (id, user_id, push_token, location, radius_km, interests, watchlist, alerts, notified_offer_ids, whatsapp, lang, updated_at)
      values (
        ${id}, ${d.userId ?? null}, ${d.pushToken ?? null}, ${d.location ? this.sql.json(j(d.location)) : null},
        ${d.radiusKm ?? 5}, ${d.interests ?? []}::text[], ${this.sql.json(j(d.watchlist ?? []))},
        ${this.sql.json(j(d.alerts ?? []))}, ${d.notifiedOfferIds ?? []}::text[],
        ${d.whatsapp ? this.sql.json(j(d.whatsapp)) : null}, ${d.lang ?? null}, now()
      )
      on conflict (id) do update set
        user_id = excluded.user_id, push_token = excluded.push_token, location = excluded.location,
        radius_km = excluded.radius_km, interests = excluded.interests, watchlist = excluded.watchlist,
        alerts = excluded.alerts, notified_offer_ids = excluded.notified_offer_ids,
        whatsapp = excluded.whatsapp, lang = excluded.lang, updated_at = now()
      returning *`;
    return toDevice(r);
  }

  async deleteDevice(id: string) {
    await this.sql`delete from devices where id = ${id}`;
  }

  async allDevices() {
    return (await this.sql<DeviceRow[]>`select * from devices`).map(toDevice);
  }

  async devicesForUser(userId: string) {
    return (await this.sql<DeviceRow[]>`select * from devices where user_id = ${userId}`).map(toDevice);
  }

  // Discovery cache

  async getScan(cell: string, category: Category): Promise<ScanEntry | undefined> {
    const [scan] = await this.sql<{ fetched_at: Date }[]>`
      select fetched_at from area_scans where cell = ${cell} and category = ${category}`;
    if (!scan) return undefined;
    const rows = await this.sql<{ data: Offer }[]>`
      select data from offers where scope = ${webScope(cell, category)} order by position`;
    return { offers: rows.map((r) => r.data), fetchedAt: scan.fetched_at.getTime() };
  }

  async setScan(cell: string, category: Category, offers: Offer[]) {
    const scope = webScope(cell, category);
    await this.sql.begin(async (tx) => {
      await tx`delete from offers where scope = ${scope}`;
      await this.insertOffers(tx, offerRows(offers, scope, null));
      await tx`
        insert into area_scans (cell, category, fetched_at) values (${cell}, ${category}, now())
        on conflict (cell, category) do update set fetched_at = now()`;
    });
  }

  private async insertOffers(tx: Q, rows: ReturnType<typeof offerRows>) {
    if (!rows.length) return;
    await tx`
      insert into offers (id, scope, account_id, position, category, valid_until, lat, lng, data)
      select id, scope, account_id, position, category, valid_until, lat, lng, data
      from jsonb_to_recordset(${tx.json(j(rows))}) as x(
        id text, scope text, account_id text, position int, category text,
        valid_until text, lat double precision, lng double precision, data jsonb
      )`;
  }

  async findOffer(id: string) {
    // A store's own post beats the same deal found on the web; newest first.
    const [r] = await this.sql<{ data: Offer }[]>`
      select data from offers where id = ${id}
      order by (account_id is null), found_at desc limit 1`;
    return r?.data;
  }

  // Social

  private async withOffers(rows: { id: string; data: SocialAccount }[]) {
    if (!rows.length) return [];
    const offers = await this.sql<{ account_id: string; data: Offer }[]>`
      select account_id, data from offers
      where account_id = any(${rows.map((r) => r.id)}::text[]) order by position`;
    const byAccount = new Map<string, Offer[]>();
    for (const o of offers) byAccount.set(o.account_id, [...(byAccount.get(o.account_id) ?? []), o.data]);
    return rows.map((r) => ({ ...r.data, id: r.id, offers: byAccount.get(r.id) ?? [] }));
  }

  async getSocial(id: string) {
    const rows = await this.sql<{ id: string; data: SocialAccount }[]>`select id, data from social_accounts where id = ${id}`;
    return (await this.withOffers(rows))[0];
  }

  async allSocial() {
    return this.withOffers(await this.sql<{ id: string; data: SocialAccount }[]>`select id, data from social_accounts`);
  }

  private async writeAccount(tx: Q, acc: SocialAccount) {
    const { offers: _offers, ...data } = acc;
    await tx`
      insert into social_accounts (id, data, status, last_polled_at)
      values (${acc.id}, ${tx.json(j(data))}, ${acc.status}, ${acc.lastPolledAt})
      on conflict (id) do update set data = excluded.data, status = excluded.status, last_polled_at = excluded.last_polled_at`;
  }

  async putSocial(acc: SocialAccount) {
    await this.sql.begin(async (tx) => {
      await this.writeAccount(tx, acc);
      await tx`delete from offers where account_id = ${acc.id}`;
      await this.insertOffers(tx, offerRows(acc.offers, socialScope(acc.id), acc.id));
    });
    return acc;
  }

  async patchSocial(id: string, patch: Partial<SocialAccount>) {
    const cur = await this.getSocial(id);
    if (!cur) return undefined;
    const next = { ...cur, ...patch, id };
    if (patch.offers) return this.putSocial(next);
    await this.writeAccount(this.sql, next);
    return next;
  }

  async removeSocial(id: string) {
    await this.sql`delete from social_accounts where id = ${id}`;
  }

  async socialOffersNear(geo: Geo, category: Category, radiusKm: number) {
    const rows = await this.sql<{ data: Offer }[]>`
      select data from offers
      where account_id is not null and category = ${category}
        and st_dwithin(location, st_setsrid(st_makepoint(${geo.lng}, ${geo.lat}), 4326)::geography, ${radiusKm * 1000})
      order by position`;
    return rows.map((r) => r.data).filter((o) => !isExpiredOffer(o));
  }

  // Feedback

  async vote(offerId: string, voter: string, vote: Vote, net: string | null = null) {
    await this.sql`
      insert into offer_votes (offer_id, voter, vote, net) values (${offerId}, ${voter}, ${vote}, ${net})
      on conflict (offer_id, voter) do update set vote = excluded.vote, net = excluded.net, voted_at = now()`;
  }

  async community(offerIds: string[]) {
    const out = new Map<string, Community>();
    if (!offerIds.length) return out;
    const rows = await this.sql<{ offer_id: string; valid: number; ended: number; last_valid: Date | null; last_ended: Date | null }[]>`
      select offer_id,
        count(*) filter (where vote = 'valid')::int as valid,
        count(*) filter (where vote = 'ended')::int as ended,
        max(voted_at) filter (where vote = 'valid') as last_valid,
        max(voted_at) filter (where vote = 'ended') as last_ended
      from (
        -- Latest answer per person: a signed-in account, or a signed-out network (see countsAs).
        select distinct on (offer_id, who) offer_id, vote, voted_at
        from (
          select offer_id, vote, voted_at,
            case when voter like 'user:%' or net is null then voter else 'net:' || net end as who
          from offer_votes where offer_id = any(${[...new Set(offerIds)]}::text[])
        ) v
        order by offer_id, who, voted_at desc
      ) latest
      group by offer_id`;
    for (const r of rows) {
      out.set(r.offer_id, {
        valid: r.valid,
        ended: r.ended,
        lastValidAt: r.last_valid?.toISOString() ?? null,
        lastEndedAt: r.last_ended?.toISOString() ?? null,
      });
    }
    return out;
  }

  // Reports

  async report(offerId: string, voter: string, reason: ReportReason, note: string | null, net: string | null = null) {
    await this.sql`
      insert into offer_reports (offer_id, voter, reason, note, net) values (${offerId}, ${voter}, ${reason}, ${note}, ${net})
      on conflict (offer_id, voter) do update set reason = excluded.reason, note = excluded.note, net = excluded.net, created_at = now()`;
  }

  async reports(): Promise<Report[]> {
    const rows = await this.sql<{ offer_id: string; reasons: ReportReason[]; reporters: number; notes: string[] | null; last_at: Date; hidden: boolean }[]>`
      select r.offer_id,
        array_agg(distinct r.reason order by r.reason) as reasons,
        count(distinct case when r.voter like 'user:%' or r.net is null then r.voter else 'net:' || r.net end)::int as reporters,
        array_remove(array_agg(r.note), null) as notes,
        max(r.created_at) as last_at,
        coalesce(m.hidden, count(distinct case when r.voter like 'user:%' or r.net is null then r.voter else 'net:' || r.net end) >= ${REPORTS_TO_HIDE}) as hidden
      from offer_reports r left join offer_moderation m using (offer_id)
      group by r.offer_id, m.hidden
      order by last_at desc limit 200`;
    return rows.map((r) => ({ offerId: r.offer_id, reasons: r.reasons, reporters: r.reporters, notes: r.notes ?? [], lastAt: r.last_at.toISOString(), hidden: r.hidden }));
  }

  async moderate(offerId: string, hidden: boolean) {
    await this.sql`
      insert into offer_moderation (offer_id, hidden) values (${offerId}, ${hidden})
      on conflict (offer_id) do update set hidden = excluded.hidden, decided_at = now()`;
  }

  async hiddenOffers(offerIds: string[]) {
    if (!offerIds.length) return new Set<string>();
    const ids = [...new Set(offerIds)];
    const rows = await this.sql<{ offer_id: string }[]>`
      select ids.offer_id from unnest(${ids}::text[]) as ids(offer_id)
      left join offer_moderation m using (offer_id)
      where coalesce(m.hidden, (
        select count(distinct case when r.voter like 'user:%' or r.net is null then r.voter else 'net:' || r.net end)
        from offer_reports r where r.offer_id = ids.offer_id) >= ${REPORTS_TO_HIDE})`;
    return new Set(rows.map((r) => r.offer_id));
  }

  // Events

  async addEvent(e: OfferEvent) {
    await this.sql`
      insert into offer_events (offer_id, kind, actor, day, store, title)
      values (${e.offerId}, ${e.kind}, ${e.actor}, ${e.day}, ${e.store}, ${e.title})
      on conflict do nothing`;
  }

  async storeEvents(store: string, since: string): Promise<EventCount[]> {
    const rows = await this.sql<{ offer_id: string; title: string; kind: EventKind; day: string; n: number }[]>`
      select offer_id, max(title) as title, kind, day::text as day, count(*)::int as n
      from offer_events where store = ${store} and day >= ${since}
      group by offer_id, kind, day`;
    return rows.map((r) => ({ offerId: r.offer_id, title: r.title, kind: r.kind, day: r.day, n: r.n }));
  }

  // Shares

  async putShare(offer: Offer) {
    await this.sql`
      insert into shared_offers (offer_id, data) values (${offer.id}, ${this.sql.json(j(offer))})
      on conflict (offer_id) do update set data = excluded.data, shared_at = now()`;
  }

  async getShare(offerId: string) {
    const [r] = await this.sql<{ data: Offer }[]>`select data from shared_offers where offer_id = ${offerId}`;
    return r?.data;
  }

  // Users

  async findByAuthId(authId: string) {
    const [r] = await this.sql<UserRow[]>`select * from users where auth_id = ${authId}`;
    return r && toUser(r);
  }

  async getUser(id: string) {
    const [r] = await this.sql<UserRow[]>`select * from users where id = ${id}`;
    return r && toUser(r);
  }

  async createUser(input: NewUser) {
    const [r] = await this.sql<UserRow[]>`
      insert into users (auth_id, providers, email, name)
      values (${input.authId}, ${input.providers}::text[], ${input.email}, ${input.name})
      on conflict (auth_id) do update set auth_id = excluded.auth_id
      returning *`;
    return toUser(r);
  }

  async updateProfile(id: string, patch: ProfilePatch) {
    const [r] = await this.sql<UserRow[]>`
      update users set
        email = coalesce(email, ${patch.email ?? null}),
        name = coalesce(name, ${patch.name ?? null}),
        providers = coalesce(${patch.providers ?? null}::text[], providers),
        apple_refresh = coalesce(${patch.appleRefresh ?? null}, apple_refresh)
      where id = ${id} returning *`;
    return r && toUser(r);
  }

  async setUserData(id: string, data: Partial<UserData>) {
    const json = (v: unknown) => (v === undefined ? null : this.sql.json(j(v)));
    const [r] = await this.sql<UserRow[]>`
      update users set
        watchlist = coalesce(${json(data.watchlist)}::jsonb, watchlist),
        saved = coalesce(${json(data.saved)}::jsonb, saved),
        used = coalesce(${json(data.used)}::jsonb, used),
        prefs = case when ${data.prefs !== undefined} then ${json(data.prefs)}::jsonb else prefs end,
        changed_at = changed_at || ${this.sql.json(j(data.changedAt ?? {}))}::jsonb
      where id = ${id} returning *`;
    return r && toUser(r);
  }

  async setPro(authId: string, proUntil: string | null, eventAt: number) {
    await this.sql`
      update users set pro_until = ${proUntil}::timestamptz, billing_event_at = ${eventAt}
      where auth_id = ${authId} and billing_event_at <= ${eventAt}`;
  }

  async deleteUser(id: string) {
    // Devices are kept but unlinked.
    await this.sql.begin(async (tx) => {
      await tx`insert into deleted_accounts (auth_id) select auth_id from users where id = ${id} and auth_id is not null on conflict do nothing`;
      await tx`delete from users where id = ${id}`;
    });
  }

  async isDeleted(authId: string) {
    return (await this.sql`select 1 from deleted_accounts where auth_id = ${authId}`).length > 0;
  }

  // Shared state

  async count(key: string, ttlMs: number, by = 1) {
    if (!by) {
      const [r] = await this.sql<{ n: number }[]>`select n from counters where key = ${key} and expires_at > now()`;
      return r?.n ?? 0;
    }
    const [r] = await this.sql<{ n: number }[]>`
      insert into counters (key, n, expires_at) values (${key}, ${by}, now() + ${ttlMs} * interval '1 millisecond')
      on conflict (key) do update set
        n = case when counters.expires_at > now() then counters.n + ${by} else ${by} end,
        expires_at = case when counters.expires_at > now() then counters.expires_at else excluded.expires_at end
      returning n`;
    if (Math.random() < 0.001) await this.sql`delete from counters where expires_at <= now()`;
    return r.n;
  }

  async putTemp(key: string, value: unknown, ttlMs: number) {
    await this.sql`delete from temp_values where expires_at <= now()`;
    await this.sql`
      insert into temp_values (key, value, expires_at) values (${key}, ${this.sql.json(j(value))}, now() + ${ttlMs} * interval '1 millisecond')
      on conflict (key) do update set value = excluded.value, expires_at = excluded.expires_at`;
  }

  async takeTemp<T>(key: string) {
    const [r] = await this.sql<{ value: T; live: boolean }[]>`delete from temp_values where key = ${key} returning value, expires_at > now() as live`;
    return r?.live ? r.value : undefined;
  }

  // Jobs

  async enqueue(job: Job) {
    await this.sql`
      insert into jobs (key, kind, payload, grp, run_after)
      values (${job.key}, ${job.kind}, ${this.sql.json(j(job.payload))}, ${job.group ?? null}, ${new Date(job.runAt ?? Date.now())}::timestamptz)
      on conflict (key) do update set payload = excluded.payload, again = coalesce(jobs.locked_until > now(), false)`;
  }

  async claimJob(opts: { noScans?: boolean } = {}) {
    // One claim at a time, or two lanes could each take a job from the same group.
    const [r] = await this.sql.begin(async (tx) => {
      await tx`select pg_advisory_xact_lock(hashtext('pinch-claim-job'))`;
      return tx<{ key: string; kind: Job["kind"]; payload: unknown; grp: string | null }[]>`
      update jobs set locked_until = now() + interval '5 minutes', attempts = attempts + 1
      where key = (
        select key from jobs j
        where run_after <= now() and (locked_until is null or locked_until < now())
          and (grp is null or not exists (select 1 from jobs o where o.grp = j.grp and o.locked_until >= now()))
          and (${!opts.noScans} or kind <> 'scan')
        order by (kind = 'scan'), created_at
        for update skip locked
        limit 1)
      returning key, kind, payload, grp`;
    });
    return r && { key: r.key, kind: r.kind, payload: r.payload, group: r.grp };
  }

  async finishJob(key: string, ok: boolean) {
    await this.sql.begin(async (tx) => {
      const [job] = await tx<{ again: boolean; attempts: number }[]>`select again, attempts from jobs where key = ${key} for update`;
      if (!job) return;
      if (job.again) await tx`update jobs set again = false, locked_until = null, attempts = 0, run_after = now() where key = ${key}`;
      else if (!ok && job.attempts < 3) await tx`update jobs set locked_until = null, run_after = now() + interval '30 seconds' where key = ${key}`;
      else await tx`delete from jobs where key = ${key}`;
    });
  }
}
