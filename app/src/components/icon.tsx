import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import type { ColorValue } from 'react-native';

type Props = {
  ios: Extract<SymbolViewProps['name'], string>;
  android: NonNullable<Exclude<SymbolViewProps['name'], string>['android']>;
  size?: number;
  color: ColorValue;
  weight?: 'regular' | 'semibold' | 'bold';
};

/** SF Symbols on iOS, Material Symbols on Android. */
export function Icon({ ios, android, size = 20, color, weight = 'semibold' }: Props) {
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
