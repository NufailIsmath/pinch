import { SymbolView, type AndroidSymbol, type SFSymbol } from 'expo-symbols';
import type { ColorValue } from 'react-native';

type Props = {
  ios: SFSymbol;
  android: AndroidSymbol;
  size?: number;
  color: ColorValue;
  weight?: 'regular' | 'medium' | 'semibold';
};

/** SF Symbols on iOS, Material Symbols on Android. The only iconography in the app. */
export function Icon({ ios, android, size = 20, color, weight = 'medium' }: Props) {
  return (
    <SymbolView
      name={{ ios, android, web: android }}
      size={size}
      tintColor={color}
      weight={weight}
      resizeMode="scaleAspectFit"
      style={{ width: size, height: size }}
    />
  );
}
