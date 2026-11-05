import { Stack } from 'expo-router';

// Shown to a cook login (#030). Deliberately separate from the household's
// (app) tabs: a cook only gets this minimal view in the MVP (#050, #058).
export default function CookLayout() {
  return <Stack screenOptions={{ headerShown: false }} />;
}
