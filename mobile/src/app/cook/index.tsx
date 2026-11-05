import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PrimaryButton } from '@/components/primary-button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useAuth } from '@/lib/auth';
import { useHousehold } from '@/lib/household';
import { supabase } from '@/lib/supabase';

// "08:00:00" -> "8:00 AM"
function formatTime(value: string) {
  const [hourText, minuteText] = value.split(':');
  const hour = Number(hourText);
  const suffix = hour < 12 ? 'AM' : 'PM';
  const hour12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${hour12}:${minuteText} ${suffix}`;
}

// The cook's Home (#030): which households they cook for, and when they're
// expected. "Today's dish" and the shopping list come once that data exists
// (Phases 7-9) — no placeholders until then.
export default function CookHomeScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { session } = useAuth();
  const { cook, cookHouseholds, refresh } = useHousehold();
  const [isRefreshing, setIsRefreshing] = useState(false);
  const phone = session?.user.phone;

  async function pullToRefresh() {
    setIsRefreshing(true);
    await refresh();
    setIsRefreshing(false);
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ScrollView
          contentContainerStyle={styles.content}
          refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={pullToRefresh} />}>
          <ThemedText type="subtitle">{cook?.name ? `Hi, ${cook.name}` : 'Hi'}</ThemedText>
          <ThemedText themeColor="textSecondary">
            {phone ? `Logged in as +${phone}` : 'Phone number not available'}
          </ThemedText>

          {cookHouseholds.length === 0 ? (
            <ThemedView style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
              <ThemedText>You&apos;re not cooking for any household right now.</ThemedText>
              <ThemedText themeColor="textSecondary">
                Ask a household for their cook code, then add it below.
              </ThemedText>
            </ThemedView>
          ) : (
            cookHouseholds.map((item) => (
              <ThemedView
                key={item.household_id}
                style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
                <ThemedText style={styles.householdName}>{item.household_name ?? 'Household'}</ThemedText>
                {item.arrival_times.length > 0 ? (
                  <ThemedText>Arrives {item.arrival_times.map(formatTime).join(' · ')}</ThemedText>
                ) : (
                  <ThemedText themeColor="textSecondary">
                    Arrival times not set yet — the household will add them.
                  </ThemedText>
                )}
              </ThemedView>
            ))
          )}

          <PrimaryButton
            label="Add another household"
            color="#6E56CF"
            onPress={() => router.push('/cook/join')}
          />

          <Pressable
            onPress={() => supabase.auth.signOut()}
            style={({ pressed }) => [styles.logout, pressed && styles.pressed]}>
            <ThemedText style={styles.logoutLabel}>Log out</ThemedText>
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
    justifyContent: 'center',
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.four,
    gap: Spacing.three,
  },
  householdName: {
    fontWeight: 700,
  },
  card: {
    padding: Spacing.three,
    borderRadius: Spacing.three,
    gap: Spacing.one,
  },
  logout: {
    backgroundColor: '#E5484D',
    paddingVertical: Spacing.three,
    borderRadius: Spacing.three,
    alignItems: 'center',
  },
  logoutLabel: {
    color: '#ffffff',
    fontWeight: 700,
  },
  pressed: {
    opacity: 0.7,
  },
});
