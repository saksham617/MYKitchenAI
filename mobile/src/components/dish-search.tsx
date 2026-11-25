import { useMemo } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { DishCard } from '@/components/dish-card';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { COURSES, isExactMatch, matchesSearch, normaliseDishText, type Dish } from '@/lib/dishes';

const NAME_MAX = 80;

// The shared "find a dish" box (#036): type to narrow the photo cards live,
// tap a card to pick it. If nothing matches, offers to save what was typed
// (the screen decides what "save" means — the dish picker logs it, #082).
// Meant to be reused later for Dish Proposals and meal corrections.
export function DishSearch({
  query,
  onQueryChange,
  dishes,
  hiddenDishes,
  selectedIds,
  onToggle,
  onAddUnmatched,
  isHealthPick,
  disabled = false,
}: {
  query: string;
  onQueryChange: (text: string) => void;
  // Dishes this person may pick, already in display order.
  dishes: Dish[];
  // Catalog dishes hidden by their diet or household rules — only used to
  // explain why a typed dish doesn't show up.
  hiddenDishes: Dish[];
  selectedIds: string[];
  onToggle: (id: string) => void;
  onAddUnmatched: (typedName: string) => void;
  isHealthPick?: (dish: Dish) => boolean;
  disabled?: boolean;
}) {
  const theme = useTheme();
  const results = useMemo(() => dishes.filter((d) => matchesSearch(d, query)), [dishes, query]);
  // One section per course (in COURSES order), keeping the order the screen
  // gave within each section. Empty sections are left out.
  const sections = useMemo(
    () =>
      COURSES.map((c) => ({
        ...c,
        dishes: results.filter((d) => d.course_type === c.value),
      })).filter((s) => s.dishes.length > 0),
    [results],
  );
  const typed = query.trim().replace(/\s+/g, ' ');
  const hasQuery = normaliseDishText(typed).length >= 2;
  const hiddenMatch = hasQuery ? hiddenDishes.find((d) => matchesSearch(d, typed)) : undefined;
  const exact = results.some((d) => isExactMatch(d, typed));

  return (
    <View style={styles.container}>
      <TextInput
        style={[styles.input, { color: theme.text, backgroundColor: theme.backgroundElement }]}
        value={query}
        onChangeText={onQueryChange}
        placeholder="Search dishes, e.g. rajma"
        placeholderTextColor={theme.textSecondary}
        maxLength={NAME_MAX}
        autoCorrect={false}
        autoCapitalize="none"
        returnKeyType="search"
        editable={!disabled}
        clearButtonMode="while-editing"
      />

      {hasQuery && !exact && results.length === 0 && hiddenMatch && (
        <ThemedText type="small" themeColor="textSecondary">
          {hiddenMatch.name} doesn&apos;t fit your food rules or your household&apos;s, so it
          isn&apos;t shown.
        </ThemedText>
      )}

      {hasQuery && !exact && !(results.length === 0 && hiddenMatch) && (
        <Pressable
          onPress={() => onAddUnmatched(typed)}
          disabled={disabled}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.addRow,
            { backgroundColor: theme.backgroundElement },
            pressed && styles.pressed,
          ]}>
          <ThemedText type="smallBold">
            {results.length === 0 ? 'Not in our list yet' : 'Not seeing it?'} Add “{typed}”
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            We&apos;ll remember it and add it to MyKitchen soon.
          </ThemedText>
        </Pressable>
      )}

      {sections.map((section) => (
        <View key={section.value} style={styles.section}>
          <ThemedText type="smallBold" themeColor="textSecondary">
            {section.label}
          </ThemedText>
          <View style={styles.grid}>
            {section.dishes.map((d) => (
              <DishCard
                key={d.id}
                dish={d}
                isSelected={selectedIds.includes(d.id)}
                isHealthPick={isHealthPick?.(d)}
                onPress={() => onToggle(d.id)}
                disabled={disabled}
              />
            ))}
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: Spacing.three,
  },
  input: {
    borderRadius: 12,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.three,
    fontSize: 16,
  },
  addRow: {
    borderRadius: 12,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    gap: 2,
  },
  section: {
    gap: Spacing.two,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: Spacing.two,
  },
  pressed: {
    opacity: 0.7,
  },
});
