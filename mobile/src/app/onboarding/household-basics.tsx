import { useCallback, useEffect, useState } from 'react';

import { ChoiceChips } from '@/components/choice-chips';
import { OnboardingScreen, QuestionLabel, useFinishStep } from '@/components/onboarding-screen';
import { PrimaryButton } from '@/components/primary-button';
import { RegionPicker } from '@/components/region-picker';
import { ThemedText } from '@/components/themed-text';
import { useHousehold } from '@/lib/household';
import {
  CUISINES,
  DIETARY_RESTRICTIONS,
  MIXED_CUISINE,
  NON_REGIONAL_CUISINES,
  suggestedCuisine,
} from '@/lib/onboarding';
import { supabase } from '@/lib/supabase';

// "No restrictions" is shown as an option, but saved as an empty list.
const NO_RESTRICTIONS = 'none';
const RESTRICTION_OPTIONS = [
  ...DIETARY_RESTRICTIONS,
  { value: NO_RESTRICTIONS, label: 'No restrictions' },
];

type Saved = {
  region: string | null;
  cuisine: string[];
  dietary_restrictions: string[];
};

// Anything already saved (e.g. coming back after closing the app halfway).
async function loadSaved(householdId: string): Promise<Saved | null> {
  const { data, error } = await supabase
    .from('household')
    .select('region, cuisine, dietary_restrictions')
    .eq('id', householdId)
    .single();
  if (error) return null;
  return {
    region: data.region,
    cuisine: data.cuisine ?? [],
    dietary_restrictions: data.dietary_restrictions ?? [],
  };
}

// Onboarding screen 1 (admin only, #059): the household-wide basics —
// state (#064), cuisine style (#065) and dietary restrictions (#067).
// Language is asked per person on the next screen (#066).
export default function HouseholdBasicsScreen() {
  const { household } = useHousehold();
  const householdId = household?.id;
  const finishStep = useFinishStep('household_basics');

  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [region, setRegion] = useState<string | null>(null);
  const [cuisine, setCuisine] = useState<string[]>([]);
  // Once the admin picks cuisines themselves, changing the state no longer
  // overwrites them.
  const [cuisineTouched, setCuisineTouched] = useState(false);
  const [restrictions, setRestrictions] = useState<string[]>([]);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const apply = useCallback((saved: Saved | null) => {
    if (!saved) {
      setStatus('error');
      return;
    }
    setRegion(saved.region);
    setCuisine(saved.cuisine);
    setCuisineTouched(saved.cuisine.length > 0);
    setRestrictions(saved.dietary_restrictions);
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

  function pickRegion(value: string) {
    setRegion(value);
    // Pre-tick the style usually linked to that state (#065); still editable.
    if (!cuisineTouched) setCuisine([suggestedCuisine(value)]);
  }

  function toggleCuisine(value: string) {
    setCuisineTouched(true);
    setCuisine((current) => {
      if (current.includes(value)) return current.filter((c) => c !== value);
      // "Mixed" doesn't go with the regional styles, but does go with
      // Indo-Chinese / Italian-Continental (same rule as the database).
      if (value === MIXED_CUISINE)
        return [...current.filter((c) => NON_REGIONAL_CUISINES.includes(c)), MIXED_CUISINE];
      if (NON_REGIONAL_CUISINES.includes(value)) return [...current, value];
      return [...current.filter((c) => c !== MIXED_CUISINE), value];
    });
  }

  function toggleRestriction(value: string) {
    if (value === NO_RESTRICTIONS) {
      setRestrictions([]);
      return;
    }
    setRestrictions((current) =>
      current.includes(value) ? current.filter((r) => r !== value) : [...current, value],
    );
  }

  async function save() {
    if (!householdId) return;
    if (!region) {
      setError('Please choose your state.');
      return;
    }
    if (cuisine.length === 0) {
      setError('Please pick at least one cuisine style.');
      return;
    }
    setError(null);
    setIsBusy(true);
    const { data, error } = await supabase
      .from('household')
      .update({ region, cuisine, dietary_restrictions: restrictions })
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
      setError('Only the household admin can change these.');
      return;
    }
    const finishError = await finishStep();
    if (finishError) {
      setIsBusy(false);
      setError(finishError);
    }
  }

  const shownRestrictions = restrictions.length === 0 ? [NO_RESTRICTIONS] : restrictions;
  const halalNote = DIETARY_RESTRICTIONS.find((r) => r.value === 'halal')?.note;

  return (
    <OnboardingScreen
      step="household_basics"
      title="About your household"
      subtitle="This helps MyKitchen suggest dishes your whole household eats."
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
          <QuestionLabel label="Which state do you live in?" />
          <RegionPicker value={region} onChange={pickRegion} disabled={isBusy} />

          <QuestionLabel
            label="What kind of food do you usually cook?"
            hint="Pick as many as you like."
          />
          <ChoiceChips
            options={CUISINES}
            selected={cuisine}
            onToggle={toggleCuisine}
            disabled={isBusy}
          />

          <QuestionLabel
            label="Anything your kitchen never cooks?"
            hint="Applies to everyone in the household."
          />
          <ChoiceChips
            options={RESTRICTION_OPTIONS}
            selected={shownRestrictions}
            onToggle={toggleRestriction}
            disabled={isBusy}
          />
          {restrictions.includes('halal') && halalNote && (
            <ThemedText type="small" themeColor="textSecondary">
              Halal only: {halalNote}
            </ThemedText>
          )}
        </>
      )}
    </OnboardingScreen>
  );
}
