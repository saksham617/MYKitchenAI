import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { PrimaryButton } from '@/components/primary-button';
import { ScanInfoCard } from '@/components/scan-info-card';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useAuth } from '@/lib/auth';
import { useHousehold } from '@/lib/household';
import { CONFIDENT, predictPhoto, type Prediction } from '@/lib/scan';

// DEMO (branch demo-ml): "Scan an item". Take or pick a photo, the
// MobileNetV2 model on the Mac (ml/server.py) returns its top 3 guesses.
// Confident (>= 60%) -> the top guess is picked for you; otherwise
// "Not sure, pick one". Tapping a guess picks it.

type Photo = ImagePicker.ImagePickerAsset;

const PICKER_OPTIONS: ImagePicker.ImagePickerOptions = {
  mediaTypes: ['images'],
  // A square crop helps: the model looks at the centre 224 x 224 square.
  allowsEditing: true,
  aspect: [1, 1],
  quality: 0.7,
};

export default function ScanScreen() {
  const theme = useTheme();
  const { session } = useAuth();
  const { household } = useHousehold();
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [predictions, setPredictions] = useState<Prediction[] | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function choose(source: 'camera' | 'gallery') {
    const permission =
      source === 'camera'
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert(
        source === 'camera' ? 'Camera access needed' : 'Photo access needed',
        'Allow it in Settings → Expo Go, then try again.',
      );
      return;
    }
    const result =
      source === 'camera'
        ? await ImagePicker.launchCameraAsync(PICKER_OPTIONS)
        : await ImagePicker.launchImageLibraryAsync(PICKER_OPTIONS);
    if (result.canceled || !result.assets[0]) return;

    const asset = result.assets[0];
    setPhoto(asset);
    setPredictions(null);
    setPicked(null);
    setError(null);
    setBusy(true);
    const r = await predictPhoto(asset);
    setBusy(false);
    if ('error' in r) {
      setError(r.error);
      return;
    }
    setPredictions(r.predictions);
    if (r.predictions[0]?.confidence >= CONFIDENT) setPicked(r.predictions[0].ingredient);
  }

  const confident = !!predictions && predictions[0]?.confidence >= CONFIDENT;
  const card = [styles.card, { backgroundColor: theme.backgroundElement }];

  return (
    <ThemedView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        <ThemedText themeColor="textSecondary">
          Point the camera at one vegetable, fill most of the square with it.
        </ThemedText>
        <View style={styles.row}>
          <View style={styles.flex}>
            <PrimaryButton label="Take photo" onPress={() => choose('camera')} isBusy={busy} />
          </View>
          <View style={styles.flex}>
            <PrimaryButton
              label="From gallery"
              color="#6E56CF"
              onPress={() => choose('gallery')}
              isBusy={busy}
            />
          </View>
        </View>

        {photo && (
          <Image source={{ uri: photo.uri }} style={styles.photo} contentFit="cover" />
        )}

        {busy && <ThemedText themeColor="textSecondary">Looking at your photo…</ThemedText>}

        {error && (
          <View style={card}>
            <ThemedText style={styles.error}>{error}</ThemedText>
          </View>
        )}

        {predictions && (
          <View style={card}>
            <ThemedText type="smallBold">
              {confident
                ? `Looks like ${predictions[0].ingredient}`
                : 'Not sure. Pick the right one:'}
            </ThemedText>
            {predictions.map((p) => {
              const selected = picked === p.ingredient;
              const pct = Math.round(p.confidence * 100);
              return (
                <Pressable
                  key={p.ingredient}
                  onPress={() => setPicked(p.ingredient)}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  accessibilityLabel={`${p.ingredient}, ${pct} percent`}
                  style={({ pressed }) => [
                    styles.guess,
                    { borderColor: selected ? '#208AEF' : theme.backgroundSelected },
                    pressed && styles.pressed,
                  ]}>
                  <View style={styles.guessTop}>
                    <ThemedText style={selected ? styles.bold : undefined}>
                      {selected ? '✓ ' : ''}
                      {p.ingredient}
                    </ThemedText>
                    <ThemedText type="smallBold">{pct}%</ThemedText>
                  </View>
                  <View style={[styles.track, { backgroundColor: theme.backgroundSelected }]}>
                    <View style={[styles.bar, { width: `${Math.max(2, pct)}%` }]} />
                  </View>
                </Pressable>
              );
            })}
            <ThemedText type="small" themeColor="textSecondary">
              MobileNetV2 trained on 15 vegetables (91% on test photos). Under {CONFIDENT * 100}% we
              ask you instead of guessing.
            </ThemedText>
          </View>
        )}

        {picked && session?.user.id && household?.id && (
          <ScanInfoCard
            key={picked} // a new pick starts a fresh card
            ingredientName={picked}
            userId={session.user.id}
            householdId={household.id}
          />
        )}
      </ScrollView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, flexDirection: 'row', justifyContent: 'center' },
  content: {
    flexGrow: 1,
    maxWidth: MaxContentWidth,
    width: '100%',
    padding: Spacing.four,
    gap: Spacing.three,
  },
  row: { flexDirection: 'row', gap: Spacing.two },
  flex: { flex: 1 },
  photo: { width: '100%', aspectRatio: 1, borderRadius: Spacing.three },
  card: { borderRadius: Spacing.three, padding: Spacing.three, gap: Spacing.two },
  error: { color: '#D64545' },
  guess: { borderWidth: 2, borderRadius: Spacing.two, padding: Spacing.two, gap: Spacing.one },
  guessTop: { flexDirection: 'row', justifyContent: 'space-between' },
  bold: { fontWeight: 700 },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  bar: { height: 8, borderRadius: 4, backgroundColor: '#208AEF' },
  pressed: { opacity: 0.7 },
});
