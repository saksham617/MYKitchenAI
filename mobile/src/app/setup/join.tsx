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

export default function JoinHouseholdScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { refresh } = useHousehold();
  const [code, setCode] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function joinHousehold() {
    if (code.length !== CODE_LENGTH) {
      setError(`Invite codes are ${CODE_LENGTH} characters long.`);
      return;
    }
    setError(null);
    setIsBusy(true);
    const { error } = await supabase.rpc('redeem_invite', { invite_code: code });
    if (error) {
      setIsBusy(false);
      // The database's own message is already written for people, e.g.
      // "That code doesn't match any household."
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
          <ThemedText type="subtitle">Join a household</ThemedText>
          <ThemedText themeColor="textSecondary">
            Ask someone already in the household for its invite code. They can find it on their
            Home screen.
          </ThemedText>
          <TextInput
            style={[styles.input, { color: theme.text, backgroundColor: theme.backgroundElement }]}
            value={code}
            // Codes are letters and digits only, stored in capitals.
            onChangeText={(text) => setCode(text.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
            placeholder="ABC123"
            placeholderTextColor={theme.textSecondary}
            maxLength={CODE_LENGTH}
            autoCapitalize="characters"
            autoCorrect={false}
            autoComplete="off"
            autoFocus
            editable={!isBusy}
            returnKeyType="done"
            onSubmitEditing={joinHousehold}
          />
          <PrimaryButton label="Join household" onPress={joinHousehold} isBusy={isBusy} />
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
