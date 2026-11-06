import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { Option } from '@/lib/onboarding';

const SELECTED = '#208AEF';

// A row of tappable options that wraps onto several lines. Whether one or
// many can be picked is up to the screen: it decides what `onToggle` does.
export function ChoiceChips({
  options,
  selected,
  onToggle,
  disabled = false,
}: {
  options: Option[];
  selected: string[];
  onToggle: (value: string) => void;
  disabled?: boolean;
}) {
  const theme = useTheme();
  return (
    <View style={styles.wrap}>
      {options.map((o) => {
        const isOn = selected.includes(o.value);
        return (
          <Pressable
            key={o.value}
            onPress={() => onToggle(o.value)}
            disabled={disabled}
            accessibilityRole="button"
            accessibilityState={{ selected: isOn }}
            style={({ pressed }) => [
              styles.chip,
              { backgroundColor: isOn ? SELECTED : theme.backgroundElement },
              pressed && styles.pressed,
            ]}>
            <ThemedText style={isOn ? styles.labelOn : undefined}>
              {isOn ? `✓ ${o.label}` : o.label}
            </ThemedText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  chip: {
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderRadius: 999,
  },
  labelOn: {
    color: '#ffffff',
    fontWeight: 600,
  },
  pressed: {
    opacity: 0.7,
  },
});
