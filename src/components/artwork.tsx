import { Image } from 'expo-image';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Palette } from '@/constants/design';
import { THUMBNAIL_MAX_SIZE, thumbnailFor } from '@/models/artwork-files';

type Props = {
  uri: string | null;
  size: number;
  radius: number;
  round?: boolean;
};

export function Artwork({ uri, size, radius, round = false }: Props) {
  const [missingThumbnail, setMissingThumbnail] = useState<string | null>(null);
  const frame = { width: size, height: size, borderRadius: round ? size / 2 : radius };

  if (uri) {
    const small = size <= THUMBNAIL_MAX_SIZE && uri.startsWith('file:') && missingThumbnail !== uri;
    return (
      <Image
        testID="artwork-image"
        source={{ uri: small ? thumbnailFor(uri) : uri }}
        onError={() => small && setMissingThumbnail(uri)}
        cachePolicy="memory"
        style={frame}
        contentFit="cover"
        accessible={false}
      />
    );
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
