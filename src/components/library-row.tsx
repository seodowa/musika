import { StyleSheet, Text, View } from 'react-native';

import { Artwork } from '@/components/artwork';
import { Touchable } from '@/components/touchable';
import { Palette, Radius, Space, Type } from '@/constants/design';

type Props = {
  title: string;
  subtitle: string;
  artworkPath: string | null;
  round?: boolean;
  onPress?: () => void;
};

const ART_SIZE = 56;

export function LibraryRow({ title, subtitle, artworkPath, round, onPress }: Props) {
  const content = (
    <>
      <Artwork uri={artworkPath} size={ART_SIZE} radius={Radius.md} round={round} />
      <View style={styles.text}>
        <Text numberOfLines={1} style={styles.title}>
          {title}
        </Text>
        <Text numberOfLines={1} style={styles.subtitle}>
          {subtitle}
        </Text>
      </View>
    </>
  );
  const label = `${title}, ${subtitle}`;

  if (onPress) {
    return (
      <Touchable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={[styles.row, styles.pressable]}>
        {content}
      </Touchable>
    );
  }
  return (
    <View accessible accessibilityLabel={label} style={styles.row}>
      {content}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 68, flexDirection: 'row', alignItems: 'center', gap: 14 },
  pressable: { marginHorizontal: -Space.sm, paddingHorizontal: Space.sm, borderRadius: Radius.md },
  text: { flex: 1, minWidth: 0, gap: 3 },
  title: { ...Type.bodyStrong, color: Palette.text },
  subtitle: { ...Type.meta, color: Palette.textMuted },
});
