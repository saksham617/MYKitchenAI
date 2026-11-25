import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { COURSES, type Dish } from '@/lib/dishes';
import { CUISINES, SPICE_LEVELS } from '@/lib/onboarding';

const SELECTED = '#208AEF';

// Placeholder "photo" colour per course until real photos exist (#071).
const COURSE_COLORS: Record<string, string> = {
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

// One tappable dish tile: a coloured placeholder band (course name), the dish
// name, and its cuisine + spice level.
export function DishCard({
  dish,
  isSelected,
  isHealthPick = false,
  onPress,
  disabled = false,
}: {
  dish: Dish;
  isSelected: boolean;
  isHealthPick?: boolean;
  onPress: () => void;
  disabled?: boolean;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ selected: isSelected }}
      accessibilityLabel={dish.name}
      style={({ pressed }) => [
        styles.card,
        { backgroundColor: theme.backgroundElement, borderColor: isSelected ? SELECTED : 'transparent' },
        pressed && styles.pressed,
      ]}>
      <View style={[styles.band, { backgroundColor: COURSE_COLORS[dish.course_type] ?? '#555' }]}>
        <ThemedText type="small" style={styles.bandText}>
          {labelOf(COURSES, dish.course_type)}
        </ThemedText>
        {isSelected && <ThemedText style={styles.tick}>✓</ThemedText>}
      </View>
      <View style={styles.body}>
        <ThemedText type="smallBold">{dish.name}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {labelOf(CUISINES, dish.cuisine)} · {labelOf(SPICE_LEVELS, dish.spice_level)}
        </ThemedText>
        {isHealthPick && (
          <ThemedText type="small" style={styles.health}>
            Health pick
          </ThemedText>
        )}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    width: '48%',
    borderRadius: 12,
    borderWidth: 2,
    overflow: 'hidden',
  },
  band: {
    height: 56,
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.one,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  bandText: {
    color: '#ffffff',
    opacity: 0.9,
  },
  tick: {
    color: '#ffffff',
    fontWeight: 700,
  },
  body: {
    padding: Spacing.two,
    gap: 2,
  },
  health: {
    color: '#16A34A',
    fontWeight: 600,
  },
  pressed: {
    opacity: 0.7,
  },
});
