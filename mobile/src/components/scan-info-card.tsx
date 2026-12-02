import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { PrimaryButton } from '@/components/primary-button';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import healthData from '@/data/health-facts.json';
import similarData from '@/data/ingredient-similar.json';
import {
  addItem,
  loadIngredients,
  loadItems,
  setItemState,
  stateInfo,
  type Ingredient,
  type Item,
} from '@/lib/inventory';
import { HEALTH_FOCUSES } from '@/lib/onboarding';
import { loadRecommendInput, rankAll, type Recommendation } from '@/lib/recommend';

// DEMO (branch demo-ml, Stage 4): what you see after a scan is confirmed.
//   1. Health facts: a fixed, hand-written JSON (data/health-facts.json), no AI.
//   2. Cook with it: the recommender's ranking, filtered to dishes that use it.
//   3. Similar ingredients: PPMI + SVD embeddings computed offline from the
//      catalog's recipes (ml/embeddings.py -> data/ingredient-similar.json),
//      plus a 2-D PCA map of them.
//   4. Add to my kitchen: the normal Inventory insert.

type Facts = (typeof healthData.facts)[keyof typeof healthData.facts];
type SimilarEntry = {
  x: number;
  y: number;
  category: string;
  recipes: number;
  similar: { name: string; score: number }[];
};
const SIMILAR = similarData.ingredients as Record<string, SimilarEntry>;

const MIN_SIMILARITY = 0.3; // below this the "similar" pick isn't meaningful
const FEW_DISHES = 5; // fewer dishes than this = weak evidence, said out loud

type CookWith = { rec: Recommendation; missing: number };

export function ScanInfoCard({
  ingredientName,
  userId,
  householdId,
}: {
  ingredientName: string;
  userId: string;
  householdId: string;
}) {
  const theme = useTheme();
  const [ingredient, setIngredient] = useState<Ingredient | null>(null);
  const [item, setItem] = useState<Item | null>(null);
  const [cookWith, setCookWith] = useState<CookWith[] | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let stale = false;
    (async () => {
      const [ingredients, items, input] = await Promise.all([
        loadIngredients(),
        loadItems(householdId),
        loadRecommendInput(userId, householdId),
      ]);
      if (stale) return;
      if (!ingredients || !items || !input) {
        setStatus('error');
        return;
      }
      const found = ingredients.find((g) => g.name === ingredientName) ?? null;
      setIngredient(found);
      setItem(found ? (items.find((i) => i.ingredient_id === found.id) ?? null) : null);
      if (found) {
        const have = new Set(items.filter((i) => i.state === 'available').map((i) => i.ingredient_id));
        setCookWith(
          rankAll(input)
            .filter((r) => (input.ingredientsByDish.get(r.dish.id) ?? []).includes(found.id))
            .slice(0, 3)
            .map((rec) => ({
              rec,
              missing: [...new Set(input.ingredientsByDish.get(rec.dish.id) ?? [])].filter(
                (id) => id !== found.id && !have.has(id),
              ).length,
            })),
        );
      }
      setStatus('ready');
    })();
    return () => {
      stale = true;
    };
  }, [ingredientName, userId, householdId]);

  async function addToKitchen() {
    if (!ingredient) return;
    setBusy(true);
    setMessage(null);
    const r = await addItem(householdId, ingredient.id);
    if (r.error) {
      setMessage(`Couldn't add it: ${r.error}`);
    } else {
      const items = await loadItems(householdId);
      setItem(items?.find((i) => i.ingredient_id === ingredient.id) ?? r.item);
    }
    setBusy(false);
  }

  async function markAvailable() {
    if (!item) return;
    setBusy(true);
    setMessage(null);
    const error = await setItemState(item.id, 'available');
    if (error) setMessage(`Couldn't update it: ${error}`);
    else setItem({ ...item, state: 'available' });
    setBusy(false);
  }

  const facts: Facts | undefined = (healthData.facts as Record<string, Facts>)[ingredientName];
  const sim = SIMILAR[ingredientName];
  const alike = sim?.similar.filter((s) => s.score >= MIN_SIMILARITY).slice(0, 4) ?? [];
  const card = [styles.card, { backgroundColor: theme.backgroundElement }];

  return (
    <>
      <View style={card}>
        <ThemedText type="subtitle" style={styles.title}>
          {ingredientName}
        </ThemedText>

        {status === 'loading' && <ActivityIndicator />}
        {status === 'error' && (
          <ThemedText style={styles.error}>
            Couldn&apos;t load your kitchen. Check your connection and scan again.
          </ThemedText>
        )}

        {status === 'ready' && !ingredient && (
          <ThemedText themeColor="textSecondary">
            This isn&apos;t in the ingredient catalog, so it can&apos;t be added.
          </ThemedText>
        )}

        {status === 'ready' && ingredient && (
          <>
            {item ? (
              <View style={styles.rowGap}>
                <ThemedText>
                  In your kitchen:{' '}
                  <ThemedText style={{ color: stateInfo(item.state).color, fontWeight: 700 }}>
                    {stateInfo(item.state).label}
                  </ThemedText>
                </ThemedText>
                {item.state !== 'available' && (
                  <PrimaryButton
                    label="Mark as Available"
                    color="#2E9E5B"
                    onPress={markAvailable}
                    isBusy={busy}
                  />
                )}
              </View>
            ) : (
              <PrimaryButton
                label="➕ Add to my kitchen"
                color="#2E9E5B"
                onPress={addToKitchen}
                isBusy={busy}
              />
            )}
            {message && <ThemedText style={styles.error}>{message}</ThemedText>}
          </>
        )}
      </View>

      <View style={card}>
        <ThemedText type="smallBold">Health facts (per 100 g, raw)</ThemedText>
        {facts ? (
          <>
            <View style={styles.statRow}>
              <Stat label="Calories" value={`${facts.kcal}`} />
              <Stat label="Protein" value={`${facts.protein_g} g`} />
              <Stat label="Fibre" value={`${facts.fibre_g} g`} />
              <Stat label="Carbs" value={`${facts.carbs_g} g`} />
            </View>
            <ThemedText type="small">Rich in: {facts.rich_in.join(', ')}</ThemedText>
            <ThemedText type="small">{facts.fact}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              Tip: {facts.cooking_tip}
            </ThemedText>
            {facts.health_mode_fits.length > 0 && (
              <ThemedText type="small" themeColor="textSecondary">
                Fits Health Mode focus:{' '}
                {facts.health_mode_fits
                  .map((f) => HEALTH_FOCUSES.find((h) => h.value === f)?.label ?? f)
                  .join(', ')}
              </ThemedText>
            )}
            <ThemedText type="small" themeColor="textSecondary">
              {healthData.meta.disclaimer}
            </ThemedText>
          </>
        ) : (
          <ThemedText type="small" themeColor="textSecondary">
            No health facts written for this one yet.
          </ThemedText>
        )}
      </View>

      <View style={card}>
        <ThemedText type="smallBold">Cook with it</ThemedText>
        {status === 'loading' && <ActivityIndicator />}
        {status === 'ready' && cookWith && cookWith.length === 0 && (
          <ThemedText type="small" themeColor="textSecondary">
            No dish in the catalog that fits your food rules uses it yet.
          </ThemedText>
        )}
        {cookWith?.map(({ rec, missing }) => (
          <View key={rec.dish.id} style={[styles.dish, { backgroundColor: theme.background }]}>
            <View style={styles.titleRow}>
              <ThemedText type="smallBold" style={styles.flex}>
                {rec.dish.name}
              </ThemedText>
              <ThemedText type="smallBold" style={styles.score}>
                {Math.round(rec.score * 100)}% match
              </ThemedText>
            </View>
            <ThemedText type="small" themeColor="textSecondary">
              {rec.reason}
            </ThemedText>
            <ThemedText type="small">
              {missing === 0
                ? 'You have everything else for it.'
                : `${missing} more item${missing === 1 ? '' : 's'} to get.`}
            </ThemedText>
          </View>
        ))}
      </View>

      <View style={card}>
        <ThemedText type="smallBold">Similar ingredients</ThemedText>
        {!sim && (
          <ThemedText type="small" themeColor="textSecondary">
            Too few dishes use it to compare.
          </ThemedText>
        )}
        {sim && (
          <>
            {alike.length === 0 ? (
              <ThemedText type="small" themeColor="textSecondary">
                Nothing in the catalog is used in clearly similar dishes.
              </ThemedText>
            ) : (
              alike.map((s) => (
                <View key={s.name} style={styles.titleRow}>
                  <ThemedText type="small" style={styles.flex}>
                    {s.name}
                  </ThemedText>
                  <ThemedText type="smallBold">{Math.round(s.score * 100)}% similar</ThemedText>
                </View>
              ))
            )}
            <ThemedText type="small" themeColor="textSecondary">
              Based on the {sim.recipes} dishes that use it.
              {sim.recipes < FEW_DISHES ? ' That is few, so treat this as a rough guide.' : ''}
            </ThemedText>
            <EmbeddingMap name={ingredientName} neighbours={alike.map((a) => a.name)} />
            <ThemedText type="small" themeColor="textSecondary">
              Ingredients used in similar dishes sit close together (PPMI + SVD, then PCA to 2-D;
              the map keeps about {Math.round(similarData.meta.pca_explained_variance * 100)}% of
              the information).
            </ThemedText>
          </>
        )}
      </View>
    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <ThemedText type="smallBold">{value}</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        {label}
      </ThemedText>
    </View>
  );
}

const MAP_HEIGHT = 240;
const PAD = 0.06; // keeps dots and labels off the edge

// The PCA map: every ingredient is a faint dot, the scanned one is blue, its
// similar ones are green and named.
function EmbeddingMap({ name, neighbours }: { name: string; neighbours: string[] }) {
  const theme = useTheme();
  const place = (e: SimilarEntry) =>
    ({
      left: `${(PAD + e.x * (1 - 2 * PAD)) * 100}%`,
      top: `${(PAD + (1 - e.y) * (1 - 2 * PAD)) * 100}%`,
    }) as const;
  const named = [name, ...neighbours];
  return (
    <View style={[styles.map, { backgroundColor: theme.background }]}>
      {Object.entries(SIMILAR)
        .filter(([n]) => !named.includes(n))
        .map(([n, e]) => (
          <View
            key={n}
            style={[styles.faint, place(e), { backgroundColor: e.category === 'perishable' ? '#9BD3B1' : '#C9C9C9' }]}
          />
        ))}
      {named.map((n, i) => {
        const e = SIMILAR[n];
        if (!e) return null;
        const me = i === 0;
        return (
          <View key={n} style={[styles.marker, place(e)]}>
            <View style={[styles.dotBig, { backgroundColor: me ? '#208AEF' : '#2E9E5B' }]} />
            <ThemedText type="small" style={[styles.label, me && styles.bold]}>
              {n.split(' (')[0]}
            </ThemedText>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: Spacing.three, padding: Spacing.three, gap: Spacing.two },
  title: { fontSize: 28, lineHeight: 34 },
  rowGap: { gap: Spacing.two },
  statRow: { flexDirection: 'row', justifyContent: 'space-between' },
  stat: { alignItems: 'center', flex: 1 },
  dish: { borderRadius: 12, padding: Spacing.two, gap: 2 },
  titleRow: { flexDirection: 'row', justifyContent: 'space-between', gap: Spacing.two },
  flex: { flex: 1 },
  score: { color: '#16A34A' },
  error: { color: '#D64545' },
  bold: { fontWeight: 700 },
  map: { height: MAP_HEIGHT, borderRadius: 12, overflow: 'hidden' },
  faint: { position: 'absolute', width: 7, height: 7, borderRadius: 4, opacity: 0.7 },
  marker: { position: 'absolute', flexDirection: 'row', alignItems: 'center', gap: 3 },
  dotBig: { width: 12, height: 12, borderRadius: 6 },
  label: { fontSize: 11, lineHeight: 14 },
});
