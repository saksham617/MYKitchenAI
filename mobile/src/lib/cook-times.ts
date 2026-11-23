import { mealOrder, type CookArrival, type MealTime } from '@/lib/meals';
import { supabase } from '@/lib/supabase';

// Shared by the "Cook & meal times" screen and the onboarding cook screen.

export type ActiveCook = {
  name: string | null;
  // One per meal the cook comes for (#078). Empty = not set yet.
  arrivals: CookArrival[];
};

export type Loaded = {
  cook: ActiveCook | null;
  mealTimes: MealTime[];
};

export async function loadCookAndMealTimes(householdId: string): Promise<Loaded | null> {
  const [assignment, meals] = await Promise.all([
    supabase
      .from('cook_assignment')
      .select('cook:cook_id (name), arrivals:cook_arrival_time (meal_label, arrival_time)')
      .eq('household_id', householdId)
      .eq('active', true)
      .maybeSingle(),
    supabase
      .from('household_meal_time')
      .select('meal_label, target_time')
      .eq('household_id', householdId)
      .eq('active', true),
  ]);
  if (assignment.error || meals.error) return null;

  const row = assignment.data;
  // Without generated database types, supabase-js guesses the cook join is a
  // list; it's really one cook (cook_assignment -> cook is many-to-one).
  const cook = row?.cook as unknown as { name: string | null } | null;
  const arrivals = (row?.arrivals as CookArrival[] | null) ?? [];
  const mealTimes = (meals.data as MealTime[] | null) ?? [];
  return {
    cook: row ? { name: cook?.name ?? null, arrivals } : null,
    mealTimes: [...mealTimes].sort((a, b) => mealOrder(a.meal_label) - mealOrder(b.meal_label)),
  };
}
