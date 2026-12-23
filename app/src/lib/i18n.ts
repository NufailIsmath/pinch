import { useApp } from '@/store/app';
import { STRINGS } from './strings';

/**
 * The app's words in the chosen language. `{name}` placeholders are filled from `vars`.
 * Reads the setting directly: the root layout remounts the screens when it changes.
 */
export function tr(english: string, vars?: Record<string, string | number>): string {
  const lang = useApp.getState().lang;
  const text = (lang === 'en' ? null : STRINGS[english]?.[lang === 'si' ? 0 : 1]) ?? english;
  return vars ? text.replace(/\{(\w+)\}/g, (m, k: string) => String(vars[k] ?? m)) : text;
}

/** For dates and numbers. Undefined leaves them to the phone's own setting. */
export function locale(): string | undefined {
  const lang = useApp.getState().lang;
  return lang === 'en' ? undefined : `${lang}-LK`;
}
