import { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { supabase } from '@/lib/supabase';

const CODE_LENGTH = 6;

// Indian mobile numbers: 10 digits, starting with 6-9.
function isValidIndianMobile(digits: string) {
  return /^[6-9]\d{9}$/.test(digits);
}

export default function LoginScreen() {
  const theme = useTheme();
  const [step, setStep] = useState<'phone' | 'code'>('phone');
  const [phoneDigits, setPhoneDigits] = useState('');
  const [code, setCode] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fullPhone = `+91${phoneDigits}`;

  async function sendCode() {
    if (!isValidIndianMobile(phoneDigits)) {
      setError('Please enter a valid 10-digit mobile number.');
      return;
    }
    setError(null);
    setIsBusy(true);
    const { error } = await supabase.auth.signInWithOtp({ phone: fullPhone });
    setIsBusy(false);
    if (error) {
      setError(`Couldn't send the code: ${error.message}`);
      return;
    }
    setCode('');
    setStep('code');
  }

  async function verifyCode() {
    if (code.length !== CODE_LENGTH) {
      setError(`Enter the ${CODE_LENGTH}-digit code.`);
      return;
    }
    setError(null);
    setIsBusy(true);
    const { error } = await supabase.auth.verifyOtp({ phone: fullPhone, token: code, type: 'sms' });
    setIsBusy(false);
    if (error) {
      setError("That code didn't work. Check it and try again.");
    }
    // On success there's nothing to do here: the auth provider sees the new session
    // and the root layout swaps this screen for Home automatically.
  }

  const inputStyle = [
    styles.input,
    { color: theme.text, backgroundColor: theme.backgroundElement },
  ];

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.content}>
          <ThemedText type="subtitle">MyKitchen</ThemedText>

          {step === 'phone' ? (
            <>
              <ThemedText themeColor="textSecondary">
                Enter your mobile number. We&apos;ll send you a 6-digit code.
              </ThemedText>
              <ThemedView style={styles.phoneRow}>
                <ThemedView type="backgroundElement" style={styles.countryCode}>
                  <ThemedText>+91</ThemedText>
                </ThemedView>
                <TextInput
                  style={[inputStyle, styles.phoneInput]}
                  value={phoneDigits}
                  onChangeText={(text) => setPhoneDigits(text.replace(/\D/g, '').slice(0, 10))}
                  placeholder="98765 43210"
                  placeholderTextColor={theme.textSecondary}
                  keyboardType="number-pad"
                  textContentType="telephoneNumber"
                  autoComplete="tel"
                  autoFocus
                  editable={!isBusy}
                  onSubmitEditing={sendCode}
                />
              </ThemedView>
              <PrimaryButton label="Send code" onPress={sendCode} isBusy={isBusy} />
            </>
          ) : (
            <>
              <ThemedText themeColor="textSecondary">
                Enter the code sent to +91 {phoneDigits}
              </ThemedText>
              <TextInput
                style={[inputStyle, styles.codeInput]}
                value={code}
                onChangeText={(text) => setCode(text.replace(/\D/g, '').slice(0, CODE_LENGTH))}
                placeholder="------"
                placeholderTextColor={theme.textSecondary}
                keyboardType="number-pad"
                textContentType="oneTimeCode"
                autoComplete="sms-otp"
                autoFocus
                editable={!isBusy}
                onSubmitEditing={verifyCode}
              />
              <PrimaryButton label="Verify" onPress={verifyCode} isBusy={isBusy} />
              <Pressable
                onPress={() => {
                  setStep('phone');
                  setError(null);
                }}
                disabled={isBusy}
                style={({ pressed }) => pressed && styles.pressed}>
                <ThemedText type="linkPrimary">Change number / resend code</ThemedText>
              </Pressable>
            </>
          )}

          {error && <ThemedText style={styles.error}>{error}</ThemedText>}
        </KeyboardAvoidingView>
      </SafeAreaView>
    </ThemedView>
  );
}

function PrimaryButton({
  label,
  onPress,
  isBusy,
}: {
  label: string;
  onPress: () => void;
  isBusy: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={isBusy}
      style={({ pressed }) => [styles.button, (pressed || isBusy) && styles.pressed]}>
      {isBusy ? (
        <ActivityIndicator color="#ffffff" />
      ) : (
        <ThemedText style={styles.buttonLabel}>{label}</ThemedText>
      )}
    </Pressable>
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
  },
  content: {
    flex: 1,
    justifyContent: 'center',
    gap: Spacing.three,
  },
  phoneRow: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  countryCode: {
    justifyContent: 'center',
    paddingHorizontal: Spacing.three,
    borderRadius: Spacing.three,
  },
  input: {
    fontSize: 18,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.three,
    borderRadius: Spacing.three,
  },
  phoneInput: {
    flex: 1,
  },
  codeInput: {
    fontSize: 24,
    letterSpacing: 8,
    textAlign: 'center',
  },
  button: {
    backgroundColor: '#208AEF',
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
  error: {
    color: '#E5484D',
  },
});
