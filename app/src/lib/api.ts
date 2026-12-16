import Constants from 'expo-constants';
import type { Alert, Category, Geo, Intent, Offer, WatchItem } from './types';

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

async function request<T>(path: string, init?: RequestInit & { timeoutMs?: number }): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), init?.timeoutMs ?? 90_000);
  try {
    const res = await fetch(`${API_URL}${path}`, {
      ...init,
      signal: ctrl.signal,
      headers: { 'content-type': 'application/json', ...(init?.headers ?? {}) },
    });
    if (!res.ok) throw new Error(`Request failed (${res.status})`);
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
};
