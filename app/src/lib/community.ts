import type { Community } from './types';

/** Same rules as the server: two "ended" answers with no confirmation since means it's over. */
export function endedByCommunity(c: Community | null | undefined): boolean {
  if (!c || c.ended < 2 || !c.lastEndedAt) return false;
  return !c.lastValidAt || c.lastEndedAt > c.lastValidAt;
}

/** Someone confirmed it in the last two days, and nobody has said it ended since. */
export function confirmedRecently(c: Community | null | undefined, now = Date.now()): boolean {
  if (!c?.lastValidAt) return false;
  if (c.lastEndedAt && c.lastEndedAt > c.lastValidAt) return false;
  return now - Date.parse(c.lastValidAt) < 48 * 3_600_000;
}
