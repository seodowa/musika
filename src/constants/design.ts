import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { Montserrat_700Bold } from '@expo-google-fonts/montserrat/700Bold';
import { Montserrat_800ExtraBold } from '@expo-google-fonts/montserrat/800ExtraBold';
import { useFonts } from 'expo-font';
import type { TextStyle } from 'react-native';

export const Palette = {
  background: '#0d1321',
  surface: '#1d2d44',
  surfaceStrong: '#3e5c76',
  text: '#f0ebd8',
  outline: '#8197b3',
  textMuted: '#8197b3',
  accent: '#f0ebd8',
  accentPressed: '#cfc8b0',
  onAccent: '#0d1321',
} as const;

export const FontFiles = {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Montserrat_700Bold,
  Montserrat_800ExtraBold,
};

export type FontName = keyof typeof FontFiles;

type TypeStyle = TextStyle & { fontFamily: FontName };

export const Type = {
  display: { fontFamily: 'Montserrat_800ExtraBold', fontSize: 32, lineHeight: 38, letterSpacing: -0.64 },
  title: { fontFamily: 'Montserrat_800ExtraBold', fontSize: 28, lineHeight: 34, letterSpacing: -0.56 },
  heading: { fontFamily: 'Montserrat_700Bold', fontSize: 18, lineHeight: 24 },
  body: { fontFamily: 'Inter_400Regular', fontSize: 15, lineHeight: 20 },
  bodyStrong: { fontFamily: 'Inter_600SemiBold', fontSize: 15, lineHeight: 20 },
  label: { fontFamily: 'Inter_600SemiBold', fontSize: 13, lineHeight: 18 },
  meta: { fontFamily: 'Inter_500Medium', fontSize: 13, lineHeight: 18 },
  caption: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.88,
    textTransform: 'uppercase',
  },
} as const satisfies Record<string, TypeStyle>;

export const Radius = { sm: 12, md: 14, lg: 16, xl: 22, full: 999 } as const;

export const Space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24 } as const;

// WCAG 2.5.5 asks for tap targets of at least 44x44 CSS px. 
// Small icons keep their size but get a 44x44 tappable area.
export const MinTouchTarget = 44;

export function useDesignFonts() {
  return useFonts(FontFiles);
}
