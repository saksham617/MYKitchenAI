import { useRouter } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, TextInput } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PrimaryButton } from '@/components/primary-button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useHousehold } from '@/lib/household';
import { supabase } from '@/lib/supabase';

const MAX_NAME_LENGTH = 60;

export default function CreateHouseholdScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { refresh } = useHousehold();
  const [name, setName] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function createHousehold() {
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Please enter a household name.');
      return;
    }
    setError(null);
    setIsBusy(true);
    const { error } = await supabase.rpc('create_household', { household_name: trimmed });
    if (error) {
      setIsBusy(false);
      // The database's own message is already written for people, e.g.
      // "You already belong to a household."
      setError(error.message);
      return;
    }
    // Reloading the household flips the root layout's guard, which swaps this
    // screen for Home automatically.
    await refresh();
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.content}>
          <ThemedText type="subtitle">Name your household</ThemedText>
          <ThemedText themeColor="textSecondary">
            Something your family will recognise, like &quot;Malik Family&quot; or &quot;Flat 402&quot;.
          </ThemedText>
          <TextInput
            style={[styles.input, { color: theme.text, backgroundColor: theme.backgroundElement }]}
            value={name}
            onChangeText={setName}
            placeholder="Household name"
            placeholderTextColor={theme.textSecondary}
            maxLength={MAX_NAME_LENGTH}
            autoCapitalize="words"
            autoFocus
            editable={!isBusy}
            returnKeyType="done"
            onSubmitEditing={createHousehold}
          />
          <PrimaryButton label="Create household" onPress={createHousehold} isBusy={isBusy} />
          <Pressable
            onPress={() => router.back()}
            disabled={isBusy}
            style={({ pressed }) => pressed && styles.pressed}>
            <ThemedText type="linkPrimary">Back</ThemedText>
          </Pressable>

          {error && <ThemedText style={styles.error}>{error}</ThemedText>}
        </KeyboardAvoidingView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'center',
  },
  safeArea: {
    flex: 1,
    maxWidth: MaxContentWidth,
    paddingHorizontal: Spacing.four,
  },
  content: {
    flex: 1,
    justifyContent: 'center',
    gap: Spacing.three,
  },
  input: {
    fontSize: 18,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.three,
    borderRadius: Spacing.three,
  },
  pressed: {
    opacity: 0.7,
  },
  error: {
    color: '#E5484D',
  },
});
