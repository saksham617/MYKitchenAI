import { ActivityIndicator, Pressable, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';

export function PrimaryButton({
  label,
  onPress,
  isBusy = false,
  color = '#208AEF',
}: {
  label: string;
  onPress: () => void;
  isBusy?: boolean;
  color?: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={isBusy}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: color },
        (pressed || isBusy) && styles.pressed,
      ]}>
      {isBusy ? (
        <ActivityIndicator color="#ffffff" />
      ) : (
        <ThemedText style={styles.label}>{label}</ThemedText>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    paddingVertical: Spacing.three,
    borderRadius: Spacing.three,
    alignItems: 'center',
  },
  label: {
    color: '#ffffff',
    fontWeight: 700,
  },
  pressed: {
    opacity: 0.7,
  },
});
