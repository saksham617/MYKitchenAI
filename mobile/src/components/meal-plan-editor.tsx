import { useImperativeHandle, useState, type Ref } from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';

import { PrimaryButton } from '@/components/primary-button';
import { ThemedText } from '@/components/themed-text';
import { TimeField } from '@/components/time-field';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { ActiveCook } from '@/lib/cook-times';
import { MEALS, mealName, mealOrder, type CookArrival, type MealLabel, type MealTime } from '@/lib/meals';
import { supabase } from '@/lib/supabase';
import { formatTime } from '@/lib/times';

// One row per meal (#078): the household's own time, and — once a cook has
// joined — whether the cook comes for that meal and when they arrive.
// Each row says which of the two the meal is planned around (#079): the
// cook's arrival if set for that meal, otherwise the household's own time.
// (The real planning math is Phase 10; this only makes the rule visible.)
//
// Only the admin edits (#055, #075); everyone else gets a read-only list.

type Row = {
  meal_label: MealLabel;
  target_time: string;
  cookComes: boolean;
  // Kept even while cookComes is off, so switching it back on restores it.
  arrival_time: string;
};

export type MealPlanEditorHandle = {
  // True if it saved; on failure the editor shows what went wrong.
  save: () => Promise<boolean>;
  isEmpty: () => boolean;
};

function sortRows(rows: Row[]) {
  return [...rows].sort((a, b) => mealOrder(a.meal_label) - mealOrder(b.meal_label));
}

function newRow(label: MealLabel, target_time?: string): Row {
  const meal = MEALS.find((m) => m.value === label)!;
  return {
    meal_label: label,
    target_time: target_time ?? meal.suggestedTime ?? meal.startTime,
    cookComes: false,
    arrival_time: meal.startArrival,
  };
}

function initialRows(mealTimes: MealTime[], arrivals: CookArrival[], useSuggestions: boolean) {
  const rows: Row[] = useSuggestions
    ? MEALS.filter((m) => m.suggestedTime).map((m) => newRow(m.value))
    : mealTimes.map((m) => newRow(m.meal_label, m.target_time));
  for (const arrival of arrivals) {
    let row = rows.find((r) => r.meal_label === arrival.meal_label);
    if (!row) {
      // A cook arrival for a meal the household has no own time for: show
      // the meal anyway so the arrival isn't silently dropped on save.
      row = newRow(arrival.meal_label);
      rows.push(row);
    }
    row.cookComes = true;
    row.arrival_time = arrival.arrival_time;
  }
  return sortRows(rows);
}

export function MealPlanEditor({
  initialMealTimes,
  cook,
  canEdit,
  onSaved,
  saveLabel = 'Save',
  showSaveButton = true,
  ref,
}: {
  initialMealTimes: MealTime[];
  // null = no cook has joined yet: no cook switches are shown.
  cook: ActiveCook | null;
  canEdit: boolean;
  onSaved?: (saved: { mealTimes: MealTime[]; arrivals: CookArrival[] }) => void;
  saveLabel?: string;
  showSaveButton?: boolean;
  ref?: Ref<MealPlanEditorHandle>;
}) {
  const theme = useTheme();
  const isShowingSuggestions = canEdit && initialMealTimes.length === 0;
  const [rows, setRows] = useState<Row[]>(() =>
    initialRows(initialMealTimes, cook?.arrivals ?? [], isShowingSuggestions),
  );
  const [hasSaved, setHasSaved] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState<{ text: string; isError: boolean } | null>(null);
  const cookName = cook?.name ?? 'Your cook';

  function edit(next: Row[]) {
    setRows(sortRows(next));
    setMessage(null);
  }

  function update(label: MealLabel, change: Partial<Row>) {
    edit(rows.map((row) => (row.meal_label === label ? { ...row, ...change } : row)));
  }

  async function save(): Promise<boolean> {
    if (rows.length === 0) {
      setMessage({ text: 'Add at least one meal.', isError: true });
      return false;
    }
    setIsSaving(true);
    const mealTimes: MealTime[] = rows.map(({ meal_label, target_time }) => ({ meal_label, target_time }));
    const arrivals: CookArrival[] = cook
      ? rows.filter((r) => r.cookComes).map(({ meal_label, arrival_time }) => ({ meal_label, arrival_time }))
      : [];

    const meals = await supabase.rpc('set_household_meal_times', { meal_times: mealTimes });
    if (meals.error) {
      setIsSaving(false);
      setMessage({ text: meals.error.message, isError: true });
      return false;
    }
    if (cook) {
      const cookSave = await supabase.rpc('set_cook_arrival_times', { arrivals });
      if (cookSave.error) {
        setIsSaving(false);
        setMessage({
          text: `Meal times saved, but not your cook's times: ${cookSave.error.message}`,
          isError: true,
        });
        return false;
      }
    }
    setIsSaving(false);
    setHasSaved(true);
    setMessage({ text: 'Saved', isError: false });
    onSaved?.({ mealTimes, arrivals });
    return true;
  }

  useImperativeHandle(ref, () => ({ save, isEmpty: () => rows.length === 0 }));

  function anchorText(row: Row) {
    return cook && row.cookComes
      ? `Planned around ${cook.name ? `${cook.name}'s` : "your cook's"} arrival (${formatTime(row.arrival_time)})`
      : `Planned around your own time (${formatTime(row.target_time)})`;
  }

  const cardStyle = [styles.meal, { backgroundColor: theme.backgroundSelected }];

  if (!canEdit) {
    return rows.length === 0 ? (
      <ThemedText themeColor="textSecondary">
        Not set yet — your household admin will add them.
      </ThemedText>
    ) : (
      <View style={styles.list}>
        {rows.map((row) => (
          <View key={row.meal_label} style={cardStyle}>
            <View style={styles.line}>
              <ThemedText type="smallBold">{mealName(row.meal_label)}</ThemedText>
              <ThemedText>{formatTime(row.target_time)}</ThemedText>
            </View>
            {cook && row.cookComes && (
              <View style={styles.line}>
                <ThemedText>{cookName} arrives</ThemedText>
                <ThemedText>{formatTime(row.arrival_time)}</ThemedText>
              </View>
            )}
            <ThemedText type="small" themeColor="textSecondary">
              {anchorText(row)}
            </ThemedText>
          </View>
        ))}
      </View>
    );
  }

  const missing = MEALS.filter((m) => !rows.some((r) => r.meal_label === m.value));

  return (
    <View style={styles.list}>
      {isShowingSuggestions && !hasSaved && (
        <ThemedText themeColor="textSecondary">
          Suggested times — change anything you like
          {showSaveButton ? ', then tap Save.' : '.'}
        </ThemedText>
      )}
      {rows.length === 0 && (
        <ThemedText themeColor="textSecondary">No meals yet. Add at least one.</ThemedText>
      )}

      {rows.map((row) => (
        <View key={row.meal_label} style={cardStyle}>
          <View style={styles.line}>
            <ThemedText type="smallBold">{mealName(row.meal_label)}</ThemedText>
            <Pressable
              onPress={() => edit(rows.filter((r) => r.meal_label !== row.meal_label))}
              hitSlop={Spacing.two}
              accessibilityLabel={`Remove ${mealName(row.meal_label)}`}
              style={({ pressed }) => pressed && styles.pressed}>
              <ThemedText themeColor="textSecondary">✕</ThemedText>
            </Pressable>
          </View>

          <View style={styles.line}>
            <ThemedText>You eat at</ThemedText>
            <TimeField
              value={row.target_time}
              onChange={(target_time) => update(row.meal_label, { target_time })}
            />
          </View>

          {cook && (
            <>
              <View style={styles.line}>
                <ThemedText style={styles.flex}>{cookName} comes for this meal</ThemedText>
                <Switch
                  value={row.cookComes}
                  onValueChange={(cookComes) => update(row.meal_label, { cookComes })}
                />
              </View>
              {row.cookComes && (
                <View style={styles.line}>
                  <ThemedText>Arrives at</ThemedText>
                  <TimeField
                    value={row.arrival_time}
                    onChange={(arrival_time) => update(row.meal_label, { arrival_time })}
                  />
                </View>
              )}
            </>
          )}

          <ThemedText type="small" themeColor="textSecondary">
            {anchorText(row)}
          </ThemedText>
        </View>
      ))}

      {missing.length > 0 && (
        <View style={styles.addRow}>
          {missing.map((m) => (
            <Pressable
              key={m.value}
              onPress={() => edit([...rows, newRow(m.value)])}
              style={({ pressed }) => pressed && styles.pressed}>
              <ThemedText type="linkPrimary">+ Add {m.name}</ThemedText>
            </Pressable>
          ))}
        </View>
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
  meal: {
    padding: Spacing.three,
    borderRadius: Spacing.two,
    gap: Spacing.two,
  },
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  flex: {
    flex: 1,
  },
  addRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: Spacing.four,
    rowGap: Spacing.two,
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
