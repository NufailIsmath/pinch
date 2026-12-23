import { DEFAULT_AREA } from '@/lib/areas';
import type { Plan } from '@/lib/plan';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { decide, keysOf, threeWay, type ListField, type SyncMeta } from '@/lib/sync-merge';
import { SYNC_FIELDS, type Account, type AccountData, type Category, type Geo, type Offer, type Vote, type Saved, type SyncField, type Used, type WatchItem } from '@/lib/types';

const rid = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;


type State = {
  deviceId: string;
  onboarded: boolean;
  radiusKm: number;
  interests: Category[];
  location: Geo;
  saved: Record<string, Saved>;
  watchlist: WatchItem[];
  recentQueries: string[];
  used: Used[];
  expiryReminders: boolean;
  /** App and voice search language. A phone setting, not synced. */
  lang: 'en' | 'si' | 'ta';
  setLang: (v: 'en' | 'si' | 'ta') => void;
  /** Banks whose cards the shopper holds. */
  cards: string[];
  toggleCard: (name: string) => void;
  /** This phone's "still on?" answers, so the offer page shows what you said. */
  votes: Record<string, Vote>;
  /** What the server says this shopper's plan allows; kept for offline use. */
  plan: Plan | null;
  setPlan: (plan: Plan) => void;
  /** Stop retrying fields the server won't take on the Basic plan. */
  dropDirty: (fields: SyncField[]) => void;
  /** Signed-in account (the session itself lives in secure storage). */
  account: Account | null;
  /** When each synced field last changed on this phone. */
  changedAt: Partial<Record<SyncField, string>>;
  /** Fields changed here and not yet accepted by the server. */
  dirty: SyncField[];
  /** Server's changedAt per field when this phone last matched it. */
  remoteAt: Partial<Record<SyncField, string>>;
  /** Item keys per list when this phone last matched the server. */
  base: Partial<Record<ListField, string[]>>;
  lastSyncedAt: string | null;

  completeOnboarding: (interests: Category[]) => void;
  setRadius: (km: number) => void;
  toggleInterest: (c: Category) => void;
  setLocation: (g: Geo) => void;
  toggleSaved: (o: Offer) => boolean;
  setReminderId: (offerId: string, id: string | undefined) => void;
  addWatch: (item: Omit<WatchItem, 'id'>) => void;
  removeWatch: (id: string) => void;
  pushQuery: (q: string) => void;
  markUsed: (o: Offer) => void;
  setExpiryReminders: (v: boolean) => void;
  setVote: (offerId: string, vote: Vote) => void;
  setAccount: (a: Account | null) => void;
  /** Take the server's copy of each field it has newer than ours (all of them when forced). */
  applyRemote: (data: AccountData, opts?: { force?: boolean }) => void;
  /** The server accepted these fields as sent (their times and, for lists, item keys). */
  markPushed: (
    sent: { changedAt: Partial<Record<SyncField, string>>; keys: Partial<Record<ListField, string[]>> },
    accepted: SyncField[],
  ) => void;
};

const now = () => new Date().toISOString();
/** Patch that records a local change to synced fields. */
const touch = (s: { changedAt: State['changedAt']; dirty: SyncField[] }, ...fields: SyncField[]) => {
  const at = now();
  return {
    changedAt: { ...s.changedAt, ...Object.fromEntries(fields.map((f) => [f, at])) },
    dirty: [...new Set([...s.dirty, ...fields])],
  };
};

export const useApp = create<State>()(
  persist(
    (set, get) => ({
      deviceId: rid(),
      onboarded: false,
      radiusKm: 5,
      interests: ['restaurants', 'groceries', 'cafes'],
      location: DEFAULT_AREA,
      saved: {},
      watchlist: [],
      recentQueries: [],
      used: [],
      expiryReminders: true,
      cards: [],
      lang: 'en',
      setLang: (lang) => set({ lang }),
      votes: {},
      plan: null,
      setPlan: (plan) => set({ plan }),
      dropDirty: (fields) => set((s) => ({ dirty: s.dirty.filter((f) => !fields.includes(f)) })),
      account: null,
      changedAt: {},
      dirty: [],
      remoteAt: {},
      base: {},
      lastSyncedAt: null,

      completeOnboarding: (interests) =>
        set((s) => ({ onboarded: true, interests: interests.length ? interests : s.interests, ...touch(s, 'prefs') })),
      setRadius: (radiusKm) => set((s) => ({ radiusKm, ...touch(s, 'prefs') })),
      toggleInterest: (c) =>
        set((s) => ({
          interests: s.interests.includes(c) ? s.interests.filter((x) => x !== c) : [...s.interests, c],
          ...touch(s, 'prefs'),
        })),
      setLocation: (location) => set({ location }),
      toggleSaved: (o) => {
        const exists = !!get().saved[o.id];
        set((s) => {
          const saved = { ...s.saved };
          if (exists) delete saved[o.id];
          else saved[o.id] = { offer: o, savedAt: now() };
          return { saved, ...touch(s, 'saved') };
        });
        return !exists;
      },
      setReminderId: (offerId, reminderId) =>
        set((s) => (s.saved[offerId] ? { saved: { ...s.saved, [offerId]: { ...s.saved[offerId], reminderId } } } : s)),
      addWatch: (item) => {
        const label = item.label.trim();
        if (!label || get().watchlist.some((w) => w.kind === item.kind && w.label.toLowerCase() === label.toLowerCase())) return;
        set((s) => ({ watchlist: [{ ...item, label, id: rid() }, ...s.watchlist], ...touch(s, 'watchlist') }));
      },
      removeWatch: (id) => set((s) => ({ watchlist: s.watchlist.filter((w) => w.id !== id), ...touch(s, 'watchlist') })),
      pushQuery: (q) => set((s) => ({ recentQueries: [q, ...s.recentQueries.filter((x) => x !== q)].slice(0, 6) })),
      markUsed: (o) => {
        if (get().used.some((u) => u.offerId === o.id)) return;
        const saved = o.originalPrice != null && o.price != null ? Math.max(0, o.originalPrice - o.price) : 0;
        set((s) => ({ used: [{ offerId: o.id, title: o.title, saved, currencyCode: o.currencyCode, at: now() }, ...s.used], ...touch(s, 'used') }));
      },
      toggleCard: (name) =>
        set((s) => ({ cards: s.cards.includes(name) ? s.cards.filter((x) => x !== name) : [...s.cards, name].slice(-20), ...touch(s, 'prefs') })),
      setExpiryReminders: (expiryReminders) => set((s) => ({ expiryReminders, ...touch(s, 'prefs') })),
      setVote: (offerId, vote) =>
        set((s) => {
          // Keep the most recent 500 answers.
          const entries = Object.entries({ ...s.votes, [offerId]: vote });
          return { votes: Object.fromEntries(entries.slice(-500)) };
        }),
      setAccount: (account) => set(account ? { account } : { account: null, dirty: [], remoteAt: {}, base: {}, lastSyncedAt: null }),
      applyRemote: (data, opts) =>
        set((s) => {
          const meta: SyncMeta = { changedAt: s.changedAt, dirty: s.dirty, remoteAt: s.remoteAt, base: s.base };
          const patch: Partial<State> = {};
          const changedAt = { ...s.changedAt };
          const remoteAt = { ...s.remoteAt };
          const base = { ...s.base };
          let dirty = s.dirty;
          const stamp = now();

          for (const f of SYNC_FIELDS) {
            const at = data.changedAt[f];
            const d = decide(f, meta, at, opts?.force);
            if (d === 'keep') {
              if (at) remoteAt[f] = at;
              continue;
            }
            remoteAt[f] = at;
            if (d === 'adopt') {
              changedAt[f] = at;
              dirty = dirty.filter((x) => x !== f);
            } else {
              // Both phones changed this list: keep both sides' edits and send the result back.
              changedAt[f] = stamp;
            }
            // Lists are always combined with what was last synced, so items only this phone
            // has (over the Basic limit, say) survive the account's copy arriving.
            const adopt = d === 'adopt';
            if (f === 'watchlist') {
              patch.watchlist = threeWay('watchlist', s.base.watchlist ?? [], s.watchlist, data.watchlist);
              if (adopt) base.watchlist = keysOf('watchlist', data.watchlist);
            } else if (f === 'saved') {
              const local = Object.values(s.saved).map(({ offer, savedAt }) => ({ offer, savedAt }));
              const next = threeWay('saved', s.base.saved ?? [], local, data.saved);
              // Keep this phone's scheduled reminders for deals it already had.
              patch.saved = Object.fromEntries(next.map((x) => [x.offer.id, { ...x, reminderId: s.saved[x.offer.id]?.reminderId }]));
              if (adopt) base.saved = keysOf('saved', data.saved);
            } else if (f === 'used') {
              patch.used = threeWay('used', s.base.used ?? [], s.used, data.used);
              if (adopt) base.used = keysOf('used', data.used);
            } else if (data.prefs) {
              patch.radiusKm = data.prefs.radiusKm;
              patch.interests = data.prefs.interests;
              patch.expiryReminders = data.prefs.expiryReminders;
              patch.cards = data.prefs.cards ?? s.cards;
            }
          }
          return { ...patch, changedAt, remoteAt, base, dirty, lastSyncedAt: stamp };
        }),
      markPushed: (sent, accepted) =>
        set((s) => {
          const remoteAt = { ...s.remoteAt };
          const base = { ...s.base };
          for (const f of accepted) {
            remoteAt[f] = sent.changedAt[f];
            if (f !== 'prefs') base[f] = sent.keys[f] ?? [];
          }
          return {
            remoteAt,
            base,
            // A field edited again while the request was in flight stays dirty.
            dirty: s.dirty.filter((f) => !accepted.includes(f) || s.changedAt[f] !== sent.changedAt[f]),
            lastSyncedAt: now(),
          };
        }),
    }),
    {
      name: 'pinch-app',
      storage: createJSONStorage(() => AsyncStorage),
      version: 4,
      migrate: (old) => {
        const state = { cards: [], votes: {}, plan: null, changedAt: {}, dirty: [], remoteAt: {}, base: {}, account: null, lastSyncedAt: null, ...(old as object) } as unknown as State;
        state.location ??= DEFAULT_AREA;
        // Accounts from before Supabase have no session any more.
        if (state.account && !state.account.authId) state.account = null;
        return state;
      },
    },
  ),
);

export const useIsSaved = (id: string) => useApp((s) => !!s.saved[id]);
