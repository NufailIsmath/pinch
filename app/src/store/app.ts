import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { Category, Geo, Offer, WatchItem } from '@/lib/types';

const rid = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

type Saved = { offer: Offer; savedAt: string; reminderId?: string };
type Used = { offerId: string; title: string; saved: number; currency: string | null; at: string };

type State = {
  deviceId: string;
  onboarded: boolean;
  radiusKm: number;
  interests: Category[];
  location: Geo | null;
  saved: Record<string, Saved>;
  watchlist: WatchItem[];
  recentQueries: string[];
  used: Used[];
  expiryReminders: boolean;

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
};

export const useApp = create<State>()(
  persist(
    (set, get) => ({
      deviceId: rid(),
      onboarded: false,
      radiusKm: 5,
      interests: ['restaurants', 'groceries', 'cafes'],
      location: null,
      saved: {},
      watchlist: [],
      recentQueries: [],
      used: [],
      expiryReminders: true,

      completeOnboarding: (interests) => set({ onboarded: true, interests: interests.length ? interests : get().interests }),
      setRadius: (radiusKm) => set({ radiusKm }),
      toggleInterest: (c) =>
        set((s) => ({ interests: s.interests.includes(c) ? s.interests.filter((x) => x !== c) : [...s.interests, c] })),
      setLocation: (location) => set({ location }),
      toggleSaved: (o) => {
        const exists = !!get().saved[o.id];
        set((s) => {
          const saved = { ...s.saved };
          if (exists) delete saved[o.id];
          else saved[o.id] = { offer: o, savedAt: new Date().toISOString() };
          return { saved };
        });
        return !exists;
      },
      setReminderId: (offerId, reminderId) =>
        set((s) => (s.saved[offerId] ? { saved: { ...s.saved, [offerId]: { ...s.saved[offerId], reminderId } } } : s)),
      addWatch: (item) => {
        const label = item.label.trim();
        if (!label || get().watchlist.some((w) => w.kind === item.kind && w.label.toLowerCase() === label.toLowerCase())) return;
        set((s) => ({ watchlist: [{ ...item, label, id: rid() }, ...s.watchlist] }));
      },
      removeWatch: (id) => set((s) => ({ watchlist: s.watchlist.filter((w) => w.id !== id) })),
      pushQuery: (q) => set((s) => ({ recentQueries: [q, ...s.recentQueries.filter((x) => x !== q)].slice(0, 6) })),
      markUsed: (o) => {
        if (get().used.some((u) => u.offerId === o.id)) return;
        const saved = o.originalPrice != null && o.price != null ? Math.max(0, o.originalPrice - o.price) : 0;
        set((s) => ({ used: [{ offerId: o.id, title: o.title, saved, currency: o.currency, at: new Date().toISOString() }, ...s.used] }));
      },
      setExpiryReminders: (expiryReminders) => set({ expiryReminders }),
    }),
    { name: 'pinch-app', storage: createJSONStorage(() => AsyncStorage), version: 1 },
  ),
);

export const useIsSaved = (id: string) => useApp((s) => !!s.saved[id]);
