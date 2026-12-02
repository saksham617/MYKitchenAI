import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { PrimaryButton } from '@/components/primary-button';
import { COURSE_COLORS } from '@/components/recommended-dishes';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { loadCookAndMealTimes, type Loaded } from '@/lib/cook-times';
import {
  buildMeal,
  countdown,
  nextMeal,
  SHORT_LIST_SIZE,
  SWAP_REASONS,
  SWAPS_BEFORE_LIST,
  type MealSlot,
  type NextMeal,
  type SwapReason,
} from '@/lib/meal-plan';
import { CUISINES, SPICE_LEVELS } from '@/lib/onboarding';
import { setApprovedMeal } from '@/lib/plan-store';
import { loadRecommendInput, rankAll, type Recommendation } from '@/lib/recommend';
import { formatTime } from '@/lib/times';

// DEMO PROTOTYPE of Phases 8/10 (2026-11-26): input -> recommend -> approve.
// Everything here lives in this screen's memory only: swaps, reasons and the
// approval reset when the app reloads. Nothing is written to the database.

type SlotState = {
  slot: MealSlot;
  current: Recommendation | null;
  remaining: Recommendation[]; // not shown yet (or put back), best first
  skipped: { name: string; reason: SwapReason | null }[];
  swaps: number;
};

function startSlots(slots: MealSlot[]): SlotState[] {
  return slots.map((slot) => ({
    slot,
    current: slot.ranked[0] ?? null,
    remaining: slot.ranked.slice(1),
    skipped: [],
    swaps: 0,
  }));
}

function labelOf(options: { value: string; label: string }[], value: string) {
  return options.find((o) => o.value === value)?.label ?? value;
}

// "Lunch · Sunita arrives at 12:30 PM" or "Lunch at 1:00 PM"
function mealLine(meal: NextMeal) {
  return meal.cookName
    ? `${meal.name} · ${meal.cookName} arrives at ${formatTime(meal.time)}`
    : `${meal.name} at ${formatTime(meal.time)}`;
}

export function TodaysPlan({ userId, householdId }: { userId: string; householdId: string }) {
  const theme = useTheme();
  const router = useRouter();
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [times, setTimes] = useState<Loaded | null>(null);
  const [slots, setSlots] = useState<SlotState[]>([]);
  const [approved, setApproved] = useState<{ meal: NextMeal | null; names: string[] } | null>(null);
  const [now, setNow] = useState(() => new Date());

  const load = useCallback(async () => {
    const [input, loadedTimes] = await Promise.all([
      loadRecommendInput(userId, householdId),
      loadCookAndMealTimes(householdId),
    ]);
    if (!input || !loadedTimes) return null;
    return { loadedTimes, slots: startSlots(buildMeal(rankAll(input))) };
  }, [userId, householdId]);

  const apply = useCallback((r: Awaited<ReturnType<typeof load>>) => {
    if (r) {
      setTimes(r.loadedTimes);
      setSlots(r.slots);
    }
    setApproved(null);
    setApprovedMeal(null);
    setNow(new Date());
    setStatus(r ? 'ready' : 'error');
  }, []);

  useEffect(() => {
    let isStale = false;
    load().then((r) => {
      if (!isStale) apply(r);
    });
    return () => {
      isStale = true;
    };
  }, [load, apply]);

  // Keep the countdown fresh.
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(id);
  }, []);

  const refresh = async () => {
    setStatus('loading');
    apply(await load());
  };

  const updateSlot = (index: number, change: (s: SlotState) => SlotState) =>
    setSlots((all) => all.map((s, i) => (i === index ? change(s) : s)));

  // ❌ Swap: the next-ranked dish for this slot replaces it at once (#096).
  const swap = (index: number) =>
    updateSlot(index, (s) => {
      if (!s.current || s.remaining.length === 0) return s;
      return {
        ...s,
        current: s.remaining[0],
        remaining: s.remaining.slice(1),
        skipped: [...s.skipped, { name: s.current.dish.name, reason: null }],
        swaps: s.swaps + 1,
      };
    });

  // Optional reason for the dish just swapped out (on screen only).
  const giveReason = (index: number, reason: SwapReason) =>
    updateSlot(index, (s) => {
      const skipped = [...s.skipped];
      const last = skipped[skipped.length - 1];
      if (last) skipped[skipped.length - 1] = { ...last, reason };
      return { ...s, skipped };
    });

  // Picking from the short list: the chosen dish comes in, the current one
  // goes back into the list in its ranked place.
  const pick = (index: number, choice: Recommendation) =>
    updateSlot(index, (s) => {
      const back = s.current ? [...s.remaining, s.current] : s.remaining;
      return {
        ...s,
        current: choice,
        remaining: back.filter((r) => r !== choice).sort((a, b) => b.score - a.score),
      };
    });

  const meal = times ? nextMeal(times.mealTimes, times.cook, now) : null;
  const chosen = slots.flatMap((s) => (s.current ? [s.current] : []));

  const approve = () => {
    setApproved({ meal, names: chosen.map((c) => c.dish.name) });
    // The cart screen builds from this (demo: memory only).
    setApprovedMeal({
      mealName: meal?.name ?? 'Meal',
      dishes: chosen.map((c) => ({ id: c.dish.id, name: c.dish.name })),
    });
  };
  const undo = () => {
    setApproved(null);
    setApprovedMeal(null);
  };

  return (
    <View style={[styles.section, { backgroundColor: theme.backgroundElement }]}>
      <View style={styles.header}>
        <ThemedText type="smallBold">Today&apos;s plan</ThemedText>
        {!approved && (
          <Pressable onPress={refresh} disabled={status === 'loading'} hitSlop={8}>
            <ThemedText type="small" style={styles.link}>
              Start over
            </ThemedText>
          </Pressable>
        )}
      </View>

      {status === 'loading' && <ActivityIndicator />}

      {status === 'error' && (
        <ThemedText type="small" themeColor="textSecondary">
          Couldn&apos;t load today&apos;s plan. Check your connection and tap Start over.
        </ThemedText>
      )}

      {status === 'ready' && approved && (
        <>
          <ThemedText style={styles.approved}>
            ✅ {approved.meal?.name ?? 'Meal'} approved: {approved.names.join(', ')}.
            {approved.meal
              ? approved.meal.cookName
                ? ` ${approved.meal.cookName} arrives at ${formatTime(approved.meal.time)}.`
                : ` ${approved.meal.name} at ${formatTime(approved.meal.time)}.`
              : ''}
          </ThemedText>
          <Pressable onPress={undo} hitSlop={8}>
            <ThemedText type="small" style={styles.link}>
              Undo
            </ThemedText>
          </Pressable>
          <PrimaryButton label="🛒 See shopping cart" color="#208AEF" onPress={() => router.push('/cart')} />
          <ThemedText type="small" themeColor="textSecondary">
            Demo: saving &amp; notifying the cook comes in Phase 7/10.
          </ThemedText>
        </>
      )}

      {status === 'ready' && !approved && (
        <>
          <ThemedText type="smallBold">
            {meal
              ? `${mealLine(meal)} (${countdown(meal.at, now)})`
              : 'No meal times set yet (add them in Cook & meal times)'}
          </ThemedText>

          {chosen.length === 0 && (
            <ThemedText type="small" themeColor="textSecondary">
              No dishes fit your food rules for a full meal yet.
            </ThemedText>
          )}

          {slots.map((s, index) => (
            <SlotView
              key={s.slot.kind}
              state={s}
              onSwap={() => swap(index)}
              onReason={(r) => giveReason(index, r)}
              onPick={(r) => pick(index, r)}
            />
          ))}

          {chosen.length > 0 && (
            <PrimaryButton label="✅ Approve this meal" color="#16A34A" onPress={approve} />
          )}
        </>
      )}
    </View>
  );
}

function SlotView({
  state,
  onSwap,
  onReason,
  onPick,
}: {
  state: SlotState;
  onSwap: () => void;
  onReason: (reason: SwapReason) => void;
  onPick: (choice: Recommendation) => void;
}) {
  const theme = useTheme();
  const { slot, current, remaining, skipped, swaps } = state;
  if (!current) return null;
  const lastSkipped = skipped[skipped.length - 1];
  const showList = swaps >= SWAPS_BEFORE_LIST;

  return (
    <View style={styles.slot}>
      <ThemedText type="small" themeColor="textSecondary">
        {slot.title}
      </ThemedText>

      <View style={[styles.row, { backgroundColor: theme.background }]}>
        <View style={[styles.swatch, { backgroundColor: COURSE_COLORS[current.dish.course_type] ?? '#555' }]} />
        <View style={styles.body}>
          <View style={styles.titleRow}>
            <ThemedText type="smallBold" style={styles.name}>
              {current.dish.name}
            </ThemedText>
            <ThemedText type="smallBold" style={styles.score}>
              {Math.round(current.score * 100)}% match
            </ThemedText>
          </View>
          <ThemedText type="small" themeColor="textSecondary">
            {labelOf(CUISINES, current.dish.cuisine)} · {labelOf(SPICE_LEVELS, current.dish.spice_level)}
          </ThemedText>
          <ThemedText type="small">{current.reason}</ThemedText>
          {!showList && (
            <Pressable
              onPress={onSwap}
              disabled={remaining.length === 0}
              hitSlop={6}
              style={({ pressed }) => [styles.swap, pressed && styles.pressed]}>
              <ThemedText type="small" style={remaining.length ? styles.swapLabel : styles.disabled}>
                {remaining.length ? '❌ Swap' : 'No more options'}
              </ThemedText>
            </Pressable>
          )}
        </View>
      </View>

      {lastSkipped && !lastSkipped.reason && (
        <View style={styles.chips}>
          <ThemedText type="small" themeColor="textSecondary">
            Why not {lastSkipped.name}? (optional)
          </ThemedText>
          <View style={styles.chipRow}>
            {SWAP_REASONS.map((r) => (
              <Pressable
                key={r}
                onPress={() => onReason(r)}
                style={({ pressed }) => [
                  styles.chip,
                  { backgroundColor: theme.backgroundSelected },
                  pressed && styles.pressed,
                ]}>
                <ThemedText type="small">{r}</ThemedText>
              </Pressable>
            ))}
          </View>
        </View>
      )}

      {skipped.length > 0 && (
        <ThemedText type="small" themeColor="textSecondary">
          Swapped out: {skipped.map((k) => (k.reason ? `${k.name} (${k.reason})` : k.name)).join(' · ')}
        </ThemedText>
      )}

      {showList && (
        <View style={styles.chips}>
          <ThemedText type="small" themeColor="textSecondary">
            {remaining.length ? 'Still not right? Pick one of these:' : 'No more options for this dish.'}
          </ThemedText>
          {remaining.slice(0, SHORT_LIST_SIZE).map((r) => (
            <Pressable
              key={r.dish.id}
              onPress={() => onPick(r)}
              style={({ pressed }) => [
                styles.option,
                { backgroundColor: theme.background },
                pressed && styles.pressed,
              ]}>
              <ThemedText type="small" style={styles.name}>
                {r.dish.name}
              </ThemedText>
              <ThemedText type="small" style={styles.score}>
                {Math.round(r.score * 100)}%
              </ThemedText>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    borderRadius: Spacing.three,
    padding: Spacing.three,
    gap: Spacing.two,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  link: {
    color: '#208AEF',
    fontWeight: 600,
  },
  approved: {
    fontWeight: 700,
  },
  slot: {
    gap: Spacing.one,
  },
  row: {
    flexDirection: 'row',
    borderRadius: 12,
    overflow: 'hidden',
  },
  swatch: {
    width: 8,
  },
  body: {
    flex: 1,
    padding: Spacing.two,
    gap: 2,
  },
  titleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  name: {
    flexShrink: 1,
  },
  score: {
    color: '#16A34A',
    fontWeight: 600,
  },
  swap: {
    alignSelf: 'flex-start',
    marginTop: Spacing.one,
    paddingVertical: Spacing.one,
  },
  swapLabel: {
    color: '#E5484D',
    fontWeight: 600,
  },
  disabled: {
    opacity: 0.5,
  },
  chips: {
    gap: Spacing.one,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.one,
  },
  chip: {
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.one,
    borderRadius: 999,
  },
  option: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: Spacing.two,
    padding: Spacing.two,
    borderRadius: 10,
  },
  pressed: {
    opacity: 0.6,
  },
});
