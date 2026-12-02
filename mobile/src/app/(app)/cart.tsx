import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { PrimaryButton } from '@/components/primary-button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useAuth } from '@/lib/auth';
import { buildCart, cartText, loadMealLines, shareCart, TIERS, type CartLine } from '@/lib/cart';
import { useHousehold } from '@/lib/household';
import { addItem, loadIngredients, loadItems, setItemState } from '@/lib/inventory';
import { useApprovedMeal } from '@/lib/plan-store';
import { loadRecommendInput, rankAll } from '@/lib/recommend';

// DEMO PROTOTYPE of Phase 9 (see lib/cart.ts): the tiered cart for today's
// approved meal. "Already got this" (#033) marks the item Available in
// Inventory; "Remove" only hides it from this cart view.
export default function CartScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { session } = useAuth();
  const { household } = useHousehold();
  const meal = useApprovedMeal();
  const userId = session?.user.id;
  const householdId = household?.id;

  const [lines, setLines] = useState<CartLine[]>([]);
  const [removed, setRemoved] = useState<Set<string>>(new Set());
  const [busyId, setBusyId] = useState<string | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const dishKey = meal?.dishes.map((d) => d.id).join(',') ?? '';

  const load = useCallback(async () => {
    if (!userId || !householdId) return;
    const dishIds = dishKey ? dishKey.split(',') : [];
    const [items, ingredients, input, mealLines] = await Promise.all([
      loadItems(householdId),
      loadIngredients(),
      loadRecommendInput(userId, householdId),
      loadMealLines(dishIds),
    ]);
    if (!items || !ingredients || !input || !mealLines) {
      setStatus('error');
      return;
    }
    setLines(
      buildCart({
        mealLines,
        items,
        ingredients,
        ranking: rankAll(input),
        ingredientsByDish: input.ingredientsByDish,
        approvedDishIds: dishIds,
      }),
    );
    setStatus('ready');
  }, [userId, householdId, dishKey]);

  // Rebuilt every time the screen comes into view, so it reflects Inventory.
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  async function gotIt(line: CartLine) {
    if (!householdId) return;
    setBusyId(line.ingredientId);
    setMessage(null);
    let itemId = line.item?.id;
    if (!itemId) {
      const added = await addItem(householdId, line.ingredientId);
      if (added.error) {
        setBusyId(null);
        setMessage(`Couldn't update your kitchen: ${added.error}`);
        return;
      }
      itemId = added.item?.id; // null = another member just added it
    }
    if (!itemId) {
      await load();
      setBusyId(null);
      return;
    }
    const error = await setItemState(itemId, 'available');
    setBusyId(null);
    if (error) {
      setMessage(`Couldn't update your kitchen: ${error}`);
      return;
    }
    await load(); // it is Available now, so it drops out of the cart
  }

  const visible = lines.filter((l) => !removed.has(l.ingredientId));
  const heading = meal ? `${meal.mealName} cart: ${meal.dishes.map((d) => d.name).join(', ')}` : 'Kitchen cart';
  const card = [styles.card, { backgroundColor: theme.backgroundElement }];

  return (
    <ThemedView style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={async () => {
              setIsRefreshing(true);
              await load();
              setIsRefreshing(false);
            }}
          />
        }>
        {meal ? (
          <View style={card}>
            <ThemedText type="smallBold">For your approved {meal.mealName.toLowerCase()}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {meal.dishes.map((d) => d.name).join(' · ')}
            </ThemedText>
          </View>
        ) : (
          <View style={card}>
            <ThemedText type="smallBold">No meal approved yet</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              Required items come from the meal you approve in Today&apos;s plan on Home. Until
              then this cart only shows what is running low (Restock) and what would unlock more
              dishes (Optional).
            </ThemedText>
            <PrimaryButton label="Go to Today's plan" onPress={() => router.back()} />
          </View>
        )}

        {status === 'loading' && <ThemedText themeColor="textSecondary">Building your cart…</ThemedText>}
        {status === 'error' && (
          <ThemedText style={styles.error}>
            Couldn&apos;t build the cart. Check your connection and pull down to retry.
          </ThemedText>
        )}
        {message && <ThemedText style={styles.error}>{message}</ThemedText>}

        {status === 'ready' &&
          TIERS.map((t) => {
            const mine = visible.filter((l) => l.tier === t.value);
            return (
              <View key={t.value} style={styles.tier}>
                <View style={styles.tierHeader}>
                  <View style={[styles.dot, { backgroundColor: t.color }]} />
                  <ThemedText type="smallBold">
                    {t.label.toUpperCase()} · {mine.length}
                  </ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">
                    {t.hint}
                  </ThemedText>
                </View>
                {mine.length === 0 && (
                  <ThemedText type="small" themeColor="textSecondary">
                    {t.value === 'required' && meal
                      ? 'Nothing to buy: your kitchen covers this meal.'
                      : 'Nothing here.'}
                  </ThemedText>
                )}
                {mine.map((l) => (
                  <View key={l.ingredientId} style={[styles.line, { borderLeftColor: t.color }, card]}>
                    <View style={styles.lineTop}>
                      <ThemedText type="smallBold" style={styles.flex}>
                        {l.name}
                      </ThemedText>
                      {l.quantity && <ThemedText type="small">{l.quantity}</ThemedText>}
                    </View>
                    <ThemedText type="small" themeColor="textSecondary">
                      {l.reason}
                    </ThemedText>
                    <View style={styles.actions}>
                      <Pressable
                        disabled={busyId === l.ingredientId}
                        onPress={() => gotIt(l)}
                        hitSlop={6}
                        style={({ pressed }) => pressed && styles.pressed}>
                        <ThemedText type="small" style={styles.gotIt}>
                          {busyId === l.ingredientId ? 'Updating…' : '✓ Already got this'}
                        </ThemedText>
                      </Pressable>
                      <Pressable
                        onPress={() => setRemoved((r) => new Set(r).add(l.ingredientId))}
                        hitSlop={6}
                        style={({ pressed }) => pressed && styles.pressed}>
                        <ThemedText type="small" themeColor="textSecondary">
                          Remove
                        </ThemedText>
                      </Pressable>
                    </View>
                  </View>
                ))}
              </View>
            );
          })}

        {status === 'ready' && visible.length > 0 && (
          <PrimaryButton
            label="Share on WhatsApp"
            color="#25A244"
            onPress={() => shareCart(cartText(visible, heading))}
          />
        )}
        {status === 'ready' && (
          <ThemedText type="small" themeColor="textSecondary">
            Demo: quantities are for a household of 4, there are no prices, and nothing is ordered.
            “Already got this” marks the item Available in Inventory; “Remove” only hides it here.
          </ThemedText>
        )}
      </ScrollView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, flexDirection: 'row', justifyContent: 'center' },
  content: {
    flexGrow: 1,
    maxWidth: MaxContentWidth,
    width: '100%',
    padding: Spacing.four,
    gap: Spacing.three,
  },
  card: { borderRadius: Spacing.three, padding: Spacing.three, gap: Spacing.two },
  tier: { gap: Spacing.two },
  tierHeader: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, flexWrap: 'wrap' },
  dot: { width: 10, height: 10, borderRadius: 5 },
  line: { borderLeftWidth: 4, gap: Spacing.one },
  lineTop: { flexDirection: 'row', justifyContent: 'space-between', gap: Spacing.two },
  flex: { flex: 1 },
  actions: { flexDirection: 'row', gap: Spacing.four, marginTop: Spacing.one },
  gotIt: { color: '#2E9E5B', fontWeight: 600 },
  error: { color: '#D64545' },
  pressed: { opacity: 0.6 },
});
