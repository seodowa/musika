import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';

import { Palette } from '@/constants/design';

type Props = {
  uri: string | null;
  size: number;
  radius: number;
  round?: boolean;
};

export function Artwork({ uri, size, radius, round = false }: Props) {
  const frame = { width: size, height: size, borderRadius: round ? size / 2 : radius };

  if (uri) {
    return <Image testID="artwork-image" source={{ uri }} style={frame} contentFit="cover" accessible={false} />;
  }

  const dot = size * 0.7;
  return (
    <View
      testID="artwork-placeholder"
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={[styles.placeholder, frame]}>
      <View style={[styles.dot, { width: dot, height: dot, borderRadius: dot / 2, right: -size * 0.15, bottom: -size * 0.15 }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  placeholder: { backgroundColor: Palette.surfaceStrong, overflow: 'hidden' },
  dot: { position: 'absolute', backgroundColor: Palette.accent },
});
