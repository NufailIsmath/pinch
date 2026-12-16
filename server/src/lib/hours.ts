/**
 * Opening hours: 7 entries, Monday first. Each is "closed" or one or more
 * "HH:MM-HH:MM" ranges joined by commas ("11:00-15:00,18:00-23:00").
 * A range may run past midnight ("18:00-02:00"); "00:00-24:00" is open all day.
 */
export type Hours = string[];

const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;

/** "9", "9:30", "9pm", "21.30", "12am" -> "HH:MM" */
function time(raw: string): string | null {
  const m = raw.trim().toLowerCase().match(/^(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?$/);
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2] ?? 0);
  const ap = m[3]?.[0];
  if (ap) {
    if (h < 1 || h > 12) return null;
    h = (h % 12) + (ap === "p" ? 12 : 0);
  }
  if (h > 24 || min > 59 || (h === 24 && min > 0)) return null;
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}

function day(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.trim().toLowerCase();
  if (!s || /^(closed|close|off|shut)$/.test(s)) return "closed";
  if (/24\s*h|24\/7|open 24|all day/.test(s)) return "00:00-24:00";
  const ranges: string[] = [];
  for (const part of s.split(/[,;&]| and /)) {
    const [a, b] = part.split(/\s*(?:-|–|—|to)\s*/);
    const from = a ? time(a) : null;
    const to = b ? time(b) : null;
    if (!from || !to || from === to) return null;
    ranges.push(`${from}-${to === "00:00" ? "24:00" : to}`);
  }
  return ranges.length ? ranges.join(",") : null;
}

/** Accepts the model's or a source's hours; returns clean hours or null when unsure. */
export function normaliseHours(input: unknown): Hours | null {
  if (!Array.isArray(input) || input.length !== 7) return null;
  const out = input.map(day);
  if (out.some((d) => d == null)) return null;
  // Every day closed means we don't actually know.
  return out.every((d) => d === "closed") ? null : (out as Hours);
}

/** Facebook Page `hours`: { mon_1_open: "09:00", mon_1_close: "21:00", ... } */
export function fromFacebookHours(raw: Record<string, string> | undefined | null): Hours | null {
  if (!raw || typeof raw !== "object") return null;
  const days = DAYS.map((d) => {
    const ranges: string[] = [];
    for (const n of [1, 2, 3]) {
      const open = raw[`${d}_${n}_open`];
      const close = raw[`${d}_${n}_close`];
      if (open && close) ranges.push(`${open}-${close}`);
    }
    return ranges.length ? ranges.join(",") : "closed";
  });
  return normaliseHours(days);
}
