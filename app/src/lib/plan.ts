import { router } from 'expo-router';
import { api } from './api';
import { useApp } from '@/store/app';

/**
 * What the Basic plan stops short of. The server enforces it too; these checks
 * show the paywall before the shopper runs into it.
 */
export type Plan = {
  billing: boolean;
  pro: boolean;
  limits: { aiSearchesPerDay: number; savedDeals: number; watches: number } | null;
  searchesLeft: number | null;
};

export type ProReason = 'search' | 'saved' | 'watch' | 'cards';

export async function refreshPlan() {
  const plan = await api.plan(useApp.getState().deviceId).catch(() => null);
  if (plan) useApp.getState().setPlan(plan);
  return plan;
}

export const showPro = (why?: ProReason) => router.push({ pathname: '/pro', params: why ? { why } : {} });

/** True if there's room for one more; otherwise the paywall opens. */
export function roomFor(kind: 'saved' | 'watch'): boolean {
  const s = useApp.getState();
  const limits = s.plan?.limits;
  if (!limits) return true;
  const full = kind === 'saved' ? Object.keys(s.saved).length >= limits.savedDeals : s.watchlist.length >= limits.watches;
  if (full) showPro(kind);
  return !full;
}

export function watch(item: Parameters<ReturnType<typeof useApp.getState>['addWatch']>[0]): boolean {
  const s = useApp.getState();
  const label = item.label.trim().toLowerCase();
  if (s.watchlist.some((w) => w.kind === item.kind && w.label.toLowerCase() === label)) return true;
  if (!roomFor('watch')) return false;
  s.addWatch(item);
  return true;
}
