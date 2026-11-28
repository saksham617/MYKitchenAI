import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { ChoiceChips } from '@/components/choice-chips';
import { PrimaryButton } from '@/components/primary-button';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import {
  NOTE_MAX_LENGTH,
  SPOT_SIZES,
  SPOT_TYPES,
  type SpotDraft,
  type SpotSize,
  type SpotType,
} from '@/lib/inventory';

let nextKey = 0;
export function newDraftKey() {
  nextKey += 1;
  return `new-${nextKey}`;
}

// One editor for both the first-time setup and "Edit spots" later.
// Saved spots keep their type (to change it, remove the spot and add a new
// one); only the size and note can change.
export function StorageSpotsEditor({
  initial,
  saveLabel,
  onSave,
  onCancel,
}: {
  initial: SpotDraft[];
  saveLabel: string;
  // Returns an error message, or null when saved.
  onSave: (drafts: SpotDraft[]) => Promise<string | null>;
  onCancel?: () => void;
}) {
  const theme = useTheme();
  const [drafts, setDrafts] = useState<SpotDraft[]>(initial);
  const [isPicking, setIsPicking] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function update(key: string, change: Partial<SpotDraft>) {
    setDrafts((ds) => ds.map((d) => (d.key === key ? { ...d, ...change } : d)));
    setError(null);
  }

  function remove(key: string) {
    setDrafts((ds) => ds.filter((d) => d.key !== key));
    setError(null);
  }

  function add(type: SpotType) {
    setDrafts((ds) => [
      ...ds,
      { key: newDraftKey(), zone_type: type, rough_size: 'medium', note: '' },
    ]);
    setIsPicking(false);
    setError(null);
  }

  async function save() {
    if (drafts.length === 0) {
      setError('Add at least one spot.');
      return;
    }
    setIsSaving(true);
    const message = await onSave(drafts);
    setIsSaving(false);
    if (message) setError(`Couldn't save: ${message}`);
  }

  const card = [styles.card, { backgroundColor: theme.backgroundElement }];

  return (
    <View style={styles.container}>
      {drafts.map((d) => {
        const type = SPOT_TYPES.find((t) => t.value === d.zone_type);
        return (
          <View key={d.key} style={card}>
            <View style={styles.cardHeader}>
              <View style={styles.cardTitle}>
                <ThemedText type="smallBold">{type?.label ?? d.zone_type}</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  {type?.hint}
                </ThemedText>
              </View>
              <Pressable
                onPress={() => remove(d.key)}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={`Remove ${type?.label ?? 'spot'}`}
                style={({ pressed }) => pressed && styles.pressed}>
                <ThemedText style={styles.remove}>Remove</ThemedText>
              </Pressable>
            </View>

            <ChoiceChips
              options={SPOT_SIZES}
              selected={[d.rough_size]}
              onToggle={(v) => update(d.key, { rough_size: v as SpotSize })}
            />

            <TextInput
              value={d.note}
              onChangeText={(note) => update(d.key, { note })}
              placeholder="Note (optional), e.g. spices"
              placeholderTextColor={theme.textSecondary}
              maxLength={NOTE_MAX_LENGTH}
              style={[styles.input, { color: theme.text, borderColor: theme.backgroundSelected }]}
            />
          </View>
        );
      })}

      {isPicking ? (
        <View style={card}>
          <ThemedText type="smallBold">What kind of spot?</ThemedText>
          <ChoiceChips
            options={SPOT_TYPES.map((t) => ({ value: t.value, label: t.label }))}
            selected={[]}
            onToggle={(v) => add(v as SpotType)}
          />
          <Pressable onPress={() => setIsPicking(false)} style={({ pressed }) => pressed && styles.pressed}>
            <ThemedText themeColor="textSecondary">Cancel</ThemedText>
          </Pressable>
        </View>
      ) : (
        <Pressable
          onPress={() => setIsPicking(true)}
          accessibilityRole="button"
          style={({ pressed }) => [styles.addButton, { borderColor: theme.backgroundSelected }, pressed && styles.pressed]}>
          <ThemedText style={styles.addLabel}>+ Add a spot</ThemedText>
        </Pressable>
      )}

      {error && <ThemedText style={styles.error}>{error}</ThemedText>}

      <PrimaryButton label={saveLabel} onPress={save} isBusy={isSaving} />
      {onCancel && (
        <Pressable onPress={onCancel} style={({ pressed }) => [styles.cancel, pressed && styles.pressed]}>
          <ThemedText themeColor="textSecondary">Cancel</ThemedText>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: Spacing.three,
  },
  card: {
    padding: Spacing.three,
    borderRadius: Spacing.three,
    gap: Spacing.two,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  cardTitle: {
    flex: 1,
    gap: 2,
  },
  remove: {
    color: '#E5484D',
    fontWeight: 600,
  },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    fontSize: 16,
  },
  addButton: {
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: Spacing.three,
    paddingVertical: Spacing.three,
    alignItems: 'center',
  },
  addLabel: {
    color: '#208AEF',
    fontWeight: 600,
  },
  error: {
    color: '#E5484D',
  },
  cancel: {
    alignItems: 'center',
    paddingVertical: Spacing.two,
  },
  pressed: {
    opacity: 0.7,
  },
});
