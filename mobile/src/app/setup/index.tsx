import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PrimaryButton } from '@/components/primary-button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { supabase } from '@/lib/supabase';

export default function CreateOrJoinScreen() {
  const [showJoinNote, setShowJoinNote] = useState(false);

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ThemedText type="subtitle">Welcome to MyKitchen</ThemedText>
        <ThemedText themeColor="textSecondary">
          Start a new household, or join the one your family already uses.
        </ThemedText>

        <PrimaryButton label="Create a household" onPress={() => router.push('/setup/create')} />
        <PrimaryButton
          label="Join with an invite code"
          color="#6E56CF"
          onPress={() => setShowJoinNote(true)}
        />
        {showJoinNote && (
          <ThemedText themeColor="textSecondary">Joining with a code is coming soon.</ThemedText>
        )}

        <Pressable
          onPress={() => supabase.auth.signOut()}
          style={({ pressed }) => [styles.logout, pressed && styles.pressed]}>
          <ThemedText type="linkPrimary">Log out</ThemedText>
        </Pressable>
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
    justifyContent: 'center',
    gap: Spacing.three,
  },
  logout: {
    alignSelf: 'center',
    marginTop: Spacing.four,
  },
  pressed: {
    opacity: 0.7,
  },
});
