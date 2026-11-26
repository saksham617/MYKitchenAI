import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { CUISINES, SPICE_LEVELS } from '@/lib/onboarding';
import { loadRecommendations, type RecommendResult } from '@/lib/recommend';

// DEMO PROTOTYPE of Phase 8 (2026-11-26): "Recommended for you" on member
// Home. Read-only; the scoring lives in lib/recommend.ts.

export const COURSE_COLORS: Record<string, string> = {
  dal: '#B45309',
  sabzi: '#15803D',
  rice: '#A16207',
  roti: '#9A3412',
  non_veg_curry: '#B91C1C',
  side: '#0E7490',
  standalone_main: '#6D28D9',
};

function labelOf(options: { value: string; label: string }[], value: string) {
  return options.find((o) => o.value === value)?.label ?? value;
}

export function RecommendedDishes({ userId, householdId }: { userId: string; householdId: string }) {
  const theme = useTheme();
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [result, setResult] = useState<RecommendResult | null>(null);

  const run = useCallback(async () => {
    setStatus('loading');
    const r = await loadRecommendations(userId, householdId);
    setResult(r);
    setStatus(r ? 'ready' : 'error');
  }, [userId, householdId]);

  useEffect(() => {
    let isStale = false;
    loadRecommendations(userId, householdId).then((r) => {
      if (isStale) return;
      setResult(r);
      setStatus(r ? 'ready' : 'error');
    });
    return () => {
      isStale = true;
    };
  }, [userId, householdId]);

  return (
    <View style={[styles.section, { backgroundColor: theme.backgroundElement }]}>
      <View style={styles.header}>
        <ThemedText type="smallBold">Recommended for you</ThemedText>
        <Pressable onPress={run} disabled={status === 'loading'} hitSlop={8}>
          <ThemedText type="small" style={styles.link}>
            Refresh
          </ThemedText>
        </Pressable>
      </View>

      {status === 'loading' && <ActivityIndicator />}

      {status === 'error' && (
        <ThemedText type="small" themeColor="textSecondary">
          Couldn&apos;t load suggestions. Check your connection and tap Refresh.
        </ThemedText>
      )}

      {status === 'ready' && result && (
        <>
          <ThemedText type="small" themeColor="textSecondary">
            {result.basedOnLikes > 0
              ? `Based on ${result.basedOnLikes} dish${result.basedOnLikes === 1 ? '' : 'es'} you liked`
              : "Based on your household's cuisine and Health Mode (pick dishes you like for better matches)"}
          </ThemedText>
          {result.recommendations.length === 0 && (
            <ThemedText type="small" themeColor="textSecondary">
              No new dishes fit your food rules right now.
            </ThemedText>
          )}
          {result.recommendations.map(({ dish, score, reason }) => (
            <View key={dish.id} style={[styles.row, { backgroundColor: theme.background }]}>
              <View style={[styles.swatch, { backgroundColor: COURSE_COLORS[dish.course_type] ?? '#555' }]} />
              <View style={styles.body}>
                <View style={styles.titleRow}>
                  <ThemedText type="smallBold" style={styles.name}>
                    {dish.name}
                  </ThemedText>
                  <ThemedText type="smallBold" style={styles.score}>
                    {Math.round(score * 100)}% match
                  </ThemedText>
                </View>
                <ThemedText type="small" themeColor="textSecondary">
                  {labelOf(CUISINES, dish.cuisine)} · {labelOf(SPICE_LEVELS, dish.spice_level)}
                </ThemedText>
                <ThemedText type="small">{reason}</ThemedText>
              </View>
            </View>
          ))}
        </>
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
  },
});
