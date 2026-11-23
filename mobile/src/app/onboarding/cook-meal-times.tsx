import { useCallback, useEffect, useRef, useState } from 'react';

import { ChoiceChips } from '@/components/choice-chips';
import { InviteCodeCard } from '@/components/invite-code-card';
import { MealPlanEditor, type MealPlanEditorHandle } from '@/components/meal-plan-editor';
import { OnboardingScreen, QuestionLabel, useFinishStep } from '@/components/onboarding-screen';
import { PrimaryButton } from '@/components/primary-button';
import { ThemedText } from '@/components/themed-text';
import { loadCookAndMealTimes, type Loaded } from '@/lib/cook-times';
import { useHousehold } from '@/lib/household';

const HAS_COOK_OPTIONS = [
  { value: 'yes', label: 'Yes, we have a cook' },
  { value: 'no', label: 'No, we cook ourselves' },
];

// Onboarding "Cook & meal times" (admin only, #059, #074). The yes/no answer
// isn't saved anywhere: "yes" only means "show the cook code now". Once a
// cook has actually joined, the question is skipped (infer before ask, #002)
// and each meal also gets a "cook comes for this meal" switch (#078, #079).
// Meal times are always asked, pre-filled so they never block: they're the
// fallback for every meal the cook doesn't come for (#079).
export default function CookMealTimesScreen() {
  const { household } = useHousehold();
  const householdId = household?.id;
  const finishStep = useFinishStep('cook_meal_times');
  const editorRef = useRef<MealPlanEditorHandle>(null);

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

  async function next() {
    if (!data) return;
    if (!cook && !hasCook) {
      setError('Please tell us whether you have a cook.');
      return;
    }
    setError(null);
    setIsBusy(true);
    const editor = editorRef.current;
    if (editor?.isEmpty()) {
      setIsBusy(false);
      setError('Please add at least one meal.');
      return;
    }
    if (editor && !(await editor.save())) {
      setIsBusy(false);
      // The editor shows what went wrong under the meals.
      setError('Couldn’t save your meals — see above.');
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
          {!cook && (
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
                    &quot;I&apos;m a cook&quot; and enter it. Once they&apos;ve joined, you can say
                    which meals they come for from Home → Cook &amp; meal times.
                  </ThemedText>
                  <InviteCodeCard householdId={householdId} type="cook" isAdmin />
                </>
              )}
            </>
          )}

          {(cook || hasCook) && (
            <>
              <QuestionLabel
                label={cook ? `Your meals, and when ${cook.name ?? 'your cook'} comes` : 'When do you usually eat?'}
                hint={
                  cook
                    ? 'For each meal, switch on whether your cook comes and when they arrive. Meals they don’t come for use your own time.'
                    : hasCook === 'yes'
                      ? 'Used for every meal until your cook joins and you set their times.'
                      : 'MyKitchen times its suggestions and shopping list to these.'
                }
              />
              <MealPlanEditor
                ref={editorRef}
                initialMealTimes={data.mealTimes}
                cook={cook}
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
