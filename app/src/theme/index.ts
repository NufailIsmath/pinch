import type { AndroidSymbol, SFSymbol } from 'expo-symbols';
import { useColorScheme } from 'react-native';
import type { Category, SourceType } from '@/lib/types';

/**
 * Three colours, nothing else:
 *  - ink     (primary)   text, icons, filled controls
 *  - canvas  (primary)   backgrounds; surfaces are just low-opacity ink on canvas
 *  - accent  (secondary) reserved for deals: discount badges, urgency, live/saved state
 */
const ACCENT = '#FF5A1F';

const ink = (hex: string, a: number) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};

const make = (inkHex: string, canvasHex: string) => ({
  ink: inkHex,
  canvas: canvasHex,
  accent: ACCENT,
  accentSoft: ink(ACCENT, 0.12),
  text: inkHex,
  textSecondary: ink(inkHex, 0.6),
  textTertiary: ink(inkHex, 0.38),
  background: canvasHex,
  surface: ink(inkHex, 0.045),
  fill: ink(inkHex, 0.08),
  hairline: ink(inkHex, 0.08),
  /** Glass fallback tint (non-iOS 26). */
  glass: ink(canvasHex, 0.88),
  glassStroke: ink(inkHex, 0.08),
});

export const palette = {
  light: make('#111111', '#FFFFFF'),
  dark: make('#FFFFFF', '#000000'),
};

export type Palette = ReturnType<typeof make>;

export function useTheme() {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  return { ...palette[scheme], scheme } as Palette & { scheme: 'light' | 'dark' };
}

export const radius = { sm: 10, md: 14, lg: 20, xl: 28, pill: 999 };
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 };

export const type = {
  hero: { fontSize: 34, fontWeight: '700' as const, letterSpacing: -0.9 },
  title: { fontSize: 22, fontWeight: '700' as const, letterSpacing: -0.5 },
  headline: { fontSize: 16, fontWeight: '600' as const, letterSpacing: -0.2 },
  body: { fontSize: 15, fontWeight: '400' as const, letterSpacing: -0.1 },
  caption: { fontSize: 13, fontWeight: '500' as const },
  badge: { fontSize: 12, fontWeight: '700' as const, letterSpacing: 0.3 },
  overline: { fontSize: 12, fontWeight: '600' as const, letterSpacing: 0.6, textTransform: 'uppercase' as const },
};

type Glyph = { sf: SFSymbol; md: AndroidSymbol };

export const categoryMeta: Record<Category, { label: string } & Glyph> = {
  restaurants: { label: 'Food', sf: 'fork.knife', md: 'restaurant' },
  groceries: { label: 'Groceries', sf: 'basket', md: 'shopping_basket' },
  cafes: { label: 'Cafés', sf: 'cup.and.saucer', md: 'local_cafe' },
  fashion: { label: 'Fashion', sf: 'tshirt', md: 'checkroom' },
  electronics: { label: 'Tech', sf: 'headphones', md: 'headphones' },
  beauty: { label: 'Beauty', sf: 'sparkles', md: 'spa' },
  pharmacy: { label: 'Pharmacy', sf: 'cross.case', md: 'local_pharmacy' },
  fuel: { label: 'Fuel', sf: 'fuelpump', md: 'local_gas_station' },
  entertainment: { label: 'Going out', sf: 'ticket', md: 'confirmation_number' },
  home: { label: 'Home', sf: 'sofa', md: 'chair' },
  travel: { label: 'Travel', sf: 'airplane', md: 'flight' },
  other: { label: 'Other', sf: 'tag', md: 'sell' },
};

export const sourceLabel: Record<SourceType, string> = {
  website: 'Website',
  instagram: 'Instagram',
  facebook: 'Facebook',
  tiktok: 'TikTok',
  x: 'X',
  deal_site: 'Deal site',
  flyer: 'Flyer',
  app: 'App',
  other: 'Web',
};
