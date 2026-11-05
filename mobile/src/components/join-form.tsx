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

const CODE_LENGTH = 6;
const NAME_MAX = 60;

type JoinAs = 'family' | 'cook';

// The one place codes get typed in. Used by:
// - setup/join: a new login picks "I'm family" or "I'm a cook".
// - cook/join: a cook adding another household (#026), cook mode only.
// TODO Phase 11: revisit this entry point for cooks with low English literacy
// (a bigger, separate "I'm the cook" button, Hindi labels per #007).
export function JoinForm({ cookOnly = false }: { cookOnly?: boolean }) {
  const router = useRouter();
  const theme = useTheme();
  const { cook, refresh } = useHousehold();
  const [joinAs, setJoinAs] = useState<JoinAs>(cookOnly ? 'cook' : 'family');
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // A cook who already has a name doesn't need to type it again.
  const knownCookName = cook?.name?.trim() || null;
  const asksForName = joinAs === 'cook' && !knownCookName;

  async function join() {
    if (code.length !== CODE_LENGTH) {
      setError(`Invite codes are ${CODE_LENGTH} characters long.`);
      return;
    }
    const cookName = knownCookName ?? name.trim();
    if (joinAs === 'cook' && !cookName) {
      setError('Please enter your name.');
      return;
    }
    setError(null);
    setIsBusy(true);
    const { error } =
      joinAs === 'family'
        ? await supabase.rpc('redeem_invite', { invite_code: code })
        : await supabase.rpc('join_as_cook', { invite_code: code, cook_name: cookName });
    if (error) {
      setIsBusy(false);
      // The database's own messages are already written for people, e.g.
      // "This is a cook invite code. If you are the cook, choose "I'm a cook" instead."
      setError(error.message);
      return;
    }
    // Reloading flips the root layout's guard for a first join (this screen is
    // swapped for the right Home automatically). A cook adding another
    // household is already on the cook side, so just go back to their Home.
    await refresh();
    if (cookOnly) router.back();
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.content}>
          <ThemedText type="subtitle">
            {cookOnly ? 'Add another household' : 'Join a household'}
          </ThemedText>

          {!cookOnly && (
            <ThemedView style={[styles.switch, { backgroundColor: theme.backgroundElement }]}>
              {(['family', 'cook'] as const).map((option) => {
                const selected = joinAs === option;
                return (
                  <Pressable
                    key={option}
                    onPress={() => {
                      setJoinAs(option);
                      setError(null);
                    }}
                    disabled={isBusy}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    style={[
                      styles.switchOption,
                      selected && { backgroundColor: theme.backgroundSelected },
                    ]}>
                    <ThemedText style={selected && styles.switchSelected}>
                      {option === 'family' ? "I'm family" : "I'm a cook"}
                    </ThemedText>
                  </Pressable>
                );
              })}
            </ThemedView>
          )}

          <ThemedText themeColor="textSecondary">
            {joinAs === 'family'
              ? 'Ask someone already in the household for its invite code. They can find it on their Home screen.'
              : 'Ask the household’s admin for their cook code. It’s different from the family code.'}
          </ThemedText>

          {asksForName && (
            <TextInput
              style={[styles.nameInput, { color: theme.text, backgroundColor: theme.backgroundElement }]}
              value={name}
              onChangeText={setName}
              placeholder="Your name"
              placeholderTextColor={theme.textSecondary}
              maxLength={NAME_MAX}
              autoCapitalize="words"
              autoCorrect={false}
              editable={!isBusy}
              returnKeyType="next"
            />
          )}

          <TextInput
            style={[styles.codeInput, { color: theme.text, backgroundColor: theme.backgroundElement }]}
            value={code}
            // Codes are letters and digits only, stored in capitals.
            onChangeText={(text) => setCode(text.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
            placeholder="ABC123"
            placeholderTextColor={theme.textSecondary}
            maxLength={CODE_LENGTH}
            autoCapitalize="characters"
            autoCorrect={false}
            autoComplete="off"
            editable={!isBusy}
            returnKeyType="done"
            onSubmitEditing={join}
          />
          <PrimaryButton
            label={joinAs === 'family' ? 'Join household' : 'Join as cook'}
            onPress={join}
            isBusy={isBusy}
          />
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
  switch: {
    flexDirection: 'row',
    padding: Spacing.one,
    borderRadius: Spacing.three,
  },
  switchOption: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: Spacing.two,
    borderRadius: Spacing.two,
  },
  switchSelected: {
    fontWeight: 700,
  },
  nameInput: {
    fontSize: 20,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.three,
    borderRadius: Spacing.three,
  },
  codeInput: {
    fontSize: 28,
    fontWeight: 700,
    letterSpacing: 8,
    textAlign: 'center',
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
