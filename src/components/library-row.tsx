import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { Artwork } from '@/components/artwork';
import { Touchable } from '@/components/touchable';
import { MinTouchTarget, Palette, Radius, Space, Type } from '@/constants/design';

export type RowAction = { name: string; label: string; run: () => void };

type Props = {
  title: string;
  subtitle: string;
  artworkPath: string | null;
  round?: boolean;
  onPress?: () => void;
  onMore?: () => void;
  actions?: RowAction[];
  state?: 'played' | 'current';
};

const STATE_LABEL = { played: ', played', current: ', now playing' } as const;

const ART_SIZE = 56;

export function LibraryRow({ title, subtitle, artworkPath, round, onPress, onMore, actions, state }: Props) {
  const content = (
    <>
      <Artwork uri={artworkPath} size={ART_SIZE} radius={Radius.md} round={round} />
      <View style={styles.text}>
        <Text numberOfLines={1} style={[styles.title, state === 'played' && styles.played]}>
          {title}
        </Text>
        <Text numberOfLines={1} style={styles.subtitle}>
          {subtitle}
        </Text>
      </View>
    </>
  );
  const label = `${title}, ${subtitle}${state ? STATE_LABEL[state] : ''}`;

  if (!onPress) {
    return (
      <View accessible accessibilityLabel={label} style={styles.row}>
        {content}
      </View>
    );
  }

  const row = (
    <Touchable
      tone={state === 'current' ? 'surface' : 'background'}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={state === 'current' ? { selected: true } : undefined}
      accessibilityActions={actions?.map(({ name, label: actionLabel }) => ({ name, label: actionLabel }))}
      onAccessibilityAction={(event) => actions?.find((action) => action.name === event.nativeEvent.actionName)?.run()}
      onPress={onPress}
      onLongPress={onMore}
      style={[styles.row, styles.pressable, onMore && styles.fill, state === 'current' && styles.current]}>
      {content}
    </Touchable>
  );
  if (!onMore) return row;

  return (
    <View style={styles.withMore}>
      {row}
      <Touchable accessibilityRole="button" accessibilityLabel={`More options for ${title}`} onPress={onMore} style={styles.more}>
        <Svg width={20} height={20} viewBox="0 0 24 24" fill={Palette.textMuted} aria-hidden focusable={false}>
          <Circle cx={5} cy={12} r={2} />
          <Circle cx={12} cy={12} r={2} />
          <Circle cx={19} cy={12} r={2} />
        </Svg>
      </Touchable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 68, flexDirection: 'row', alignItems: 'center', gap: 14 },
  pressable: { marginHorizontal: -Space.sm, paddingHorizontal: Space.sm, borderRadius: Radius.md },
  fill: { flex: 1, marginRight: 0 },
  withMore: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  more: {
    width: MinTouchTarget,
    height: MinTouchTarget,
    marginRight: -Space.sm,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { flex: 1, minWidth: 0, gap: 3 },
  title: { ...Type.bodyStrong, color: Palette.text },
  played: { color: Palette.textMuted },
  current: { backgroundColor: Palette.surface },
  subtitle: { ...Type.meta, color: Palette.textMuted },
});
