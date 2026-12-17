import type { AccountData, Saved, SyncField, Used, WatchItem } from './types';

/**
 * How a phone combines its copy of the synced lists with the account's.
 *
 * Each list remembers which items it had when it last matched the server ("base").
 * When both sides changed since then, nothing is lost: we take the server's list,
 * drop what this phone removed, and add what this phone added. Preferences are a
 * single value, so the newer edit wins.
 */

export type ListField = Exclude<SyncField, 'prefs'>;
export const LIST_FIELDS: ListField[] = ['watchlist', 'saved', 'used'];

export const itemKey = {
  watchlist: (w: WatchItem) => `${w.kind}|${w.label.trim().toLowerCase()}`,
  saved: (s: Pick<Saved, 'offer'>) => s.offer.id,
  used: (u: Used) => u.offerId,
} as const;

type Item<F extends ListField> = AccountData[F][number];
const keyOf = <F extends ListField>(f: F, v: Item<F>) => (itemKey[f] as (x: Item<F>) => string)(v);

export const keysOf = <F extends ListField>(f: F, list: Item<F>[]) => list.map((v) => keyOf(f, v));

export function threeWay<F extends ListField>(f: F, base: string[], local: Item<F>[], remote: Item<F>[]): Item<F>[] {
  const b = new Set(base);
  const localKeys = new Set(keysOf(f, local));
  const removedHere = new Set(base.filter((k) => !localKeys.has(k)));
  const remoteKeys = new Set(keysOf(f, remote));
  const addedHere = local.filter((v) => !b.has(keyOf(f, v)) && !remoteKeys.has(keyOf(f, v)));
  return [...addedHere, ...remote.filter((v) => !removedHere.has(keyOf(f, v)))];
}

export type SyncMeta = {
  changedAt: Partial<Record<SyncField, string>>;
  dirty: SyncField[];
  /** The server's changedAt for each field when this phone last matched it. */
  remoteAt: Partial<Record<SyncField, string>>;
  /** Item keys of each list when this phone last matched the server. */
  base: Partial<Record<ListField, string[]>>;
};

export type Decision = 'adopt' | 'merge' | 'keep';

/** What to do with one field the server sent back. */
export function decide(f: SyncField, meta: SyncMeta, remoteChangedAt: string | undefined, force = false): Decision {
  if (!remoteChangedAt) return 'keep';
  if (force) return 'adopt';
  const remoteMoved = remoteChangedAt !== meta.remoteAt[f];
  if (!remoteMoved) return 'keep';
  if (!meta.dirty.includes(f)) return 'adopt';
  if (f === 'prefs') {
    const local = meta.changedAt.prefs;
    return local && local >= remoteChangedAt ? 'keep' : 'adopt';
  }
  return 'merge';
}
