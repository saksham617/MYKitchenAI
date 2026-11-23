import { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet } from 'react-native';

import { InviteCodeCard } from '@/components/invite-code-card';
import { MealPlanEditor } from '@/components/meal-plan-editor';
import { PrimaryButton } from '@/components/primary-button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { loadCookAndMealTimes, type Loaded } from '@/lib/cook-times';
import { useHousehold } from '@/lib/household';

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
                <ThemedText style={styles.cookName}>{data.cook.name ?? 'Your cook'}</ThemedText>
              ) : (
                <ThemedText themeColor="textSecondary">
                  {isAdmin
                    ? 'No cook has joined yet. If you have one, share the cook code below. Until then, every meal is planned around your own times.'
                    : 'No cook has joined yet. Every meal is planned around your household’s own times.'}
                </ThemedText>
              )}
            </ThemedView>

            <ThemedView style={cardStyle}>
              <ThemedText type="smallBold" themeColor="textSecondary">
                MEALS
              </ThemedText>
              <ThemedText themeColor="textSecondary">
                {data.cook
                  ? 'When your household eats, and which meals your cook comes for. MyKitchen plans each meal backwards from the cook’s arrival, or from your own time when the cook doesn’t come.'
                  : 'When your household usually eats. MyKitchen plans each meal backwards from these times.'}
              </ThemedText>
              <MealPlanEditor
                key={`meals-${version}`}
                initialMealTimes={data.mealTimes}
                cook={data.cook}
                canEdit={isAdmin}
                onSaved={({ mealTimes, arrivals }) =>
                  setData((d) => d && { mealTimes, cook: d.cook && { ...d.cook, arrivals } })
                }
              />
            </ThemedView>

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
