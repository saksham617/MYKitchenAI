import { useRouter, type Href } from 'expo-router';
import { useCallback, type PropsWithChildren } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PrimaryButton } from '@/components/primary-button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useAuth } from '@/lib/auth';
import { useHousehold } from '@/lib/household';
import {
  markStepFinished,
  nextStep,
  stepsFor,
  type OnboardingStep,
} from '@/lib/onboarding';
import { supabase } from '@/lib/supabase';

// Where each onboarding screen lives. Screens not built yet are missing.
export const STEP_ROUTES: Partial<Record<OnboardingStep, Href>> = {
  household_basics: '/onboarding/household-basics',
  about_you: '/onboarding/about-you',
  cook_meal_times: '/onboarding/cook-meal-times',
  shopping: '/onboarding/shopping',
  health_mode: '/onboarding/health-mode',
  dishes: '/onboarding/dishes',
};

// Returns a function to call after a screen's answers are saved: it records
// the screen as finished and moves on to the next one (or Home, if that was
// the last). Returns an error message, or null if it worked.
export function useFinishStep(step: OnboardingStep) {
  const router = useRouter();
  const { session } = useAuth();
  const { isAdmin, refresh } = useHousehold();
  const userId = session?.user.id;

  return useCallback(async (): Promise<string | null> => {
    if (!userId) return 'You are logged out.';
    const { error } = await markStepFinished(userId, step);
    if (error) return 'Couldn’t save. Check your internet connection and try again.';
    // Reloading picks up the new bookmark. If that was the last screen, the
    // root layout swaps onboarding for Home by itself.
    await refresh();
    const next = nextStep(step, isAdmin);
    const route = next && STEP_ROUTES[next];
    if (route) router.replace(route);
    return null;
  }, [userId, step, isAdmin, refresh, router]);
}

// The frame every onboarding screen shares: "Step 2 of 6", a title, the
// screen's own questions, then one Next button.
export function OnboardingScreen({
  step,
  title,
  subtitle,
  nextLabel = 'Next',
  onNext,
  isBusy,
  error,
  children,
}: PropsWithChildren<{
  step: OnboardingStep;
  title: string;
  subtitle?: string;
  nextLabel?: string;
  onNext: () => void;
  isBusy: boolean;
  error: string | null;
}>) {
  const { isAdmin } = useHousehold();
  const steps = stepsFor(isAdmin);
  const number = steps.indexOf(step) + 1;

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {steps.length > 1 && (
            <ThemedText type="smallBold" themeColor="textSecondary">
              STEP {number} OF {steps.length}
            </ThemedText>
          )}
          <ThemedText type="subtitle">{title}</ThemedText>
          {subtitle && <ThemedText themeColor="textSecondary">{subtitle}</ThemedText>}

          {children}

          {error && <ThemedText style={styles.error}>{error}</ThemedText>}
          <PrimaryButton label={nextLabel} onPress={onNext} isBusy={isBusy} />

          <View style={styles.footer}>
            <Pressable
              onPress={() => supabase.auth.signOut()}
              disabled={isBusy}
              style={({ pressed }) => pressed && styles.pressed}>
              <ThemedText type="small" themeColor="textSecondary">
                Log out
              </ThemedText>
            </Pressable>
          </View>
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

// A heading for one question inside an onboarding screen.
export function QuestionLabel({ label, hint }: { label: string; hint?: string }) {
  return (
    <View style={styles.question}>
      <ThemedText type="smallBold">{label}</ThemedText>
      {hint && (
        <ThemedText type="small" themeColor="textSecondary">
          {hint}
        </ThemedText>
      )}
    </View>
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
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.four,
    gap: Spacing.three,
  },
  question: {
    marginTop: Spacing.two,
    gap: Spacing.half,
  },
  footer: {
    alignItems: 'center',
    paddingVertical: Spacing.two,
  },
  pressed: {
    opacity: 0.7,
  },
  error: {
    color: '#E5484D',
  },
});
