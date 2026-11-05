import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Platform, Pressable, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { dateToTime, formatTime, timeToDate } from '@/lib/times';

// One tappable time of day, e.g. "1:30 PM". `value` / `onChange` use the
// database's "HH:MM:SS" text. Read-only when `onChange` is missing.
//
// iPhone: the system's small time button that opens a wheel.
// Android: a button that opens the system clock dialog.
// Web: the picker library doesn't support web, so it just shows the time.
export function TimeField({
  value,
  onChange,
}: {
  value: string;
  onChange?: (value: string) => void;
}) {
  const theme = useTheme();

  if (!onChange || Platform.OS === 'web') {
    return <ThemedText style={styles.readOnly}>{formatTime(value)}</ThemedText>;
  }

  if (Platform.OS === 'ios') {
    return (
      <DateTimePicker
        value={timeToDate(value)}
        mode="time"
        display="compact"
        minuteInterval={5}
        onValueChange={(_event, date) => onChange(dateToTime(date))}
      />
    );
  }

  return (
    <Pressable
      onPress={() =>
        DateTimePickerAndroid.open({
          value: timeToDate(value),
          mode: 'time',
          is24Hour: false,
          onValueChange: (_event, date) => onChange(dateToTime(date)),
        })
      }
      style={({ pressed }) => [
        styles.androidButton,
        { backgroundColor: theme.backgroundSelected },
        pressed && styles.pressed,
      ]}>
      <ThemedText>{formatTime(value)}</ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  readOnly: {
    fontWeight: 600,
  },
  androidButton: {
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
    borderRadius: Spacing.two,
  },
  pressed: {
    opacity: 0.7,
  },
});
