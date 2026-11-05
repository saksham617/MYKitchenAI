import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { PrimaryButton } from '@/components/primary-button';
import { ThemedText } from '@/components/themed-text';
import { TimeField } from '@/components/time-field';
import { Spacing } from '@/constants/theme';
import { supabase } from '@/lib/supabase';
import { sortTimes } from '@/lib/times';

// Matches the limit in set_cook_arrival_times().
const MAX_ARRIVAL_TIMES = 4;

// Times offered when the admin taps "Add arrival time": morning prep first,
// then evening prep, then anything else. Just a starting point to edit.
const SUGGESTED_ARRIVALS = ['07:00:00', '17:30:00', '12:00:00', '20:00:00'];

// The active cook's arrival times for this household (#021, #074). Only the
// admin edits them (#055); everyone else gets a read-only list.
//
// Kept as a standalone piece so onboarding can reuse it later with its own
// button label (e.g. "Next") and its own `onSaved` (e.g. go to the next step).
export function ArrivalTimesEditor({
  initialTimes,
  canEdit,
  onSaved,
  saveLabel = 'Save arrival times',
}: {
  initialTimes: string[];
  canEdit: boolean;
  onSaved?: (times: string[]) => void;
  saveLabel?: string;
}) {
  const [times, setTimes] = useState(initialTimes);
  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState<{ text: string; isError: boolean } | null>(null);

  function edit(next: string[]) {
    setTimes(next);
    setMessage(null);
  }

  function addTime() {
    const suggestion = SUGGESTED_ARRIVALS.find((t) => !times.includes(t)) ?? '12:00:00';
    edit([...times, suggestion]);
  }

  async function save() {
    setIsSaving(true);
    const { error } = await supabase.rpc('set_cook_arrival_times', { arrival_times: times });
    setIsSaving(false);
    if (error) {
      setMessage({ text: error.message, isError: true });
      return;
    }
    // The database sorts them and drops duplicates; show the same here.
    const saved = sortTimes([...new Set(times)]);
    setTimes(saved);
    setMessage({ text: 'Saved', isError: false });
    onSaved?.(saved);
  }

  if (!canEdit) {
    return times.length === 0 ? (
      <ThemedText themeColor="textSecondary">
        Not set yet — your household admin will add them.
      </ThemedText>
    ) : (
      <View style={styles.list}>
        {times.map((time) => (
          <TimeField key={time} value={time} />
        ))}
      </View>
    );
  }

  return (
    <View style={styles.list}>
      {times.length === 0 && (
        <ThemedText themeColor="textSecondary">
          No arrival times yet. Until you add one, your meal times are used instead.
        </ThemedText>
      )}
      {times.map((time, index) => (
        <View key={index} style={styles.row}>
          <ThemedText>Arrives at</ThemedText>
          <View style={styles.rowEnd}>
            <TimeField
              value={time}
              onChange={(value) => edit(times.map((t, i) => (i === index ? value : t)))}
            />
            <RemoveButton onPress={() => edit(times.filter((_, i) => i !== index))} />
          </View>
        </View>
      ))}
      {times.length < MAX_ARRIVAL_TIMES && (
        <Pressable onPress={addTime} style={({ pressed }) => pressed && styles.pressed}>
          <ThemedText type="linkPrimary">+ Add arrival time</ThemedText>
        </Pressable>
      )}
      <PrimaryButton label={saveLabel} onPress={save} isBusy={isSaving} />
      {message && (
        <ThemedText style={message.isError ? styles.error : styles.success}>{message.text}</ThemedText>
      )}
    </View>
  );
}

export function RemoveButton({ onPress }: { onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={Spacing.two}
      accessibilityLabel="Remove"
      style={({ pressed }) => [styles.remove, pressed && styles.pressed]}>
      <ThemedText themeColor="textSecondary">✕</ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  list: {
    gap: Spacing.three,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  rowEnd: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  remove: {
    paddingHorizontal: Spacing.two,
  },
  error: {
    color: '#E5484D',
  },
  success: {
    color: '#30A46C',
  },
  pressed: {
    opacity: 0.7,
  },
});
