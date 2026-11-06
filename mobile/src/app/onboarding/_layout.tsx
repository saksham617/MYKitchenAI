import { Stack } from 'expo-router';

// Onboarding (#059) for a member who hasn't finished their questions yet.
// A real folder (address /onboarding), not a group, so its index doesn't
// clash with Home's at "/" (same reason as cook/).
export default function OnboardingLayout() {
  return <Stack screenOptions={{ headerShown: false, gestureEnabled: false }} />;
}
