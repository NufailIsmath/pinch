import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import type { Offer } from '@/lib/types';
import { categoryMeta } from '@/theme';

/** Offer image if the source had one, else a vivid category gradient with a big emoji. */
export function OfferArt({ offer, style, emojiSize = 56 }: { offer: Offer; style?: StyleProp<ViewStyle>; emojiSize?: number }) {
  const meta = categoryMeta[offer.category];
  return (
    <View style={[{ overflow: 'hidden' }, style]}>
      <LinearGradient colors={meta.colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      <View style={[StyleSheet.absoluteFill, { alignItems: 'flex-end', justifyContent: 'center', paddingRight: 18 }]}>
        <Text style={{ fontSize: emojiSize, opacity: 0.95, transform: [{ rotate: '-12deg' }] }}>{meta.emoji}</Text>
      </View>
      {offer.imageUrl ? (
        <Image source={{ uri: offer.imageUrl }} style={StyleSheet.absoluteFill} contentFit="cover" transition={250} />
      ) : null}
      <LinearGradient colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.45)']} style={StyleSheet.absoluteFill} />
    </View>
  );
}
