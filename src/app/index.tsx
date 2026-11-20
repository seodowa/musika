import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { FilterChips } from '@/components/filter-chips';
import { SCREEN_GUTTER, Screen } from '@/components/screen';
import { greeting } from '@/controllers/greeting';
import { Space } from '@/constants/design';

const FILTERS = ['Songs', 'Playlists', 'Albums', 'Artists'] as const;

export default function LibraryScreen() {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('Playlists');

  return (
    <Screen title="Library" eyebrow={greeting()}>
      <View style={styles.filters}>
        <FilterChips
          label="Show"
          options={FILTERS}
          selected={filter}
          onSelect={setFilter}
          bleed={SCREEN_GUTTER}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  filters: { marginTop: Space.xxl },
});
