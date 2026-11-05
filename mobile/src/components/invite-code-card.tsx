import { useEffect, useState } from 'react';
import { Alert, Pressable, Share, StyleSheet } from 'react-native';

import { PrimaryButton } from '@/components/primary-button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { supabase } from '@/lib/supabase';

type InviteType = 'member' | 'cook';

const COPY: Record<
  InviteType,
  { title: string; share: (code: string) => string; resetWarning: string }
> = {
  member: {
    title: 'Invite code for family members',
    share: (code) => `Join my household on MyKitchen with code ${code}`,
    resetWarning:
      'The current code will stop working straight away. Anyone who hasn’t joined yet will need the new one.',
  },
  cook: {
    title: 'Code for your cook',
    share: (code) =>
      `Join our household on MyKitchen as our cook: choose "I'm a cook" and enter code ${code}`,
    resetWarning:
      'The current cook code will stop working straight away. Your current cook (if any) stays connected.',
  },
};

// Shows one of the household's invite codes (#056) with Share, plus Reset for
// the admin. The cook code is only ever rendered for the admin (the caller
// decides), and is created on first use via "Get cook code" (#074).
export function InviteCodeCard({
  householdId,
  type,
  isAdmin,
}: {
  householdId: string;
  type: InviteType;
  isAdmin: boolean;
}) {
  const theme = useTheme();
  const copy = COPY[type];
  const [code, setCode] = useState<string | null>(null);
  const [isLoaded, setIsLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  useEffect(() => {
    let isStale = false;
    supabase
      .from('invite')
      .select('code')
      .eq('household_id', householdId)
      .eq('type', type)
      .eq('status', 'active')
      .maybeSingle()
      .then(({ data, error }) => {
        if (isStale) return;
        setCode(data?.code ?? null);
        setIsLoaded(true);
        setError(error ? 'Couldn’t load the code. Check your connection.' : null);
      });
    return () => {
      isStale = true;
    };
  }, [householdId, type]);

  async function getCookCode() {
    setIsBusy(true);
    const { data, error } = await supabase.rpc('get_cook_invite_code');
    setIsBusy(false);
    if (error) {
      setError(error.message);
      return;
    }
    setError(null);
    setCode(data as string);
  }

  function confirmReset() {
    Alert.alert('Reset code?', copy.resetWarning, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Reset', style: 'destructive', onPress: resetCode },
    ]);
  }

  async function resetCode() {
    setIsBusy(true);
    const { data, error } = await supabase.rpc('reset_invite_code', { invite_type: type });
    setIsBusy(false);
    if (error) {
      setError(error.message);
      return;
    }
    setError(null);
    setCode(data as string);
  }

  const needsCookCode = type === 'cook' && isLoaded && !code && !error;

  return (
    <ThemedView style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
      <ThemedText themeColor="textSecondary">{copy.title}</ThemedText>
      {needsCookCode ? (
        <PrimaryButton label="Get cook code" onPress={getCookCode} isBusy={isBusy} />
      ) : (
        <>
          <ThemedText style={styles.code}>{code ?? '······'}</ThemedText>
          <PrimaryButton
            label="Share code"
            onPress={() => code && Share.share({ message: copy.share(code) })}
          />
          {isAdmin && code && (
            <Pressable
              onPress={confirmReset}
              disabled={isBusy}
              style={({ pressed }) => [styles.resetLink, (pressed || isBusy) && styles.pressed]}>
              <ThemedText type="linkPrimary">{isBusy ? 'Resetting…' : 'Reset code'}</ThemedText>
            </Pressable>
          )}
        </>
      )}
      {error && <ThemedText style={styles.error}>{error}</ThemedText>}
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  card: {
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
  pressed: {
    opacity: 0.7,
  },
});
