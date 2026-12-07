import { DarkTheme, ThemeProvider, type Theme } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { SQLiteProvider } from 'expo-sqlite';
import { StyleSheet, View } from 'react-native';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import AppTabs from '@/components/app-tabs';
import { Palette, useDesignFonts } from '@/constants/design';
import { migrate } from '@/models/migrations';

SplashScreen.preventAutoHideAsync();

const navigationTheme: Theme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    background: Palette.background,
    card: Palette.surface,
    text: Palette.text,
    border: Palette.surface,
    primary: Palette.accent,
  },
};

export default function TabLayout() {
  const [fontsLoaded, fontError] = useDesignFonts();
  if (!fontsLoaded && !fontError) return null;
  return (
    <ThemeProvider value={navigationTheme}>
      <View style={styles.root}>
        <SQLiteProvider
          databaseName="musika.db"
          onInit={async (db) => {
            await db.execAsync('PRAGMA journal_mode = WAL;');
            await migrate(db);
          }}>
          <AnimatedSplashOverlay />
          <AppTabs />
        </SQLiteProvider>
      </View>
    </ThemeProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Palette.background },
});
