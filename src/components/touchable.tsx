import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';

import { Palette } from '@/constants/design';

export type TouchTone = 'background' | 'surface' | 'accent';

const PRESSED: Record<TouchTone, string> = {
  background: Palette.surface,
  surface: Palette.surfaceStrong,
  accent: Palette.accentPressed,
};

export function pressedColor(tone: TouchTone) {
  return PRESSED[tone];
}

type Props = Omit<PressableProps, 'style'> & {
  tone?: TouchTone;
  style?: StyleProp<ViewStyle>;
};

export function Touchable({ tone = 'background', style, ...props }: Props) {
  return <Pressable {...props} style={({ pressed }) => [style, pressed && { backgroundColor: PRESSED[tone] }]} />;
}
