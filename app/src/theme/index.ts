import { useColorScheme } from 'react-native';
import type { Category, SourceType } from '@/lib/types';

const shared = {
  accent: '#FF3D71',
  accent2: '#7C5CFF',
  savings: '#12B886',
  warning: '#FF9F1C',
};

export const palette = {
  light: {
    ...shared,
    text: '#0E0E16',
    textSecondary: 'rgba(14,14,22,0.62)',
    textTertiary: 'rgba(14,14,22,0.42)',
    background: '#F4F1FF',
    card: 'rgba(255,255,255,0.55)',
    stroke: 'rgba(255,255,255,0.75)',
    hairline: 'rgba(14,14,22,0.08)',
    blobs: ['#FFB3C7', '#B9A8FF', '#9DE7D7', '#FFD8A8'],
  },
  dark: {
    ...shared,
    text: '#FFFFFF',
    textSecondary: 'rgba(255,255,255,0.7)',
    textTertiary: 'rgba(255,255,255,0.45)',
    background: '#0B0A14',
    card: 'rgba(30,28,48,0.55)',
    stroke: 'rgba(255,255,255,0.14)',
    hairline: 'rgba(255,255,255,0.1)',
    blobs: ['#7A1F4B', '#3B2A8F', '#0F5E58', '#7A4A12'],
  },
};

export type Palette = typeof palette.light;

export function useTheme() {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  return { ...palette[scheme], scheme } as Palette & { scheme: 'light' | 'dark' };
}

export const radius = { sm: 12, md: 18, lg: 26, xl: 34, pill: 999 };
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 };

export const type = {
  hero: { fontSize: 34, fontWeight: '800' as const, letterSpacing: -0.8 },
  title: { fontSize: 22, fontWeight: '700' as const, letterSpacing: -0.4 },
  headline: { fontSize: 17, fontWeight: '600' as const, letterSpacing: -0.2 },
  body: { fontSize: 15, fontWeight: '400' as const },
  caption: { fontSize: 12, fontWeight: '500' as const },
  badge: { fontSize: 13, fontWeight: '800' as const, letterSpacing: 0.2 },
};

export const categoryMeta: Record<Category, { label: string; emoji: string; colors: [string, string]; sf: string; md: string }> = {
  restaurants: { label: 'Food', emoji: '🍔', colors: ['#FF6B6B', '#FF3D71'], sf: 'fork.knife', md: 'restaurant' },
  groceries: { label: 'Groceries', emoji: '🛒', colors: ['#20C997', '#12B886'], sf: 'cart.fill', md: 'shopping_cart' },
  cafes: { label: 'Cafés', emoji: '☕️', colors: ['#C08457', '#8B5E3C'], sf: 'cup.and.saucer.fill', md: 'local_cafe' },
  fashion: { label: 'Fashion', emoji: '👟', colors: ['#B197FC', '#7C5CFF'], sf: 'tshirt.fill', md: 'checkroom' },
  electronics: { label: 'Tech', emoji: '🎧', colors: ['#4DABF7', '#1C7ED6'], sf: 'headphones', md: 'devices' },
  beauty: { label: 'Beauty', emoji: '💄', colors: ['#F783AC', '#E64980'], sf: 'sparkles', md: 'spa' },
  pharmacy: { label: 'Pharmacy', emoji: '💊', colors: ['#63E6BE', '#0CA678'], sf: 'cross.case.fill', md: 'local_pharmacy' },
  fuel: { label: 'Fuel', emoji: '⛽️', colors: ['#FFA94D', '#F76707'], sf: 'fuelpump.fill', md: 'local_gas_station' },
  entertainment: { label: 'Fun', emoji: '🎬', colors: ['#9775FA', '#5F3DC4'], sf: 'film.fill', md: 'movie' },
  home: { label: 'Home', emoji: '🛋️', colors: ['#74C0FC', '#339AF0'], sf: 'sofa.fill', md: 'chair' },
  travel: { label: 'Travel', emoji: '✈️', colors: ['#66D9E8', '#1098AD'], sf: 'airplane', md: 'flight' },
  other: { label: 'Other', emoji: '🏷️', colors: ['#ADB5BD', '#495057'], sf: 'tag.fill', md: 'sell' },
};

export const sourceMeta: Record<SourceType, { label: string; color: string }> = {
  website: { label: 'Website', color: '#4DABF7' },
  instagram: { label: 'Instagram', color: '#E1306C' },
  facebook: { label: 'Facebook', color: '#1877F2' },
  tiktok: { label: 'TikTok', color: '#25F4EE' },
  x: { label: 'X', color: '#8E8E93' },
  deal_site: { label: 'Deal site', color: '#FF9F1C' },
  flyer: { label: 'Flyer', color: '#12B886' },
  app: { label: 'App', color: '#7C5CFF' },
  other: { label: 'Web', color: '#868E96' },
};
