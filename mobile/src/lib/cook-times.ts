import { loadMealTimes, type MealTime } from '@/components/meal-times-editor';
import { supabase } from '@/lib/supabase';

// Shared by the "Cook & meal times" screen and the onboarding cook screen.

export type ActiveCook = {
  name: string | null;
  // "HH:MM:SS", sorted. Empty = not set yet.
  arrivalTimes: string[];
};

export type Loaded = {
  cook: ActiveCook | null;
  mealTimes: MealTime[];
};

export async function loadCookAndMealTimes(householdId: string): Promise<Loaded | null> {
  const [assignment, meals] = await Promise.all([
    supabase
      .from('cook_assignment')
      .select('arrival_times, cook:cook_id (name)')
      .eq('household_id', householdId)
      .eq('active', true)
      .maybeSingle(),
    loadMealTimes(householdId),
  ]);
  if (assignment.error || meals.error) return null;

  const row = assignment.data;
  // Without generated database types, supabase-js guesses the cook join is a
  // list; it's really one cook (cook_assignment -> cook is many-to-one).
  const cook = row?.cook as unknown as { name: string | null } | null;
  return {
    cook: row ? { name: cook?.name ?? null, arrivalTimes: row.arrival_times ?? [] } : null,
    mealTimes: (meals.data as MealTime[] | null) ?? [],
  };
}

// Which sections to show (#074): the household's meal times are what the
// countdown uses whenever there's no cook, or the cook's arrival times aren't
// set yet — so that's when they're shown.
//
// OPEN (Phase 10, with Master Cowork — see CLAUDE.md): should meal times also
// cover meals a part-time cook doesn't do? If yes, make this return true and
// both sections show side by side; nothing else needs to change.
export function shouldShowMealTimes(cook: ActiveCook | null) {
  return !cook || cook.arrivalTimes.length === 0;
}
