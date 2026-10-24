import { Pressable, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { useAuth } from '@/lib/auth';
import { useHousehold } from '@/lib/household';
import { supabase } from '@/lib/supabase';

// Placeholder Home: proves login and household are wired up. Later Phase 5 steps replace this.
export default function HomeScreen() {
  const { session } = useAuth();
  const { household, isAdmin } = useHousehold();
  const phone = session?.user.phone;

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ThemedText type="subtitle">{household?.name ?? 'Your household'}</ThemedText>
        <ThemedText themeColor="textSecondary">
          {phone ? `Logged in as +${phone}` : 'Phone number not available'}
        </ThemedText>
        {isAdmin && <ThemedText themeColor="textSecondary">You&apos;re this household&apos;s admin.</ThemedText>}
        <Pressable
          onPress={() => supabase.auth.signOut()}
          style={({ pressed }) => [styles.button, pressed && styles.pressed]}>
          <ThemedText style={styles.buttonLabel}>Log out</ThemedText>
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
    paddingBottom: BottomTabInset + Spacing.three,
    justifyContent: 'center',
    gap: Spacing.three,
  },
  button: {
    backgroundColor: '#E5484D',
    paddingVertical: Spacing.three,
    borderRadius: Spacing.three,
    alignItems: 'center',
  },
  buttonLabel: {
    color: '#ffffff',
    fontWeight: 700,
  },
  pressed: {
    opacity: 0.7,
  },
});
