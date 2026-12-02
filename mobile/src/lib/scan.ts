// DEMO (branch demo-ml, AIML demo). NOT for main: photo/vision AI is
// deferred there (#041/#008).
//
// Sends one photo to the MobileNetV2 server on the Mac (ml/server.py) and
// gets back its top 3 guesses. The class names are exact catalog
// ingredient names (e.g. "Brinjal (large)"), so a guess maps straight to
// an `ingredient` row.

import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

export type Prediction = { ingredient: string; confidence: number };

// Below this, the screen says "Not sure, pick one" instead of naming a winner.
export const CONFIDENT = 0.6;

const TIMEOUT_MS = 45000;

export const ML_URL = process.env.EXPO_PUBLIC_ML_URL;

export async function predictPhoto(photo: {
  uri: string;
  mimeType?: string | null;
  fileName?: string | null;
}): Promise<{ predictions: Prediction[] } | { error: string }> {
  if (!ML_URL) return { error: 'EXPO_PUBLIC_ML_URL is missing from mobile/.env.' };

  // Shrink to a small JPEG first (phone photos can be HEIC and several MB),
  // and send it as base64 inside JSON: Expo's fetch rejects React Native
  // style {uri,name,type} FormData parts ("Unsupported FormDataPart").
  let b64: string;
  try {
    const small = await ImageManipulator.manipulate(photo.uri)
      .resize({ width: 512 })
      .renderAsync();
    const saved = await small.saveAsync({ format: SaveFormat.JPEG, compress: 0.8, base64: true });
    if (!saved.base64) throw new Error('no image data');
    b64 = saved.base64;
  } catch (e) {
    return { error: `Couldn't prepare the photo: ${e instanceof Error ? e.message : String(e)}` };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${ML_URL}/predict_b64`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ image_b64: b64 }),
      signal: controller.signal,
    });
    const text = await res.text();
    let body: any = null;
    try {
      body = JSON.parse(text);
    } catch {}
    if (!res.ok) {
      return { error: `Scanner error ${res.status}: ${body?.detail ?? text.slice(0, 150)}` };
    }
    if (!body?.predictions) return { error: `Odd reply from scanner: ${text.slice(0, 150)}` };
    return { predictions: body.predictions as Prediction[] };
  } catch (e) {
    const name = e instanceof Error ? e.name : 'Error';
    const msg = e instanceof Error ? e.message : String(e);
    return {
      error: name === 'AbortError' ? `Scanner timed out after ${TIMEOUT_MS / 1000}s (${ML_URL})` : `Request failed (${name}: ${msg}) at ${ML_URL}`,
    };
  } finally {
    clearTimeout(timer);
  }
}
