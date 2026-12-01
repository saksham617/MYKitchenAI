import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { IngredientSearch } from '@/components/ingredient-search';
import { PrimaryButton } from '@/components/primary-button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useHousehold } from '@/lib/household';
import {
  addItem,
  loadIngredients,
  loadItems,
  loadSpots,
  logUnmatchedIngredient,
  spotTitle,
  type Ingredient,
  type Item,
  type Spot,
} from '@/lib/inventory';
import { normaliseText } from '@/lib/search';

// "Add items" (Phase 6 step C). Tap an ingredient and it's saved straight
// away, Available, in its usual spot (the database decides, #024/#041). You
// stay here to add more; Done goes back to the list.
export default function InventoryAddScreen() {
  const router = useRouter();
  const { household } = useHousehold();
  const householdId = household?.id;

  const [ingredients, setIngredients] = useState<Ingredient[] | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [spots, setSpots] = useState<Spot[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [query, setQuery] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notedNames, setNotedNames] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!householdId) return;
    const [g, i, s] = await Promise.all([
      loadIngredients(),
      loadItems(householdId),
      loadSpots(householdId),
    ]);
    if (g && i && s) {
      setIngredients(g);
      setItems(i);
      setSpots(s);
      setStatus('ready');
    } else {
      setStatus('error');
    }
  }, [householdId]);

  // Load when the screen opens (same pattern as the Inventory tab).
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  function statusFor(ingredientId: string): string | null {
    const item = items.find((i) => i.ingredient_id === ingredientId);
    if (!item) return null;
    const spot = spots.find((s) => s.id === item.storage_zone_id);
    return spot ? spotTitle(spot) : 'No spot yet';
  }

  async function add(ingredient: Ingredient) {
    if (!householdId) return;
    setBusyId(ingredient.id);
    setError(null);
    const result = await addItem(householdId, ingredient.id);
    setBusyId(null);
    if (result.error) {
      setError(`Couldn't add ${ingredient.name}: ${result.error}`);
      return;
    }
    if (result.item) {
      setItems((prev) => [...prev, result.item!]);
    } else {
      // Someone else in the household added it a moment ago: refresh.
      const fresh = await loadItems(householdId);
      if (fresh) setItems(fresh);
    }
  }

  async function addUnmatched(typedName: string) {
    setError(null);
    const message = await logUnmatchedIngredient(typedName);
    if (message) {
      setError(`Couldn't send that: ${message}`);
      return;
    }
    setNotedNames((prev) => [...prev, normaliseText(typedName)]);
  }

  return (
    <ThemedView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {status === 'loading' && <ThemedText themeColor="textSecondary">Loading…</ThemedText>}

        {status === 'error' && (
          <View style={styles.gap}>
            <ThemedText>Couldn&apos;t load the ingredient list.</ThemedText>
            <ThemedText themeColor="textSecondary">Check your internet connection.</ThemedText>
            <PrimaryButton
              label="Try again"
              onPress={() => {
                setStatus('loading');
                load();
              }}
            />
          </View>
        )}

        {status === 'ready' && ingredients && (
          <>
            <IngredientSearch
              query={query}
              onQueryChange={setQuery}
              ingredients={ingredients}
              statusFor={statusFor}
              busyId={busyId}
              onAdd={add}
              onAddUnmatched={addUnmatched}
              notedNames={notedNames}
            />
            {error && <ThemedText style={styles.error}>{error}</ThemedText>}
            <PrimaryButton label="Done" onPress={() => router.back()} />
          </>
        )}
      </ScrollView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'center',
  },
  content: {
    flexGrow: 1,
    maxWidth: MaxContentWidth,
    width: '100%',
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.three,
    gap: Spacing.three,
  },
  gap: {
    gap: Spacing.two,
  },
  error: {
    color: '#D64545',
  },
});
