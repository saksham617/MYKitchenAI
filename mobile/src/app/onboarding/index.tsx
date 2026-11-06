import { Redirect } from 'expo-router';

import { STEP_ROUTES } from '@/components/onboarding-screen';
import { useHousehold } from '@/lib/household';
import { nextStep } from '@/lib/onboarding';

// Entry point: jumps to the first screen this person hasn't finished yet, so
// closing the app halfway through resumes in the right place.
export default function OnboardingIndex() {
  const { onboardingStep, isAdmin } = useHousehold();
  const next = nextStep(onboardingStep, isAdmin);
  const route = next && STEP_ROUTES[next];
  // Nothing left (the root layout is about to switch to Home).
  if (!route) return null;
  return <Redirect href={route} />;
}
