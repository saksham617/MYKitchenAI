import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ItemActionsSheet } from '@/components/item-actions-sheet';
import { PrimaryButton } from '@/components/primary-button';
import { newDraftKey, StorageSpotsEditor } from '@/components/storage-spots-editor';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useHousehold } from '@/lib/household';
import {
  groupItemsBySpot,
  loadItems,
  loadSpots,
  moveItem,
  nextState,
  removeItem,
  saveSpots,
  setItemState,
  sizeLabel,
  spotLabel,
  STARTER_SPOTS,
  stateInfo,
  type Item,
  type ItemState,
  type Spot,
  type SpotDraft,
} from '@/lib/inventory';

// Inventory tab (Phase 6). The first time it's opened (no spots saved yet)
// it shows the storage-spot setup with the usual spots pre-ticked. After
// that: what's in the kitchen, grouped by spot (tap the state to cycle
// Available → Low → Out, "⋯" to move or remove), then the spots themselves.
// Any member can do all of this (Saksham, 2026-11-26 / 2026-11-29).
export default function InventoryScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { household } = useHousehold();
  const householdId = household?.id;

  const [spots, setSpots] = useState<Spot[] | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [isEditing, setIsEditing] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [menuItem, setMenuItem] = useState<Item | null>(null);

  const reload = useCallback(async () => {
    if (!householdId) return;
    const [s, i] = await Promise.all([loadSpots(householdId), loadItems(householdId)]);
    if (s && i) {
      setSpots(s);
      setItems(i);
      setStatus('ready');
    } else {
      setStatus('error');
    }
  }, [householdId]);

  // Reload whenever the tab comes into view (another member may have changed
  // things, or items were just added), but never while editing spots: that
  // would reset the editor.
  useFocusEffect(
    useCallback(() => {
      if (!isEditing) reload();
    }, [reload, isEditing]),
  );

  async function pullToRefresh() {
    setIsRefreshing(true);
    await reload();
    setIsRefreshing(false);
  }

  async function save(drafts: SpotDraft[]) {
    if (!householdId || !spots) return 'No household loaded.';
    const message = await saveSpots(householdId, spots, drafts);
    // Reload either way, so the screen shows what really got saved.
    await reload();
    if (!message) setIsEditing(false);
    return message;
  }

  // Tapping the state pill: the screen changes at once, the save follows.
  // Fast repeated taps are saved one after another (latest wins), so the
  // database always ends on what the screen shows.
  const wanted = useRef(new Map<string, ItemState>());
  const saving = useRef(new Set<string>());

  async function flushState(itemId: string) {
    if (saving.current.has(itemId)) return;
    saving.current.add(itemId);
    try {
      for (;;) {
        const state = wanted.current.get(itemId);
        if (!state) break;
        const message = await setItemState(itemId, state);
        if (message) {
          wanted.current.delete(itemId);
          Alert.alert("Couldn't save that", message);
          await reload();
          break;
        }
        if (wanted.current.get(itemId) === state) {
          wanted.current.delete(itemId);
          break;
        }
      }
    } finally {
      saving.current.delete(itemId);
    }
  }

  function cycle(item: Item) {
    const state = nextState(item.state);
    setItems((prev) => prev.map((i) => (i.id === item.id ? { ...i, state } : i)));
    wanted.current.set(item.id, state);
    flushState(item.id);
  }

  async function move(item: Item, spotId: string) {
    setMenuItem(null);
    setItems((prev) => prev.map((i) => (i.id === item.id ? { ...i, storage_zone_id: spotId } : i)));
    const message = await moveItem(item.id, spotId);
    if (message) {
      Alert.alert("Couldn't move it", message);
      await reload();
    }
  }

  async function remove(item: Item) {
    setMenuItem(null);
    setItems((prev) => prev.filter((i) => i.id !== item.id));
    const message = await removeItem(item.id);
    if (message) {
      Alert.alert("Couldn't remove it", message);
      await reload();
    }
  }

  const isSetup = status === 'ready' && spots?.length === 0;
  const hasSpots = status === 'ready' && spots !== null && spots.length > 0;
  const card = [styles.card, { backgroundColor: theme.backgroundElement }];
  const groups = spots ? groupItemsBySpot(items, spots) : [];

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            isEditing || isSetup ? undefined : (
              <RefreshControl refreshing={isRefreshing} onRefresh={pullToRefresh} />
            )
          }>
          <ThemedText type="subtitle">Inventory</ThemedText>

          {status === 'loading' && <ThemedText themeColor="textSecondary">Loading…</ThemedText>}

          {status === 'error' && (
            <View style={card}>
              <ThemedText>Couldn&apos;t load your inventory.</ThemedText>
              <ThemedText themeColor="textSecondary">Check your internet connection.</ThemedText>
              <PrimaryButton label="Try again" onPress={reload} />
            </View>
          )}

          {isSetup && (
            <>
              <ThemedText themeColor="textSecondary">
                Where do you keep food? We&apos;ve ticked the usual spots. Change the sizes, remove
                any you don&apos;t have, or add more.
              </ThemedText>
              <StorageSpotsEditor
                initial={STARTER_SPOTS.map((s) => ({ ...s, key: newDraftKey(), note: '' }))}
                saveLabel="Save my spots"
                onSave={save}
              />
            </>
          )}

          {hasSpots && isEditing && (
            <>
              <ThemedText themeColor="textSecondary">
                Things kept in a spot you remove move to a similar spot, if you have one.
              </ThemedText>
              <StorageSpotsEditor
                initial={spots.map((s) => ({
                  key: s.id,
                  id: s.id,
                  zone_type: s.zone_type,
                  rough_size: s.rough_size,
                  note: s.note ?? '',
                }))}
                saveLabel="Save changes"
                onSave={save}
                onCancel={() => setIsEditing(false)}
              />
            </>
          )}

          {hasSpots && !isEditing && (
            <>
              <PrimaryButton label="+ Add items" onPress={() => router.push('/inventory-add')} />
              {/* DEMO (branch demo-ml): tiered cart, see lib/cart.ts */}
              <PrimaryButton label="🛒 Shopping cart" color="#6E56CF" onPress={() => router.push('/cart')} />
              {/* DEMO (branch demo-ml): image classifier, see lib/scan.ts */}
              <PrimaryButton
                label="📷 Scan an item"
                color="#2E9E5B"
                onPress={() => router.push('/scan')}
              />

              {items.length === 0 ? (
                <View style={card}>
                  <ThemedText>Nothing added yet.</ThemedText>
                  <ThemedText themeColor="textSecondary">
                    Add what you have at home. Later, tap an item to mark it Low or Out.
                  </ThemedText>
                </View>
              ) : (
                <ThemedText type="small" themeColor="textSecondary">
                  Tap Available / Low / Out to change it.
                </ThemedText>
              )}

              {groups.map((g) => (
                <View key={g.key} style={styles.group}>
                  <ThemedText type="smallBold" themeColor="textSecondary">
                    {g.title.toUpperCase()}
                  </ThemedText>
                  {g.items.map((item) => {
                    const info = stateInfo(item.state);
                    return (
                      <View key={item.id} style={[card, styles.itemRow]}>
                        <ThemedText style={styles.itemName}>{item.name}</ThemedText>
                        <Pressable
                          onPress={() => cycle(item)}
                          hitSlop={6}
                          accessibilityRole="button"
                          accessibilityLabel={`${item.name}: ${info.label}. Tap to change.`}
                          style={({ pressed }) => [
                            styles.pill,
                            { backgroundColor: info.color },
                            pressed && styles.pressed,
                          ]}>
                          <ThemedText type="smallBold" style={styles.pillText}>
                            {info.label}
                          </ThemedText>
                        </Pressable>
                        <Pressable
                          onPress={() => setMenuItem(item)}
                          hitSlop={10}
                          accessibilityRole="button"
                          accessibilityLabel={`More options for ${item.name}`}
                          style={({ pressed }) => [styles.more, pressed && styles.pressed]}>
                          <ThemedText type="smallBold" themeColor="textSecondary">
                            ⋯
                          </ThemedText>
                        </Pressable>
                      </View>
                    );
                  })}
                </View>
              ))}

              <ThemedText type="smallBold" themeColor="textSecondary" style={styles.spotsHeader}>
                YOUR STORAGE SPOTS
              </ThemedText>
              {spots.map((s) => (
                <View key={s.id} style={[card, styles.spotRow]}>
                  <View style={styles.spotText}>
                    <ThemedText type="smallBold">{spotLabel(s.zone_type)}</ThemedText>
                    {s.note && (
                      <ThemedText type="small" themeColor="textSecondary">
                        {s.note}
                      </ThemedText>
                    )}
                  </View>
                  <ThemedText type="small" themeColor="textSecondary">
                    {sizeLabel(s.rough_size)}
                  </ThemedText>
                </View>
              ))}
              <PrimaryButton label="Edit spots" color="#6E56CF" onPress={() => setIsEditing(true)} />
            </>
          )}
        </ScrollView>
      </SafeAreaView>

      <ItemActionsSheet
        item={menuItem}
        spots={spots ?? []}
        onMove={move}
        onRemove={remove}
        onClose={() => setMenuItem(null)}
      />
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'center',
  },
  safeArea: {
    flex: 1,
    maxWidth: MaxContentWidth,
  },
  content: {
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.three,
    paddingBottom: BottomTabInset + Spacing.four,
    gap: Spacing.three,
  },
  card: {
    padding: Spacing.three,
    borderRadius: Spacing.three,
    gap: Spacing.two,
  },
  group: {
    gap: Spacing.two,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: Spacing.two,
  },
  itemName: {
    flex: 1,
  },
  pill: {
    minWidth: 88,
    alignItems: 'center',
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.one + 2,
    borderRadius: 999,
  },
  pillText: {
    color: '#ffffff',
  },
  more: {
    paddingLeft: Spacing.three,
    paddingVertical: Spacing.one,
  },
  spotsHeader: {
    marginTop: Spacing.three,
  },
  spotRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  spotText: {
    flex: 1,
    gap: 2,
  },
  pressed: {
    opacity: 0.7,
  },
});
