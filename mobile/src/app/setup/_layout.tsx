import { Stack } from 'expo-router';

// Shown to a logged-in person who isn't in a household yet.
export default function SetupLayout() {
  return <Stack screenOptions={{ headerShown: false }} />;
}
