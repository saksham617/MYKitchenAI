import { useCallback, useEffect, useRef, useState } from 'react';

import { ArrivalTimesEditor } from '@/components/arrival-times-editor';
import { ChoiceChips } from '@/components/choice-chips';
import { InviteCodeCard } from '@/components/invite-code-card';
import { MealTimesEditor, type MealTimesEditorHandle } from '@/components/meal-times-editor';
import { OnboardingScreen, QuestionLabel, useFinishStep } from '@/components/onboarding-screen';
import { PrimaryButton } from '@/components/primary-button';
import { ThemedText } from '@/components/themed-text';
import { loadCookAndMealTimes, shouldShowMealTimes, type Loaded } from '@/lib/cook-times';
import { useHousehold } from '@/lib/household';

const HAS_COOK_OPTIONS = [
  { value: 'yes', label: 'Yes, we have a cook' },
  { value: 'no', label: 'No, we cook ourselves' },
];

// Onboarding "Cook & meal times" (admin only, #059, #074). The yes/no answer
// isn't saved anywhere: "yes" only means "show the cook code now". Once a
// cook has actually joined, the question is skipped (infer before ask, #002).
// Meal times are always asked while there are no arrival times, because
// they drive the countdown until then (#074) — pre-filled so they never block.
export default function CookMealTimesScreen() {
  const { household } = useHousehold();
  const householdId = household?.id;
  const finishStep = useFinishStep('cook_meal_times');
  const mealTimesRef = useRef<MealTimesEditorHandle>(null);

  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [data, setData] = useState<Loaded | null>(null);
  const [hasCook, setHasCook] = useState<'yes' | 'no' | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const apply = useCallback((result: Loaded | null) => {
    if (!result) {
      setStatus('error');
      return;
    }
    setData(result);
    setStatus('ready');
  }, []);

  useEffect(() => {
    if (!householdId) return;
    // Ignore a slow answer that arrives after leaving the screen.
    let isStale = false;
    loadCookAndMealTimes(householdId).then((result) => {
      if (!isStale) apply(result);
    });
    return () => {
      isStale = true;
    };
  }, [householdId, apply]);

  async function retry() {
    if (!householdId) return;
    setStatus('loading');
    apply(await loadCookAndMealTimes(householdId));
  }

  const cook = data?.cook ?? null;
  const showMealTimes = shouldShowMealTimes(cook);

  async function next() {
    if (!data) return;
    if (!cook && !hasCook) {
      setError('Please tell us whether you have a cook.');
      return;
    }
    setError(null);
    setIsBusy(true);
    if (showMealTimes) {
      const editor = mealTimesRef.current;
      if (editor?.isEmpty()) {
        setIsBusy(false);
        setError('Please add at least one meal time.');
        return;
      }
      if (editor && !(await editor.save())) {
        setIsBusy(false);
        // The editor shows what went wrong under the meal times.
        setError('Couldn’t save the meal times — see above.');
        return;
      }
    }
    const finishError = await finishStep();
    if (finishError) {
      setIsBusy(false);
      setError(finishError);
    }
  }

  return (
    <OnboardingScreen
      step="cook_meal_times"
      title="Cook & meal times"
      subtitle="MyKitchen plans each meal backwards from when cooking starts."
      onNext={next}
      isBusy={isBusy}
      error={error}>
      {status === 'loading' && <ThemedText themeColor="textSecondary">Loading…</ThemedText>}
      {status === 'error' && (
        <>
          <ThemedText>Couldn&apos;t load your cook and meal times. Check your internet connection.</ThemedText>
          <PrimaryButton label="Try again" onPress={retry} />
        </>
      )}
      {status === 'ready' && data && householdId && (
        <>
          {cook ? (
            <>
              <QuestionLabel
                label={`Your cook: ${cook.name ?? 'name not set'}`}
                hint="When does your cook usually arrive? You can add up to 4 times, or set them later."
              />
              <ArrivalTimesEditor
                initialTimes={cook.arrivalTimes}
                canEdit
                // Update in place, so meal times hide once arrival times exist.
                onSaved={(times) =>
                  setData((d) => (d?.cook ? { ...d, cook: { ...d.cook, arrivalTimes: times } } : d))
                }
              />
            </>
          ) : (
            <>
              <QuestionLabel label="Do you have a cook who comes to your home?" />
              <ChoiceChips
                options={HAS_COOK_OPTIONS}
                selected={hasCook ? [hasCook] : []}
                onToggle={(v) => setHasCook(v as 'yes' | 'no')}
                disabled={isBusy}
              />
              {hasCook === 'yes' && (
                <>
                  <ThemedText type="small" themeColor="textSecondary">
                    Share this code with your cook. They install MyKitchen, tap Join, choose
                    &quot;I&apos;m a cook&quot; and enter it. Once they&apos;ve joined, you can set
                    their arrival times from Home → Cook &amp; meal times.
                  </ThemedText>
                  <InviteCodeCard householdId={householdId} type="cook" isAdmin />
                </>
              )}
            </>
          )}

          {showMealTimes && (cook || hasCook) && (
            <>
              <QuestionLabel
                label="When do you usually eat?"
                hint={
                  hasCook === 'yes' || cook
                    ? 'Used until your cook’s arrival times are set.'
                    : 'MyKitchen times its suggestions and shopping list to these.'
                }
              />
              <MealTimesEditor
                ref={mealTimesRef}
                householdId={householdId}
                initialMealTimes={data.mealTimes}
                canEdit
                showSaveButton={false}
              />
            </>
          )}
        </>
      )}
    </OnboardingScreen>
  );
}
