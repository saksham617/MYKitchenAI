import { useCallback, useEffect, useState } from 'react';

import { ChoiceChips } from '@/components/choice-chips';
import { OnboardingScreen, QuestionLabel, useFinishStep } from '@/components/onboarding-screen';
import { PrimaryButton } from '@/components/primary-button';
import { ThemedText } from '@/components/themed-text';
import { useAuth } from '@/lib/auth';
import { DEFAULT_LANGUAGE, DIET_TYPES, LANGUAGES, SPICE_LEVELS } from '@/lib/onboarding';
import { supabase } from '@/lib/supabase';

type Saved = {
  diet_type: string | null;
  spice_level: string | null;
  language: string;
};

// Anything already saved on this person's own row (e.g. coming back after
// closing the app halfway).
async function loadSaved(userId: string): Promise<Saved | null> {
  const { data, error } = await supabase
    .from('person')
    .select('diet_type, spice_level, language')
    .eq('user_id', userId)
    .single();
  if (error) return null;
  return {
    diet_type: data.diet_type,
    spice_level: data.spice_level,
    language: data.language ?? DEFAULT_LANGUAGE,
  };
}

// Onboarding "About you" (#059): this person's own diet type (#068), spice
// level (#069) and language (#066). Every member answers it — the admin
// after Household basics, people who join with a code as their first screen.
export default function AboutYouScreen() {
  const { session } = useAuth();
  const userId = session?.user.id;
  const finishStep = useFinishStep('about_you');

  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [diet, setDiet] = useState<string | null>(null);
  const [spice, setSpice] = useState<string | null>(null);
  const [language, setLanguage] = useState<string>(DEFAULT_LANGUAGE);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const apply = useCallback((saved: Saved | null) => {
    if (!saved) {
      setStatus('error');
      return;
    }
    setDiet(saved.diet_type);
    setSpice(saved.spice_level);
    setLanguage(saved.language);
    setStatus('ready');
  }, []);

  useEffect(() => {
    if (!userId) return;
    // Ignore a slow answer that arrives after leaving the screen.
    let isStale = false;
    loadSaved(userId).then((saved) => {
      if (!isStale) apply(saved);
    });
    return () => {
      isStale = true;
    };
  }, [userId, apply]);

  async function retry() {
    if (!userId) return;
    setStatus('loading');
    apply(await loadSaved(userId));
  }

  async function save() {
    if (!userId) return;
    if (!diet) {
      setError('Please choose the strictest food rule you follow.');
      return;
    }
    if (!spice) {
      setError('Please choose how spicy you like your food.');
      return;
    }
    setError(null);
    setIsBusy(true);
    const { data, error } = await supabase
      .from('person')
      .update({ diet_type: diet, spice_level: spice, language })
      .eq('user_id', userId)
      .select('id');
    if (error || !data || data.length === 0) {
      setIsBusy(false);
      setError('Couldn’t save. Check your internet connection and try again.');
      return;
    }
    const finishError = await finishStep();
    if (finishError) {
      setIsBusy(false);
      setError(finishError);
    }
  }

  return (
    <OnboardingScreen
      step="about_you"
      title="About you"
      subtitle="Just for you — everyone in the household answers this for themselves."
      onNext={save}
      isBusy={isBusy}
      error={error}>
      {status === 'loading' && <ThemedText themeColor="textSecondary">Loading…</ThemedText>}
      {status === 'error' && (
        <>
          <ThemedText>Couldn&apos;t load your details. Check your internet connection.</ThemedText>
          <PrimaryButton label="Try again" onPress={retry} />
        </>
      )}
      {status === 'ready' && (
        <>
          <QuestionLabel
            label="What's the strictest food rule you follow?"
            hint="Pick one. Each choice includes everything less strict: Non-vegetarian still gets dal, sabzi and other veg dishes."
          />
          {/* One choice only: tapping another option switches to it. */}
          <ChoiceChips
            options={DIET_TYPES}
            selected={diet ? [diet] : []}
            onToggle={setDiet}
            disabled={isBusy}
          />

          <QuestionLabel label="How spicy do you like your food?" />
          <ChoiceChips
            options={SPICE_LEVELS}
            selected={spice ? [spice] : []}
            onToggle={setSpice}
            disabled={isBusy}
          />

          <QuestionLabel
            label="Which language should MyKitchen explain its suggestions in?"
            hint="Also used to understand dish names you type. The app's buttons stay in English."
          />
          <ChoiceChips
            options={LANGUAGES}
            selected={[language]}
            onToggle={setLanguage}
            disabled={isBusy}
          />
        </>
      )}
    </OnboardingScreen>
  );
}
