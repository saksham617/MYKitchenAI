import { useRouter } from 'expo-router';
import { Pressable, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { InviteCodeCard } from '@/components/invite-code-card';
import { PrimaryButton } from '@/components/primary-button';
import { RecommendedDishes } from '@/components/recommended-dishes';
import { TodaysPlan } from '@/components/todays-plan';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { useAuth } from '@/lib/auth';
import { useHousehold } from '@/lib/household';
import { supabase } from '@/lib/supabase';

// Placeholder Home: proves login and household are wired up. Later Phase 5 steps replace this.
export default function HomeScreen() {
  const router = useRouter();
  const { session } = useAuth();
  const { household, isAdmin } = useHousehold();
  const phone = session?.user.phone;
  const householdId = household?.id;

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.content}>
          <ThemedText type="subtitle">{household?.name ?? 'Your household'}</ThemedText>
          <ThemedText themeColor="textSecondary">
            {phone ? `Logged in as +${phone}` : 'Phone number not available'}
          </ThemedText>
          {isAdmin && (
            <ThemedText themeColor="textSecondary">You&apos;re this household&apos;s admin.</ThemedText>
          )}

          {/* DEMO prototypes (2026-11-26): Today's plan = Phases 8/10 (lib/meal-plan.ts),
              Recommended for you = Phase 8 (lib/recommend.ts). In-memory only. */}
          {householdId && session?.user.id && (
            <TodaysPlan userId={session.user.id} householdId={householdId} />
          )}
          {householdId && session?.user.id && (
            <RecommendedDishes userId={session.user.id} householdId={householdId} />
          )}

          {householdId && <InviteCodeCard householdId={householdId} type="member" isAdmin={isAdmin} />}
          {/* Everyone can see the cook and meal times; only the admin can change
              them, and only the admin sees the cook code there (#055, #075). */}
          <PrimaryButton
            label="Cook & meal times"
            color="#6E56CF"
            onPress={() => router.push('/cook-times')}
          />

          <Pressable
            onPress={() => supabase.auth.signOut()}
            style={({ pressed }) => [styles.button, pressed && styles.pressed]}>
            <ThemedText style={styles.buttonLabel}>Log out</ThemedText>
          </Pressable>
        </ScrollView>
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
  },
  content: {
    flexGrow: 1,
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.three,
    paddingBottom: BottomTabInset + Spacing.three,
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
