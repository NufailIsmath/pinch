import { tr } from '@/lib/i18n';
/**
 * Opening hours from the API: 7 entries, Monday first, each "closed" or
 * "HH:MM-HH:MM" ranges joined by commas. Ranges can run past midnight.
 */

const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

type Range = [open: number, close: number]; // minutes from that day's midnight; close may exceed 1440

const mins = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

function ranges(day: string | undefined): Range[] {
  if (!day || day === 'closed') return [];
  return day.split(',').map((r) => {
    const [a, b] = r.split('-');
    const open = mins(a);
    let close = mins(b);
    if (close <= open) close += 1440; // past midnight
    return [open, close] as Range;
  });
}

/** Monday = 0 … Sunday = 6 */
const mondayIndex = (d: Date) => (d.getDay() + 6) % 7;

const clock = (m: number) => {
  const t = ((m % 1440) + 1440) % 1440;
  if (t === 0 && m > 0) return tr('midnight');
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
};

export type OpenStatus = {
  open: boolean;
  /** Open, but closing within the hour. */
  closingSoon: boolean;
  /** "Open 24 hours", "Open until 22:00", "Closed · opens 09:00", "Closed · opens Mon 09:00" */
  label: string;
};

export function openStatus(hours: string[] | null | undefined, now = new Date()): OpenStatus | null {
  if (!hours || hours.length !== 7) return null;
  const today = mondayIndex(now);
  const t = now.getHours() * 60 + now.getMinutes();

  // Today's ranges, plus yesterday's that run past midnight into today.
  const live: Range[] = [
    ...ranges(hours[today]),
    ...ranges(hours[(today + 6) % 7]).filter(([, c]) => c > 1440).map(([o, c]) => [o - 1440, c - 1440] as Range),
  ];
  const current = live.find(([o, c]) => t >= o && t < c);
  if (current) {
    if (current[0] <= 0 && current[1] >= 1440 && hours.every((h) => h === '00:00-24:00')) {
      return { open: true, closingSoon: false, label: tr('Open 24 hours') };
    }
    const left = current[1] - t;
    return { open: true, closingSoon: left <= 60, label: left <= 60 ? tr('Closes in {n} min', { n: left }) : tr('Open until {time}', { time: clock(current[1]) }) };
  }

  // Next opening: later today, then the following days.
  for (let d = 0; d < 7; d++) {
    const idx = (today + d) % 7;
    const next = ranges(hours[idx])
      .map(([o]) => o)
      .filter((o) => d > 0 || o > t)
      .sort((a, b) => a - b)[0];
    if (next != null) {
      const when = d === 0 ? '' : d === 1 ? `${tr('tomorrow')} ` : `${tr(SHORT[idx])} `;
      return { open: false, closingSoon: false, label: tr('Closed · opens {when}', { when: `${when}${clock(next)}` }) };
    }
  }
  return { open: false, closingSoon: false, label: tr('Closed') };
}

/** Rows for the weekly table, Monday first, with today flagged. */
export function weekRows(hours: string[], now = new Date()) {
  const today = mondayIndex(now);
  return hours.map((h, i) => ({
    day: tr(DAY_NAMES[i]),
    today: i === today,
    text: h === 'closed' ? tr('Closed') : h === '00:00-24:00' ? tr('Open 24 hours') : h.split(',').map((r) => r.split('-').map((x) => (x === '24:00' ? tr('midnight') : x)).join(' – ')).join(', '),
  }));
}
