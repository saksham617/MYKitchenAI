import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PrimaryButton } from '@/components/primary-button';
import { newDraftKey, StorageSpotsEditor } from '@/components/storage-spots-editor';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useHousehold } from '@/lib/household';
import {
  loadSpots,
  saveSpots,
  sizeLabel,
  spotLabel,
  STARTER_SPOTS,
  type Spot,
  type SpotDraft,
} from '@/lib/inventory';

// Inventory tab (Phase 6). Step 6.1: storage spots. The first time it's
// opened (no spots saved yet) it shows the setup with the usual spots
// pre-ticked; after that, the list of spots with an "Edit spots" button.
// Any member can set up and edit spots (Saksham, 2026-11-26).
export default function InventoryScreen() {
  const theme = useTheme();
  const { household } = useHousehold();
  const householdId = household?.id;

  const [spots, setSpots] = useState<Spot[] | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [isEditing, setIsEditing] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const reload = useCallback(async () => {
    if (!householdId) return;
    const result = await loadSpots(householdId);
    if (result) {
      setSpots(result);
      setStatus('ready');
    } else {
      setStatus('error');
    }
  }, [householdId]);

  // Reload whenever the tab comes into view (another member may have
  // changed the spots), but never while editing: that would reset the editor.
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

  const isSetup = status === 'ready' && spots?.length === 0;
  const card = [styles.card, { backgroundColor: theme.backgroundElement }];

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
              <ThemedText>Couldn&apos;t load your storage spots.</ThemedText>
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

          {status === 'ready' && spots && spots.length > 0 && isEditing && (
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

          {status === 'ready' && spots && spots.length > 0 && !isEditing && (
            <>
              <ThemedText type="smallBold" themeColor="textSecondary">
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
  spotRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  spotText: {
    flex: 1,
    gap: 2,
  },
});
