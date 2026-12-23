import { locale, tr } from '@/lib/i18n';
import { useApp } from '@/store/app';
import { currencyForCountry, deviceRegion } from './currency';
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
  if (d < 0) return tr('Expired');
  if (d === 0) return tr('Ends today');
  if (d === 1) return tr('Ends tomorrow');
  if (d <= 7) return tr('{n} days left', { n: d });
  return tr('Until {date}', { date: new Date(`${o.validUntil}T12:00:00`).toLocaleDateString(locale(), { month: 'short', day: 'numeric' }) });
}

/** Currency where the user is right now (falls back to the phone's region). */
export function localCurrency(): string {
  return useApp.getState().location?.currency ?? currencyForCountry(deviceRegion()) ?? 'USD';
}

export function money(v: number | null, currency?: string | null) {
  if (v == null) return null;
  const code = currency || localCurrency();
  const whole = Number.isInteger(v) || v >= 1000;
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency: code,
      currencyDisplay: 'narrowSymbol',
      minimumFractionDigits: whole ? 0 : 2,
      maximumFractionDigits: whole ? 0 : 2,
    }).format(v);
  } catch {
    return `${code} ${whole ? Math.round(v).toLocaleString() : v.toFixed(2)}`;
  }
}

export const distance = (km: number | null) =>
  km == null ? null : km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1)} km`;

export function timeAgo(iso: string) {
  const s = Math.max(1, Math.round((Date.now() - Date.parse(iso)) / 1000));
  if (s < 60) return tr('just now');
  const m = Math.round(s / 60);
  if (m < 60) return tr('{n}m ago', { n: m });
  const h = Math.round(m / 60);
  if (h < 24) return tr('{n}h ago', { n: h });
  return tr('{n}d ago', { n: Math.round(h / 24) });
}

export function greeting() {
  const h = new Date().getHours();
  if (h < 5) return tr('Late-night deals');
  if (h < 12) return tr('Good morning');
  if (h < 17) return tr('Good afternoon');
  return tr('Good evening');
}
