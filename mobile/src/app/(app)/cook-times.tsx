import { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet } from 'react-native';

import { ArrivalTimesEditor } from '@/components/arrival-times-editor';
import { InviteCodeCard } from '@/components/invite-code-card';
import { loadMealTimes, MealTimesEditor, type MealTime } from '@/components/meal-times-editor';
import { PrimaryButton } from '@/components/primary-button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useHousehold } from '@/lib/household';
import { supabase } from '@/lib/supabase';

type ActiveCook = {
  name: string | null;
  // "HH:MM:SS", sorted. Empty = not set yet.
  arrivalTimes: string[];
};

type Loaded = {
  cook: ActiveCook | null;
  mealTimes: MealTime[];
};

async function loadCookAndMealTimes(householdId: string): Promise<Loaded | null> {
  const [assignment, meals] = await Promise.all([
    supabase
      .from('cook_assignment')
      .select('arrival_times, cook:cook_id (name)')
      .eq('household_id', householdId)
      .eq('active', true)
      .maybeSingle(),
    loadMealTimes(householdId),
  ]);
  if (assignment.error || meals.error) return null;

  const row = assignment.data;
  // Without generated database types, supabase-js guesses the cook join is a
  // list; it's really one cook (cook_assignment -> cook is many-to-one).
  const cook = row?.cook as unknown as { name: string | null } | null;
  return {
    cook: row ? { name: cook?.name ?? null, arrivalTimes: row.arrival_times ?? [] } : null,
    mealTimes: (meals.data as MealTime[] | null) ?? [],
  };
}

// Which sections to show (#074): the household's meal times are what the
// countdown uses whenever there's no cook, or the cook's arrival times aren't
// set yet — so that's when they're shown.
//
// OPEN (Phase 10, with Master Cowork — see CLAUDE.md): should meal times also
// cover meals a part-time cook doesn't do? If yes, make this return true and
// both sections show side by side; nothing else needs to change.
function shouldShowMealTimes(cook: ActiveCook | null) {
  return !cook || cook.arrivalTimes.length === 0;
}

// "Cook & meal times" (Phase 5 step 4.3). Every member can open it; only the
// admin can change anything (#055, #075).
export default function CookTimesScreen() {
  const theme = useTheme();
  const { household, isAdmin } = useHousehold();
  const householdId = household?.id;

  const [data, setData] = useState<Loaded | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  // Bumped on every (re)load so the editors restart from fresh data.
  const [version, setVersion] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const apply = useCallback((result: Loaded | null) => {
    if (result) {
      setData(result);
      setVersion((v) => v + 1);
      setStatus('ready');
    } else {
      setStatus('error');
    }
  }, []);

  const reload = useCallback(async () => {
    if (householdId) apply(await loadCookAndMealTimes(householdId));
  }, [householdId, apply]);

  useEffect(() => {
    if (!householdId) return;
    // Ignore a slow answer that arrives after leaving the screen.
    let isStale = false;
    loadCookAndMealTimes(householdId).then((result) => {
      if (!isStale) apply(result);
    });
    return () => {
      isStale = true;
    };
  }, [householdId, apply]);

  async function pullToRefresh() {
    setIsRefreshing(true);
    await reload();
    setIsRefreshing(false);
  }

  const cardStyle = [styles.card, { backgroundColor: theme.backgroundElement }];

  return (
    <ThemedView style={styles.container}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={pullToRefresh} />}>
        {status === 'loading' && <ThemedText themeColor="textSecondary">Loading…</ThemedText>}

        {status === 'error' && (
          <ThemedView style={cardStyle}>
            <ThemedText>Couldn&apos;t load your cook and meal times.</ThemedText>
            <ThemedText themeColor="textSecondary">Check your internet connection.</ThemedText>
            <PrimaryButton label="Try again" onPress={reload} />
          </ThemedView>
        )}

        {status === 'ready' && data && householdId && (
          <>
            <ThemedView style={cardStyle}>
              <ThemedText type="smallBold" themeColor="textSecondary">
                YOUR COOK
              </ThemedText>
              {data.cook ? (
                <>
                  <ThemedText style={styles.cookName}>{data.cook.name ?? 'Your cook'}</ThemedText>
                  <ArrivalTimesEditor
                    key={`arrivals-${version}`}
                    initialTimes={data.cook.arrivalTimes}
                    canEdit={isAdmin}
                    // Update in place (no reload), so the "Saved" note stays visible
                    // while the meal-times section appears or disappears.
                    onSaved={(times) =>
                      setData((d) => (d?.cook ? { ...d, cook: { ...d.cook, arrivalTimes: times } } : d))
                    }
                  />
                </>
              ) : (
                <ThemedText themeColor="textSecondary">
                  {isAdmin
                    ? 'No cook has joined yet. If you have one, share the cook code below. Until then, your meal times are used.'
                    : 'No cook has joined yet. Your household uses the meal times below.'}
                </ThemedText>
              )}
            </ThemedView>

            {shouldShowMealTimes(data.cook) && (
              <ThemedView style={cardStyle}>
                <ThemedText type="smallBold" themeColor="textSecondary">
                  MEAL TIMES
                </ThemedText>
                <ThemedText themeColor="textSecondary">
                  When your household usually eats. MyKitchen plans each meal ahead of these times.
                </ThemedText>
                <MealTimesEditor
                  key={`meals-${version}`}
                  householdId={householdId}
                  initialMealTimes={data.mealTimes}
                  canEdit={isAdmin}
                  onSaved={(mealTimes) => setData((d) => d && { ...d, mealTimes })}
                />
              </ThemedView>
            )}

            {/* Admin only (#055). Stays visible even with an active cook:
                resetting it is the household's protection against an
                unwanted cook joining with an old code (#073). */}
            {isAdmin && <InviteCodeCard householdId={householdId} type="cook" isAdmin={isAdmin} />}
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
  scroll: {
    flex: 1,
    maxWidth: MaxContentWidth,
  },
  content: {
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.four,
    gap: Spacing.three,
  },
  card: {
    padding: Spacing.three,
    borderRadius: Spacing.three,
    gap: Spacing.three,
  },
  cookName: {
    fontSize: 20,
    fontWeight: 700,
  },
});
