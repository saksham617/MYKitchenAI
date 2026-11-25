import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { DishSearch } from '@/components/dish-search';
import { OnboardingScreen, QuestionLabel, useFinishStep } from '@/components/onboarding-screen';
import { PrimaryButton } from '@/components/primary-button';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useAuth } from '@/lib/auth';
import {
  fitsDiet,
  fitsRestrictions,
  healthMatches,
  loadDishes,
  normaliseDishText,
  sortForHousehold,
  type Dish,
} from '@/lib/dishes';
import { useHousehold } from '@/lib/household';
import { supabase } from '@/lib/supabase';

const MAX_TYPED = 10; // log_unmatched_dishes() takes at most 10 at a time

type Loaded = {
  allowed: Dish[]; // in display order
  hidden: Dish[];
  healthFocus: string[];
  likedIds: string[];
};

// Everything the picker needs: this person's diet, the household's rules,
// the catalog, and any dishes already picked (coming back halfway).
async function load(userId: string, householdId: string): Promise<Loaded | null> {
  const [person, household, dishes] = await Promise.all([
    supabase.from('person').select('id, diet_type').eq('user_id', userId).single(),
    supabase
      .from('household')
      .select('dietary_restrictions, cuisine, health_mode_enabled, health_mode_focus')
      .eq('id', householdId)
      .single(),
    loadDishes(),
  ]);
  if (person.error || household.error || !dishes) return null;
  const liked = await supabase
    .from('person_liked_recipe')
    .select('recipe_id')
    .eq('person_id', person.data.id);
  if (liked.error) return null;

  const restrictions: string[] = household.data.dietary_restrictions ?? [];
  // Health Mode only reorders when it's switched on (#061).
  const healthFocus: string[] = household.data.health_mode_enabled
    ? (household.data.health_mode_focus ?? [])
    : [];
  const fits = (d: Dish) => fitsDiet(d, person.data.diet_type) && fitsRestrictions(d, restrictions);
  return {
    allowed: sortForHousehold(dishes.filter(fits), {
      healthFocus,
      cuisines: household.data.cuisine ?? [],
    }),
    hidden: dishes.filter((d) => !fits(d)),
    healthFocus,
    likedIds: liked.data.map((l) => l.recipe_id),
  };
}

// Onboarding "Dishes you like" (#029, #060): the last screen, for everyone,
// skippable. Only dishes that fit this person's diet (inclusive, #068/#080)
// and the household's restrictions (#067) are shown; Health Mode picks come
// first when it's on. Typed names we don't have are logged for us (#082).
export default function DishesScreen() {
  const theme = useTheme();
  const { session } = useAuth();
  const userId = session?.user.id;
  const { household } = useHousehold();
  const householdId = household?.id;
  const finishStep = useFinishStep('dishes');

  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [data, setData] = useState<Loaded | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [typedNames, setTypedNames] = useState<string[]>([]);
  const [query, setQuery] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const apply = useCallback((loaded: Loaded | null) => {
    if (!loaded) {
      setStatus('error');
      return;
    }
    setData(loaded);
    setSelectedIds(loaded.likedIds);
    setStatus('ready');
  }, []);

  useEffect(() => {
    if (!userId || !householdId) return;
    // Ignore a slow answer that arrives after leaving the screen.
    let isStale = false;
    load(userId, householdId).then((loaded) => {
      if (!isStale) apply(loaded);
    });
    return () => {
      isStale = true;
    };
  }, [userId, householdId, apply]);

  async function retry() {
    if (!userId || !householdId) return;
    setStatus('loading');
    apply(await load(userId, householdId));
  }

  const healthFocus = useMemo(() => data?.healthFocus ?? [], [data]);
  const isHealthPick = useCallback(
    (d: Dish) => healthMatches(d, healthFocus) > 0,
    [healthFocus],
  );

  function toggle(id: string) {
    setSelectedIds((current) =>
      current.includes(id) ? current.filter((x) => x !== id) : [...current, id],
    );
  }

  function addTyped(name: string) {
    setError(null);
    const key = normaliseDishText(name);
    if (typedNames.some((n) => normaliseDishText(n) === key)) {
      setQuery('');
      return;
    }
    if (typedNames.length >= MAX_TYPED) {
      setError(`You can add up to ${MAX_TYPED} dishes that aren't in our list.`);
      return;
    }
    setTypedNames((current) => [...current, name]);
    setQuery('');
  }

  async function save() {
    setError(null);
    setIsBusy(true);
    // Always save the list as it is now, so unticking everything clears it.
    const liked = await supabase.rpc('set_my_liked_recipes', { recipe_ids: selectedIds });
    const logged =
      typedNames.length > 0
        ? await supabase.rpc('log_unmatched_dishes', {
            typed_names: typedNames,
            source: 'onboarding_dish_picker',
          })
        : { error: null };
    if (liked.error || logged.error) {
      setIsBusy(false);
      setError('Couldn’t save. Check your internet connection and try again.');
      return;
    }
    const finishError = await finishStep();
    if (finishError) {
      setIsBusy(false);
      setError(finishError);
    }
  }

  const pickedCount = selectedIds.length + typedNames.length;

  return (
    <OnboardingScreen
      step="dishes"
      title="Dishes you like"
      subtitle="Tap the dishes you enjoy, so MyKitchen suggests meals you'll actually want. Optional."
      nextLabel={pickedCount > 0 ? `Done (${pickedCount} picked)` : 'Skip for now'}
      onNext={save}
      isBusy={isBusy}
      error={error}>
      {status === 'loading' && <ThemedText themeColor="textSecondary">Loading dishes…</ThemedText>}
      {status === 'error' && (
        <>
          <ThemedText>Couldn&apos;t load the dishes. Check your internet connection.</ThemedText>
          <PrimaryButton label="Try again" onPress={retry} />
        </>
      )}
      {status === 'ready' && data && (
        <>
          {healthFocus.length > 0 && (
            <ThemedText type="small" themeColor="textSecondary">
              Health Mode is on, so dishes that suit it are shown first in each section.
            </ThemedText>
          )}

          {typedNames.length > 0 && (
            <>
              <QuestionLabel
                label="Your own additions"
                hint="Not in our list yet — we'll add them soon. Tap to remove."
              />
              <View style={styles.chips}>
                {typedNames.map((n) => (
                  <Pressable
                    key={n}
                    onPress={() => setTypedNames((current) => current.filter((x) => x !== n))}
                    disabled={isBusy}
                    accessibilityRole="button"
                    accessibilityLabel={`Remove ${n}`}
                    style={({ pressed }) => [
                      styles.chip,
                      { backgroundColor: theme.backgroundElement },
                      pressed && styles.pressed,
                    ]}>
                    <ThemedText type="small">✕ {n}</ThemedText>
                  </Pressable>
                ))}
              </View>
            </>
          )}

          <DishSearch
            query={query}
            onQueryChange={setQuery}
            dishes={data.allowed}
            hiddenDishes={data.hidden}
            selectedIds={selectedIds}
            onToggle={toggle}
            onAddUnmatched={addTyped}
            isHealthPick={healthFocus.length > 0 ? isHealthPick : undefined}
            disabled={isBusy}
          />
        </>
      )}
    </OnboardingScreen>
  );
}

const styles = StyleSheet.create({
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  chip: {
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderRadius: 999,
  },
  pressed: {
    opacity: 0.7,
  },
});
