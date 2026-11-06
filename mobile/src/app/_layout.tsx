import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StyleSheet, useColorScheme } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import { PrimaryButton } from '@/components/primary-button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { AuthProvider, useAuth } from '@/lib/auth';
import { HouseholdProvider, useHousehold } from '@/lib/household';
import { nextStep } from '@/lib/onboarding';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  return (
    <AuthProvider>
      <HouseholdProvider>
        <RootNavigator />
      </HouseholdProvider>
    </AuthProvider>
  );
}

function RootNavigator() {
  const colorScheme = useColorScheme();
  const { session, isLoading } = useAuth();
  const { role, status, refresh, isAdmin, onboardingStep } = useHousehold();

  const isLoggedIn = !!session;
  // A member who hasn't finished their onboarding screens goes there, not
  // Home, and resumes at the next unfinished screen.
  const isOnboarded = nextStep(onboardingStep, isAdmin) === null;
  // Wait for the saved login check and the household lookup, so nobody sees
  // the wrong screen flash before the right one.
  const isReady = !isLoading && (!isLoggedIn || status === 'ready');

  return (
    <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
      <AnimatedSplashOverlay />
      {isLoggedIn && status === 'error' ? (
        <LoadError onRetry={refresh} />
      ) : (
        isReady && (
          <Stack screenOptions={{ headerShown: false }}>
            {/* One login is a member, a cook, or (not set up yet) neither (#072).
                Cooks never see onboarding (#030). */}
            <Stack.Protected guard={isLoggedIn && role === 'member' && isOnboarded}>
              <Stack.Screen name="(app)" />
            </Stack.Protected>
            <Stack.Protected guard={isLoggedIn && role === 'member' && !isOnboarded}>
              <Stack.Screen name="onboarding" />
            </Stack.Protected>
            <Stack.Protected guard={isLoggedIn && role === 'cook'}>
              <Stack.Screen name="cook" />
            </Stack.Protected>
            <Stack.Protected guard={isLoggedIn && role === 'none'}>
              <Stack.Screen name="setup" />
            </Stack.Protected>
            <Stack.Protected guard={!isLoggedIn}>
              <Stack.Screen name="login" />
            </Stack.Protected>
          </Stack>
        )
      )}
    </ThemeProvider>
  );
}

function LoadError({ onRetry }: { onRetry: () => void }) {
  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ThemedText type="subtitle">Couldn&apos;t load your account</ThemedText>
        <ThemedText themeColor="textSecondary">
          Check your internet connection and try again.
        </ThemedText>
        <PrimaryButton label="Try again" onPress={onRetry} />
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
    justifyContent: 'center',
    gap: Spacing.three,
  },
});
