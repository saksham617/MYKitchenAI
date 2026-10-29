import { useEffect, useState } from 'react';
import { Alert, Pressable, Share, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PrimaryButton } from '@/components/primary-button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useAuth } from '@/lib/auth';
import { useHousehold } from '@/lib/household';
import { supabase } from '@/lib/supabase';

// Placeholder Home: proves login and household are wired up. Later Phase 5 steps replace this.
export default function HomeScreen() {
  const theme = useTheme();
  const { session } = useAuth();
  const { household, isAdmin } = useHousehold();
  const phone = session?.user.phone;
  const householdId = household?.id;

  const [inviteCode, setInviteCode] = useState<string | null>(null);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [isResetting, setIsResetting] = useState(false);

  useEffect(() => {
    if (!householdId) return;
    let isStale = false;
    supabase
      .from('invite')
      .select('code')
      .eq('household_id', householdId)
      .eq('type', 'member')
      .eq('status', 'active')
      .maybeSingle()
      .then(({ data, error }) => {
        if (isStale) return;
        setInviteCode(data?.code ?? null);
        setCodeError(error ? 'Couldn’t load the invite code. Check your connection.' : null);
      });
    return () => {
      isStale = true;
    };
  }, [householdId]);

  function shareCode() {
    if (!inviteCode) return;
    Share.share({ message: `Join my household on MyKitchen with code ${inviteCode}` });
  }

  function confirmReset() {
    Alert.alert(
      'Reset invite code?',
      'The current code will stop working straight away. Anyone who hasn’t joined yet will need the new one.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Reset', style: 'destructive', onPress: resetCode },
      ],
    );
  }

  async function resetCode() {
    setIsResetting(true);
    const { data, error } = await supabase.rpc('reset_invite_code');
    setIsResetting(false);
    if (error) {
      setCodeError(error.message);
      return;
    }
    setCodeError(null);
    setInviteCode(data as string);
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ThemedText type="subtitle">{household?.name ?? 'Your household'}</ThemedText>
        <ThemedText themeColor="textSecondary">
          {phone ? `Logged in as +${phone}` : 'Phone number not available'}
        </ThemedText>
        {isAdmin && <ThemedText themeColor="textSecondary">You&apos;re this household&apos;s admin.</ThemedText>}

        <ThemedView style={[styles.inviteCard, { backgroundColor: theme.backgroundElement }]}>
          <ThemedText themeColor="textSecondary">Invite code for family members</ThemedText>
          <ThemedText style={styles.code}>{inviteCode ?? '······'}</ThemedText>
          <PrimaryButton label="Share code" onPress={shareCode} />
          {isAdmin && (
            <Pressable
              onPress={confirmReset}
              disabled={isResetting}
              style={({ pressed }) => [styles.resetLink, (pressed || isResetting) && styles.pressed]}>
              <ThemedText type="linkPrimary">{isResetting ? 'Resetting…' : 'Reset code'}</ThemedText>
            </Pressable>
          )}
          {codeError && <ThemedText style={styles.error}>{codeError}</ThemedText>}
        </ThemedView>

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
  inviteCard: {
    padding: Spacing.three,
    borderRadius: Spacing.three,
    gap: Spacing.two,
  },
  code: {
    fontSize: 32,
    lineHeight: 40,
    fontWeight: 700,
    letterSpacing: 8,
    textAlign: 'center',
  },
  resetLink: {
    alignSelf: 'center',
  },
  error: {
    color: '#E5484D',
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
