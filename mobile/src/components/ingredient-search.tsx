import { useMemo } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { Ingredient } from '@/lib/inventory';
import { namesMatch, namesMatchExactly, normaliseText } from '@/lib/search';

const NAME_MAX = 80;
const MAX_RESULTS = 40;

// "Find an ingredient" box for Inventory. Same behaviour as the dish search
// (#036): type to narrow the list live, tap a row to add it. Searching works
// with everyday names too ("haldi" finds Turmeric powder). If nothing
// matches, offers to note what was typed (the screen logs it, #082).
export function IngredientSearch({
  query,
  onQueryChange,
  ingredients,
  statusFor,
  busyId,
  onAdd,
  onAddUnmatched,
  notedNames,
}: {
  query: string;
  onQueryChange: (text: string) => void;
  ingredients: Ingredient[];
  // For ingredients already in the kitchen: where they are, e.g. "Fridge door".
  statusFor: (ingredientId: string) => string | null;
  busyId: string | null;
  onAdd: (ingredient: Ingredient) => void;
  onAddUnmatched: (typedName: string) => void;
  // Typed names already noted this visit (normalised), so we can say thanks.
  notedNames: string[];
}) {
  const theme = useTheme();
  const typed = query.trim().replace(/\s+/g, ' ');
  const q = normaliseText(typed);

  const results = useMemo(() => {
    if (!q) return [];
    const hits = ingredients.filter((g) => namesMatch([g.name, ...g.alternate_names], q));
    // Names that START with what was typed come first, then A→Z.
    const startsWith = (g: Ingredient) =>
      [g.name, ...g.alternate_names].some((n) => normaliseText(n).startsWith(q));
    return hits
      .sort((a, b) => Number(startsWith(b)) - Number(startsWith(a)) || a.name.localeCompare(b.name))
      .slice(0, MAX_RESULTS);
  }, [ingredients, q]);

  const exact = results.some((g) => namesMatchExactly([g.name, ...g.alternate_names], q));
  const isNoted = notedNames.includes(q);

  // Which other name matched, so "haldi" shows "Turmeric powder · haldi".
  function matchedAlias(g: Ingredient): string | null {
    if (normaliseText(g.name).includes(q)) return null;
    return g.alternate_names.find((n) => normaliseText(n).includes(q)) ?? null;
  }

  return (
    <View style={styles.container}>
      <TextInput
        style={[styles.input, { color: theme.text, backgroundColor: theme.backgroundElement }]}
        value={query}
        onChangeText={onQueryChange}
        placeholder="Search, e.g. atta, dahi, chai"
        placeholderTextColor={theme.textSecondary}
        maxLength={NAME_MAX}
        autoCorrect={false}
        autoCapitalize="none"
        autoFocus
        returnKeyType="search"
        clearButtonMode="while-editing"
      />

      {!q && (
        <ThemedText type="small" themeColor="textSecondary">
          Type what you have at home. Tap to add it. It starts as Available, in its usual spot.
        </ThemedText>
      )}

      {q.length >= 2 && !exact && (
        <Pressable
          onPress={() => onAddUnmatched(typed)}
          disabled={isNoted}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.addRow,
            { backgroundColor: theme.backgroundElement },
            pressed && styles.pressed,
          ]}>
          {isNoted ? (
            <ThemedText type="smallBold">Thanks! We&apos;ve noted “{typed}”.</ThemedText>
          ) : (
            <>
              <ThemedText type="smallBold">
                {results.length === 0 ? 'Not in our list yet' : 'Not seeing it?'} Add “{typed}”
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                We&apos;ll add it to MyKitchen soon. It won&apos;t show in your list until then.
              </ThemedText>
            </>
          )}
        </Pressable>
      )}

      <View style={styles.list}>
        {results.map((g) => {
          const where = statusFor(g.id);
          const alias = matchedAlias(g);
          return (
            <Pressable
              key={g.id}
              onPress={() => onAdd(g)}
              disabled={where !== null || busyId !== null}
              accessibilityRole="button"
              accessibilityLabel={where ? `${g.name}, in your kitchen` : `Add ${g.name}`}
              style={({ pressed }) => [
                styles.row,
                { backgroundColor: theme.backgroundElement },
                pressed && styles.pressed,
              ]}>
              <View style={styles.rowText}>
                <ThemedText type="smallBold">{g.name}</ThemedText>
                {(where || alias) && (
                  <ThemedText type="small" themeColor="textSecondary">
                    {where ? `In your kitchen · ${where}` : alias}
                  </ThemedText>
                )}
              </View>
              {busyId === g.id ? (
                <ActivityIndicator />
              ) : where ? (
                <ThemedText type="linkPrimary">✓</ThemedText>
              ) : (
                <ThemedText type="linkPrimary">Add</ThemedText>
              )}
            </Pressable>
          );
        })}
      </View>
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
  list: {
    gap: Spacing.two,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 12,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.three,
    gap: Spacing.two,
  },
  rowText: {
    flex: 1,
    gap: 2,
  },
  pressed: {
    opacity: 0.7,
  },
});
