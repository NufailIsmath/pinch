import { Image } from 'expo-image';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import type { Offer } from '@/lib/types';
import { categoryMeta, useTheme } from '@/theme';
import { Icon } from './icon';
import { Text } from './text';

type Props = {
  offer: Offer;
  style?: StyleProp<ViewStyle>;
  iconSize?: number;
  /** Large surfaces with no photo show the deal itself as the visual. */
  dealSize?: number;
};

/** Real photo from the source when available; otherwise typography or a quiet glyph. Never illustrations. */
export function OfferArt({ offer, style, iconSize = 24, dealSize }: Props) {
  const t = useTheme();
  const meta = categoryMeta[offer.category];
  if (offer.imageUrl) {
    return (
      <View style={[{ overflow: 'hidden', backgroundColor: t.fill }, style]}>
        <Image source={{ uri: offer.imageUrl }} style={{ flex: 1 }} contentFit="cover" transition={200} />
      </View>
    );
  }
  if (dealSize) {
    const len = offer.discountText.length;
    const size = Math.round(dealSize * (len > 12 ? 0.55 : len > 8 ? 0.72 : 1));
    return (
      <View style={[{ overflow: 'hidden', backgroundColor: t.surface, padding: 18, justifyContent: 'space-between' }, style]}>
        <Icon ios={meta.sf} android={meta.md} size={20} color={t.textTertiary} />
        <Text tone="accent" numberOfLines={2} adjustsFontSizeToFit style={{ fontSize: size, lineHeight: size * 1.05, fontWeight: '800', letterSpacing: -size * 0.03 }}>
          {offer.discountText}
        </Text>
      </View>
    );
  }
  return (
    <View style={[{ overflow: 'hidden', backgroundColor: t.surface, alignItems: 'center', justifyContent: 'center' }, style]}>
      <Icon ios={meta.sf} android={meta.md} size={iconSize} color={t.textTertiary} weight="regular" />
    </View>
  );
}
