import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { FilterChips } from '@/components/filter-chips';
import { SCREEN_GUTTER, Screen } from '@/components/screen';
import { SortButton } from '@/components/sort-button';
import { greeting } from '@/controllers/greeting';
import { Space } from '@/constants/design';

const FILTERS = ['Songs', 'Playlists', 'Albums', 'Artists'] as const;
const SORTS = ['Name', 'Artist', 'Recently played', 'Recently added'] as const;

export default function LibraryScreen() {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('Playlists');
  const [sort, setSort] = useState<(typeof SORTS)[number]>('Recently added');

  return (
    <Screen
      title="Library"
      eyebrow={greeting()}
      action={<SortButton options={SORTS} selected={sort} onSelect={setSort} />}>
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
