import { useCallback, useEffect, useState } from 'react';

import { ChoiceChips } from '@/components/choice-chips';
import { OnboardingScreen, QuestionLabel, useFinishStep } from '@/components/onboarding-screen';
import { PrimaryButton } from '@/components/primary-button';
import { ThemedText } from '@/components/themed-text';
import { useHousehold } from '@/lib/household';
import { HEALTH_FOCUSES } from '@/lib/onboarding';
import { supabase } from '@/lib/supabase';

const ON_OFF_OPTIONS = [
  { value: 'off', label: 'Not now' },
  { value: 'on', label: 'Yes, turn it on' },
];

type Saved = {
  enabled: boolean;
  focus: string[];
};

// Anything already saved (e.g. coming back after closing the app halfway).
async function loadSaved(householdId: string): Promise<Saved | null> {
  const { data, error } = await supabase
    .from('household')
    .select('health_mode_enabled, health_mode_focus')
    .eq('id', householdId)
    .single();
  if (error) return null;
  return { enabled: data.health_mode_enabled, focus: data.health_mode_focus ?? [] };
}

// Onboarding "Health Mode" (admin only, #059, #061): one household-wide
// on/off switch, default OFF, plus which nutrient(s) to lean towards when on.
// No number targets here — those are Settings-only (#061).
export default function HealthModeScreen() {
  const { household } = useHousehold();
  const householdId = household?.id;
  const finishStep = useFinishStep('health_mode');

  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [enabled, setEnabled] = useState(false);
  const [focus, setFocus] = useState<string[]>([]);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const apply = useCallback((saved: Saved | null) => {
    if (!saved) {
      setStatus('error');
      return;
    }
    setEnabled(saved.enabled);
    setFocus(saved.focus);
    setStatus('ready');
  }, []);

  useEffect(() => {
    if (!householdId) return;
    // Ignore a slow answer that arrives after leaving the screen.
    let isStale = false;
    loadSaved(householdId).then((saved) => {
      if (!isStale) apply(saved);
    });
    return () => {
      isStale = true;
    };
  }, [householdId, apply]);

  async function retry() {
    if (!householdId) return;
    setStatus('loading');
    apply(await loadSaved(householdId));
  }

  function toggleFocus(value: string) {
    setFocus((current) =>
      current.includes(value) ? current.filter((f) => f !== value) : [...current, value],
    );
  }

  async function save() {
    if (!householdId) return;
    if (enabled && focus.length === 0) {
      setError('Pick at least one thing to focus on, or choose "Not now".');
      return;
    }
    setError(null);
    setIsBusy(true);
    const { data, error } = await supabase
      .from('household')
      // Turning it off clears the focus, so nothing stale is left behind.
      .update({ health_mode_enabled: enabled, health_mode_focus: enabled ? focus : [] })
      .eq('id', householdId)
      .select('id');
    if (error) {
      setIsBusy(false);
      setError('Couldn’t save. Check your internet connection and try again.');
      return;
    }
    // The database quietly changes nothing for non-admins (#055).
    if (!data || data.length === 0) {
      setIsBusy(false);
      setError('Only the household admin can change this.');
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
      step="health_mode"
      title="Health Mode"
      subtitle="Optional. MyKitchen will lean towards healthier dishes for the whole household — taste still comes first."
      nextLabel={enabled ? 'Next' : 'Skip for now'}
      onNext={save}
      isBusy={isBusy}
      error={error}>
      {status === 'loading' && <ThemedText themeColor="textSecondary">Loading…</ThemedText>}
      {status === 'error' && (
        <>
          <ThemedText>Couldn&apos;t load your household. Check your internet connection.</ThemedText>
          <PrimaryButton label="Try again" onPress={retry} />
        </>
      )}
      {status === 'ready' && (
        <>
          <QuestionLabel
            label="Turn on Health Mode?"
            hint="You can change this any time later."
          />
          <ChoiceChips
            options={ON_OFF_OPTIONS}
            selected={[enabled ? 'on' : 'off']}
            onToggle={(v) => setEnabled(v === 'on')}
            disabled={isBusy}
          />

          {enabled && (
            <>
              <QuestionLabel label="What should it focus on?" hint="Pick one or more." />
              <ChoiceChips
                options={HEALTH_FOCUSES}
                selected={focus}
                onToggle={toggleFocus}
                disabled={isBusy}
              />
            </>
          )}
        </>
      )}
    </OnboardingScreen>
  );
}
