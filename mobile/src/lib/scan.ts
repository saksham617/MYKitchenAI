// DEMO (branch demo-ml, AIML demo). NOT for main: photo/vision AI is
// deferred there (#041/#008).
//
// Sends one photo to the MobileNetV2 server on the Mac (ml/server.py) and
// gets back its top 3 guesses. The class names are exact catalog
// ingredient names (e.g. "Brinjal (large)"), so a guess maps straight to
// an `ingredient` row.

export type Prediction = { ingredient: string; confidence: number };

// Below this, the screen says "Not sure, pick one" instead of naming a winner.
export const CONFIDENT = 0.6;

const TIMEOUT_MS = 15000;

export const ML_URL = process.env.EXPO_PUBLIC_ML_URL;

export async function predictPhoto(photo: {
  uri: string;
  mimeType?: string | null;
  fileName?: string | null;
}): Promise<{ predictions: Prediction[] } | { error: string }> {
  if (!ML_URL) return { error: 'EXPO_PUBLIC_ML_URL is missing from mobile/.env.' };

  const form = new FormData();
  // React Native's way of attaching a local file to a form upload.
  form.append('image', {
    uri: photo.uri,
    name: photo.fileName ?? 'photo.jpg',
    type: photo.mimeType ?? 'image/jpeg',
  } as unknown as Blob);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${ML_URL}/predict`, {
      method: 'POST',
      body: form,
      signal: controller.signal,
    });
    const body = await res.json().catch(() => null);
    if (!res.ok) return { error: body?.detail ?? `The scanner answered with error ${res.status}.` };
    return { predictions: body.predictions as Prediction[] };
  } catch {
    return {
      error:
        `Couldn't reach the scanner at ${ML_URL}. Is ml/server.py running, ` +
        'and are the phone and the Mac on the same Wi-Fi?',
    };
  } finally {
    clearTimeout(timer);
  }
}
