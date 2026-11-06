import { useState } from 'react';
import { Modal, Pressable, SectionList, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { REGION_ZONES, regionLabel } from '@/lib/onboarding';

const SECTIONS = REGION_ZONES.map((z) => ({ title: z.zone, data: z.regions }));

// "Which state do you live in?" (#064): a field that opens the full list of
// states and union territories, grouped under zone headers to make it easier
// to scroll. Only the state/UT itself is saved.
export function RegionPicker({
  value,
  onChange,
  disabled = false,
}: {
  value: string | null;
  onChange: (region: string) => void;
  disabled?: boolean;
}) {
  const theme = useTheme();
  const [isOpen, setIsOpen] = useState(false);
  const label = regionLabel(value);

  return (
    <>
      <Pressable
        onPress={() => setIsOpen(true)}
        disabled={disabled}
        accessibilityRole="button"
        style={({ pressed }) => [
          styles.field,
          { backgroundColor: theme.backgroundElement },
          pressed && styles.pressed,
        ]}>
        <ThemedText themeColor={label ? 'text' : 'textSecondary'}>
          {label ?? 'Choose your state'}
        </ThemedText>
        <ThemedText themeColor="textSecondary">›</ThemedText>
      </Pressable>

      <Modal
        visible={isOpen}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setIsOpen(false)}>
        <ThemedView style={styles.sheet}>
          <SafeAreaView style={styles.sheet} edges={['bottom']}>
            <View style={styles.sheetHeader}>
              <ThemedText type="smallBold">Choose your state</ThemedText>
              <Pressable onPress={() => setIsOpen(false)} hitSlop={12}>
                <ThemedText type="linkPrimary">Close</ThemedText>
              </Pressable>
            </View>
            <SectionList
              sections={SECTIONS}
              keyExtractor={(item) => item.value}
              stickySectionHeadersEnabled
              renderSectionHeader={({ section }) => (
                <ThemedView style={[styles.zone, { backgroundColor: theme.backgroundElement }]}>
                  <ThemedText type="smallBold" themeColor="textSecondary">
                    {section.title.toUpperCase()}
                  </ThemedText>
                </ThemedView>
              )}
              renderItem={({ item }) => (
                <Pressable
                  onPress={() => {
                    onChange(item.value);
                    setIsOpen(false);
                  }}
                  style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
                  <ThemedText>{item.label}</ThemedText>
                  {item.value === value && <ThemedText type="linkPrimary">✓</ThemedText>}
                </Pressable>
              )}
            />
          </SafeAreaView>
        </ThemedView>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  field: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.three,
    borderRadius: Spacing.three,
  },
  sheet: {
    flex: 1,
  },
  sheetHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: Spacing.three,
  },
  zone: {
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.one,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.three,
  },
  pressed: {
    opacity: 0.6,
  },
});
