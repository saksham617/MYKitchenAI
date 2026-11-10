import { useImperativeHandle, useState, type Ref } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { RemoveButton } from '@/components/arrival-times-editor';
import { PrimaryButton } from '@/components/primary-button';
import { ThemedText } from '@/components/themed-text';
import { TimeField } from '@/components/time-field';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { supabase } from '@/lib/supabase';

export type MealTime = {
  // Missing for a row that hasn't been saved yet.
  id?: string;
  label: string;
  // "HH:MM:SS"
  target_time: string;
};

// Matches the limit in set_household_meal_times().
const MAX_MEAL_TIMES = 4;
// Matches the database's label length check.
const LABEL_MAX = 30;

// Shown (not saved) when a household has no meal times yet. The admin can
// change or delete any of them before tapping Save. Labels are free text for
// now — whether they should become a fixed list is an open Phase 10 question
// (see CLAUDE.md).
export const SUGGESTED_MEAL_TIMES: MealTime[] = [
  { label: 'Breakfast', target_time: '08:30:00' },
  { label: 'Lunch', target_time: '13:30:00' },
  { label: 'Dinner', target_time: '20:30:00' },
];

// Loads the household's current (active) meal times, earliest first.
export async function loadMealTimes(householdId: string) {
  return supabase
    .from('household_meal_time')
    .select('id, label, target_time')
    .eq('household_id', householdId)
    .eq('active', true)
    .order('target_time');
}

type Row = MealTime & { key: number };

// Lets a parent screen save the editor with its own button (onboarding's
// Next). `save` returns true if it worked; errors show inside the editor.
export type MealTimesEditorHandle = {
  save: () => Promise<boolean>;
  isEmpty: () => boolean;
};

// Gives each on-screen row its own id, so typing in one row never jumps to
// another when rows are removed. Not saved anywhere.
let lastRowKey = 0;
function withKeys(list: MealTime[]): Row[] {
  return list.map((m) => ({ ...m, key: ++lastRowKey }));
}

// The household's own meal times (#045): what the countdown is anchored to
// when there's no cook or the cook's arrival times aren't set (#074). Only
// the admin edits them (#075); everyone else gets a read-only list.
//
// Kept as a standalone piece so onboarding can reuse it later with its own
// button label (e.g. "Next") and its own `onSaved` (e.g. go to the next step).
export function MealTimesEditor({
  householdId,
  initialMealTimes,
  canEdit,
  onSaved,
  saveLabel = 'Save meal times',
  showSaveButton = true,
  ref,
}: {
  householdId: string;
  initialMealTimes: MealTime[];
  canEdit: boolean;
  onSaved?: (mealTimes: MealTime[]) => void;
  saveLabel?: string;
  showSaveButton?: boolean;
  ref?: Ref<MealTimesEditorHandle>;
}) {
  const theme = useTheme();
  const isShowingSuggestions = canEdit && initialMealTimes.length === 0;
  const [rows, setRows] = useState<Row[]>(() =>
    withKeys(isShowingSuggestions ? SUGGESTED_MEAL_TIMES : initialMealTimes),
  );
  const [hasSaved, setHasSaved] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState<{ text: string; isError: boolean } | null>(null);

  function edit(next: Row[]) {
    setRows(next);
    setMessage(null);
  }

  function update(key: number, change: Partial<MealTime>) {
    edit(rows.map((row) => (row.key === key ? { ...row, ...change } : row)));
  }

  function addRow() {
    edit([...rows, ...withKeys([{ label: '', target_time: '12:00:00' }])]);
  }

  async function save(): Promise<boolean> {
    setIsSaving(true);
    const { error } = await supabase.rpc('set_household_meal_times', {
      meal_times: rows.map(({ id, label, target_time }) => ({ id, label, target_time })),
    });
    if (error) {
      setIsSaving(false);
      setMessage({ text: error.message, isError: true });
      return false;
    }
    // Re-read so new rows get their database ids (needed for the next save).
    const { data } = await loadMealTimes(householdId);
    setIsSaving(false);
    const saved = (data as MealTime[] | null) ?? rows;
    setRows(withKeys(saved));
    setHasSaved(true);
    setMessage({ text: 'Saved', isError: false });
    onSaved?.(saved);
    return true;
  }

  useImperativeHandle(ref, () => ({ save, isEmpty: () => rows.length === 0 }));

  if (!canEdit) {
    return rows.length === 0 ? (
      <ThemedText themeColor="textSecondary">
        Not set yet — your household admin will add them.
      </ThemedText>
    ) : (
      <View style={styles.list}>
        {rows.map((row) => (
          <View key={row.key} style={styles.row}>
            <ThemedText>{row.label}</ThemedText>
            <TimeField value={row.target_time} />
          </View>
        ))}
      </View>
    );
  }

  return (
    <View style={styles.list}>
      {isShowingSuggestions && !hasSaved && (
        <ThemedText themeColor="textSecondary">
          Suggested times — change anything you like
          {showSaveButton ? ', then tap Save.' : '.'}
        </ThemedText>
      )}
      {rows.length === 0 && (
        <ThemedText themeColor="textSecondary">No meal times. Add at least one.</ThemedText>
      )}
      {rows.map((row) => (
        <View key={row.key} style={styles.row}>
          <TextInput
            style={[styles.labelInput, { color: theme.text, backgroundColor: theme.backgroundSelected }]}
            value={row.label}
            onChangeText={(label) => update(row.key, { label })}
            placeholder="Meal name"
            placeholderTextColor={theme.textSecondary}
            maxLength={LABEL_MAX}
          />
          <View style={styles.rowEnd}>
            <TimeField
              value={row.target_time}
              onChange={(target_time) => update(row.key, { target_time })}
            />
            <RemoveButton onPress={() => edit(rows.filter((r) => r.key !== row.key))} />
          </View>
        </View>
      ))}
      {rows.length < MAX_MEAL_TIMES && (
        <Pressable onPress={addRow} style={({ pressed }) => pressed && styles.pressed}>
          <ThemedText type="linkPrimary">+ Add meal</ThemedText>
        </Pressable>
      )}
      {showSaveButton && <PrimaryButton label={saveLabel} onPress={save} isBusy={isSaving} />}
      {message && (showSaveButton || message.isError) && (
        <ThemedText style={message.isError ? styles.error : styles.success}>{message.text}</ThemedText>
      )}
    </View>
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
  labelInput: {
    flex: 1,
    fontSize: 16,
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
    borderRadius: Spacing.two,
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
