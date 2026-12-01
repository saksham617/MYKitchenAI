import { Alert, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { spotTitle, type Item, type Spot } from '@/lib/inventory';

// The "⋯" menu for one Inventory item: move it to another spot, or remove it.
// Remove = "we don't keep this at all" (different from marking it Out).
export function ItemActionsSheet({
  item,
  spots,
  onMove,
  onRemove,
  onClose,
}: {
  item: Item | null;
  spots: Spot[];
  onMove: (item: Item, spotId: string) => void;
  onRemove: (item: Item) => void;
  onClose: () => void;
}) {
  const theme = useTheme();

  function confirmRemove(target: Item) {
    Alert.alert(
      `Remove ${target.name}?`,
      "Use this if you don't keep it at home at all. If it's just finished, mark it Out instead.",
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Remove', style: 'destructive', onPress: () => onRemove(target) },
      ],
    );
  }

  return (
    <Modal
      visible={item !== null}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}>
      <ThemedView style={styles.sheet}>
        <SafeAreaView style={styles.sheet} edges={['bottom']}>
          <View style={styles.header}>
            <ThemedText type="smallBold">{item?.name}</ThemedText>
            <Pressable onPress={onClose} hitSlop={12}>
              <ThemedText type="linkPrimary">Close</ThemedText>
            </Pressable>
          </View>
          {item && (
            <ScrollView contentContainerStyle={styles.content}>
              <ThemedText type="smallBold" themeColor="textSecondary">
                MOVE TO
              </ThemedText>
              {spots.map((s) => {
                const isHere = s.id === item.storage_zone_id;
                return (
                  <Pressable
                    key={s.id}
                    onPress={() => (isHere ? onClose() : onMove(item, s.id))}
                    accessibilityRole="button"
                    style={({ pressed }) => [
                      styles.row,
                      { backgroundColor: theme.backgroundElement },
                      pressed && styles.pressed,
                    ]}>
                    <ThemedText>{spotTitle(s)}</ThemedText>
                    {isHere && <ThemedText type="linkPrimary">✓</ThemedText>}
                  </Pressable>
                );
              })}
              <Pressable
                onPress={() => confirmRemove(item)}
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.row,
                  styles.remove,
                  { backgroundColor: theme.backgroundElement },
                  pressed && styles.pressed,
                ]}>
                <ThemedText style={styles.removeText}>Remove from your kitchen</ThemedText>
              </Pressable>
            </ScrollView>
          )}
        </SafeAreaView>
      </ThemedView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  sheet: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: Spacing.three,
  },
  content: {
    paddingHorizontal: Spacing.three,
    paddingBottom: Spacing.four,
    gap: Spacing.two,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.three,
    borderRadius: 12,
  },
  remove: {
    marginTop: Spacing.three,
  },
  removeText: {
    color: '#D64545',
    fontWeight: 600,
  },
  pressed: {
    opacity: 0.6,
  },
});
