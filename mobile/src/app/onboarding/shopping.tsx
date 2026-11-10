import { useCallback, useEffect, useState } from 'react';

import { ChoiceChips } from '@/components/choice-chips';
import { OnboardingScreen, QuestionLabel, useFinishStep } from '@/components/onboarding-screen';
import { PrimaryButton } from '@/components/primary-button';
import { ThemedText } from '@/components/themed-text';
import { useHousehold } from '@/lib/household';
import { SHOPPING_FREQUENCIES } from '@/lib/onboarding';
import { supabase } from '@/lib/supabase';

type Saved = {
  perishable: string | null;
  staple: string | null;
};

// Anything already saved (e.g. coming back after closing the app halfway).
async function loadSaved(householdId: string): Promise<Saved | null> {
  const { data, error } = await supabase
    .from('household')
    .select('perishable_shopping_frequency, staple_shopping_frequency')
    .eq('id', householdId)
    .single();
  if (error) return null;
  return {
    perishable: data.perishable_shopping_frequency,
    staple: data.staple_shopping_frequency,
  };
}

// Onboarding "Shopping" (admin only, #059): two tap questions with the same
// four options (#062). Feeds how the cart is tiered later (Phase 9).
export default function ShoppingScreen() {
  const { household } = useHousehold();
  const householdId = household?.id;
  const finishStep = useFinishStep('shopping');

  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [perishable, setPerishable] = useState<string | null>(null);
  const [staple, setStaple] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const apply = useCallback((saved: Saved | null) => {
    if (!saved) {
      setStatus('error');
      return;
    }
    setPerishable(saved.perishable);
    setStaple(saved.staple);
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

  async function save() {
    if (!householdId) return;
    if (!perishable || !staple) {
      setError('Please answer both questions.');
      return;
    }
    setError(null);
    setIsBusy(true);
    const { data, error } = await supabase
      .from('household')
      .update({ perishable_shopping_frequency: perishable, staple_shopping_frequency: staple })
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

  return (
    <OnboardingScreen
      step="shopping"
      title="Shopping"
      subtitle="So your shopping list matches how your household actually shops."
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
          <QuestionLabel label="How often do you buy fresh things like vegetables, fruit and milk?" />
          <ChoiceChips
            options={SHOPPING_FREQUENCIES}
            selected={perishable ? [perishable] : []}
            onToggle={setPerishable}
            disabled={isBusy}
          />

          <QuestionLabel label="How often do you buy staples like atta, rice, dal and oil?" />
          <ChoiceChips
            options={SHOPPING_FREQUENCIES}
            selected={staple ? [staple] : []}
            onToggle={setStaple}
            disabled={isBusy}
          />
        </>
      )}
    </OnboardingScreen>
  );
}
