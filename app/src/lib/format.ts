import type { Offer } from './types';

export function daysLeft(o: Pick<Offer, 'validUntil'>): number | null {
  if (!o.validUntil) return null;
  const end = Date.parse(`${o.validUntil}T23:59:59`);
  if (Number.isNaN(end)) return null;
  return Math.floor((end - Date.now()) / 86_400_000);
}

export function expiryLabel(o: Pick<Offer, 'validUntil'>): string | null {
  const d = daysLeft(o);
  if (d == null) return null;
  if (d < 0) return 'Expired';
  if (d === 0) return 'Ends today';
  if (d === 1) return 'Ends tomorrow';
  if (d <= 7) return `${d} days left`;
  return `Until ${new Date(`${o.validUntil}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
}

export function money(v: number | null, currency: string | null) {
  if (v == null) return null;
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency: currency ?? 'USD', maximumFractionDigits: 2 }).format(v);
  } catch {
    return `${currency ?? ''} ${v.toFixed(2)}`.trim();
  }
}

export const distance = (km: number | null) =>
  km == null ? null : km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1)} km`;

export function timeAgo(iso: string) {
  const s = Math.max(1, Math.round((Date.now() - Date.parse(iso)) / 1000));
  if (s < 60) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.round(h / 24)}d ago`;
}

export function greeting() {
  const h = new Date().getHours();
  if (h < 5) return 'Late-night deals';
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}
