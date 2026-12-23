import Constants from 'expo-constants';
import { currentToken } from './session';
import type { Account, AccountData, Alert, AuthProvider, Category, Community, Geo, Intent, Offer, ReportReason, SyncField, Vote, WatchItem } from './types';

/**
 * API base URL. Set EXPO_PUBLIC_API_URL for production; in development we
 * default to the machine running Metro, port 8787.
 */
function resolveBaseUrl() {
  const env = process.env.EXPO_PUBLIC_API_URL;
  if (env) return env.replace(/\/$/, '');
  const host = Constants.expoConfig?.hostUri?.split(':')[0];
  return `http://${host ?? 'localhost'}:8787`;
}
export const API_URL = resolveBaseUrl();

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function request<T>(path: string, init?: RequestInit & { timeoutMs?: number }): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), init?.timeoutMs ?? 90_000);
  try {
    const res = await fetch(`${API_URL}${path}`, {
      ...init,
      signal: ctrl.signal,
      headers: {
        'content-type': 'application/json',
        ...(currentToken() ? { authorization: `Bearer ${currentToken()}` } : {}),
        ...(init?.headers ?? {}),
      },
    });
    if (!res.ok) {
      const msg = await res.json().then((b: { error?: string }) => b.error).catch(() => undefined);
      throw new ApiError(res.status, msg ?? `Request failed (${res.status})`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

const geoQuery = (g: Geo) =>
  Object.entries({ lat: g.lat, lng: g.lng, city: g.city, region: g.region, country: g.country, countryCode: g.countryCode, currency: g.currency, timezone: g.timezone })
    .filter(([, v]) => v != null && v !== '')
    .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`)
    .join('&');

export const api = {
  feed: (geo: Geo, categories: Category[], radiusKm: number) =>
    request<{ offers: Offer[]; updatedAt: string }>(
      `/v1/feed?${geoQuery(geo)}&radiusKm=${radiusKm}&categories=${categories.join(',')}`,
    ),

  ask: (text: string, location: Geo, radiusKm: number) =>
    request<{ reply: string; intent: Intent; offers: Offer[] }>('/v1/assistant', {
      method: 'POST',
      body: JSON.stringify({ text, location, radiusKm }),
      timeoutMs: 180_000,
    }),

  offer: (id: string) => request<Offer>(`/v1/offers/${id}`),

  registerDevice: (id: string, body: { pushToken?: string | null; location?: Geo | null; radiusKm?: number; interests?: Category[] }) =>
    request<{ id: string }>(`/v1/devices/${id}`, { method: 'PUT', body: JSON.stringify(body) }),

  setWatchlist: (id: string, items: WatchItem[]) =>
    request<WatchItem[]>(`/v1/devices/${id}/watchlist`, { method: 'PUT', body: JSON.stringify(items) }),

  alerts: (id: string) => request<Alert[]>(`/v1/devices/${id}/alerts`),
  markAlertsRead: (id: string) => request<{ ok: true }>(`/v1/devices/${id}/alerts/read`, { method: 'POST' }),

  /** "Still on?" answer for a deal. */
  feedback: (offerId: string, vote: Vote, deviceId: string) =>
    request<{ community: Community | null; ended: boolean }>(`/v1/offers/${offerId}/feedback`, {
      method: 'POST',
      body: JSON.stringify({ vote, deviceId }),
      timeoutMs: 15_000,
    }),
  /** For shops' totals. Fire and forget: it must never get in the shopper's way. */
  track: (offerId: string, kind: 'view' | 'save' | 'directions', deviceId: string) =>
    void request<{ ok: true }>(`/v1/offers/${offerId}/event`, { method: 'POST', body: JSON.stringify({ kind, deviceId }) }).catch(() => {}),
  report: (offerId: string, reason: ReportReason, deviceId: string) =>
    request<{ ok: true }>(`/v1/offers/${offerId}/report`, { method: 'POST', body: JSON.stringify({ reason, deviceId }), timeoutMs: 15_000 }),
  /** A public link with a rich preview (WhatsApp, iMessage…) plus ready-made message text. */
  shareLink: (offerId: string) => request<{ url: string; text: string }>(`/v1/offers/${offerId}/share`, { method: 'POST', timeoutMs: 10_000 }),

  /* Accounts */
  authConfig: () => request<{ apple: boolean; google: boolean }>('/v1/auth/config', { timeoutMs: 10_000 }),
  nonce: () => request<{ nonce: string }>('/v1/auth/nonce', { timeoutMs: 15_000 }),
  signIn: (provider: AuthProvider, body: { idToken: string; nonce?: string; name?: string | null; authorizationCode?: string | null }) =>
    request<{ token: string; user: Account & { data: AccountData }; isNew: boolean }>(`/v1/auth/${provider}`, {
      method: 'POST',
      body: JSON.stringify(body),
      timeoutMs: 30_000,
    }),
  signOut: () => request<{ ok: true }>('/v1/auth/signout', { method: 'POST', timeoutMs: 10_000 }),
  me: () => request<Account & { data: AccountData }>('/v1/me', { timeoutMs: 20_000 }),
  deleteAccount: () => request<{ ok: true }>('/v1/me', { method: 'DELETE', timeoutMs: 20_000 }),
  /** First sign-in on this phone: combine its data with the account's. */
  merge: (data: Omit<AccountData, 'changedAt'>) =>
    request<AccountData>('/v1/me/merge', { method: 'POST', body: JSON.stringify(data), timeoutMs: 30_000 }),
  /** Push changed fields; the reply is the account's data after last-writer-wins. */
  push: (data: Partial<Omit<AccountData, 'changedAt'>> & { changedAt: Partial<Record<SyncField, string>> }) =>
    request<AccountData & { accepted: SyncField[] }>('/v1/me/data', { method: 'PUT', body: JSON.stringify(data), timeoutMs: 30_000 }),
};
