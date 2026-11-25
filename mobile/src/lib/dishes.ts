import type { Option } from '@/lib/onboarding';
import { supabase } from '@/lib/supabase';

// One dish from the shared recipe catalog (#005: no cooking steps, ever).
export type Dish = {
  id: string;
  name: string;
  alternate_names: string[];
  course_type: string;
  cuisine: string;
  diet_tier: 'vegan' | 'vegetarian' | 'eggetarian' | 'non_vegetarian';
  jain_friendly: boolean;
  spice_level: string;
  health_tags: string[];
  contains_beef: boolean;
  contains_pork: boolean;
  contains_egg: boolean;
  contains_onion_garlic: boolean;
  // null for now: the app draws a placeholder card instead (#071).
  photo_url: string | null;
};

// Course tag (#070, #089): exactly one per dish. Same codes as the database
// check. This is also the order of the dish picker's sections.
// "Standalone main" = a complete meal on its own (poha, dosa, biryani,
// noodles, pasta); it says nothing about time of day (#089 vs meal_label).
export const COURSES: Option[] = [
  { value: 'standalone_main', label: 'Standalone main' },
  { value: 'dal', label: 'Dal / Lentil' },
  { value: 'sabzi', label: 'Sabzi / Vegetable' },
  { value: 'non_veg_curry', label: 'Non-veg curry' },
  { value: 'roti', label: 'Roti / Bread' },
  { value: 'rice', label: 'Rice' },
  { value: 'side', label: 'Raita / Side / Salad' },
];

const DISH_COLUMNS =
  'id, name, alternate_names, course_type, cuisine, diet_tier, jain_friendly, spice_level, ' +
  'health_tags, contains_beef, contains_pork, contains_egg, contains_onion_garlic, photo_url';

// The whole catalog. Small enough (~120 now, 150-300 later) to filter on the
// phone. Returns null if it couldn't load.
export async function loadDishes(): Promise<Dish[] | null> {
  const { data, error } = await supabase.from('recipe').select(DISH_COLUMNS).order('name');
  if (error || !data) return null;
  return data as unknown as Dish[];
}

// ---------------------------------------------------------------------------
// Who may be shown which dish
// ---------------------------------------------------------------------------

// Personal diet = the STRICTEST rule the person follows, and they see every
// dish that rule allows (inclusive filter, Saksham 2026-11-11; #068, #080).
const TIERS_ALLOWED: Record<string, Dish['diet_tier'][]> = {
  non_vegetarian: ['vegan', 'vegetarian', 'eggetarian', 'non_vegetarian'],
  eggetarian: ['vegan', 'vegetarian', 'eggetarian'],
  vegetarian: ['vegan', 'vegetarian'],
  vegan: ['vegan'],
};

export function fitsDiet(dish: Dish, diet: string | null): boolean {
  if (diet === 'jain') return dish.jain_friendly;
  // No diet saved (shouldn't happen after "About you"): don't hide anything.
  const allowed = diet ? TIERS_ALLOWED[diet] : undefined;
  return allowed ? allowed.includes(dish.diet_tier) : true;
}

// Household restrictions (#067) are hard exclusions for everyone.
export function fitsRestrictions(dish: Dish, restrictions: string[]): boolean {
  if (restrictions.includes('no_beef') && dish.contains_beef) return false;
  // "Halal only" excludes pork dishes and nothing else (#081).
  if ((restrictions.includes('no_pork') || restrictions.includes('halal')) && dish.contains_pork)
    return false;
  if (restrictions.includes('jain_style') && dish.contains_onion_garlic) return false;
  if (restrictions.includes('eggless') && dish.contains_egg) return false;
  return true;
}

// How many of the household's Health Mode focuses this dish is tagged for.
export function healthMatches(dish: Dish, healthFocus: string[]): number {
  return dish.health_tags.filter((t) => healthFocus.includes(t)).length;
}

// Order for the picker: Health Mode matches first (only when it's on), then
// the household's own cuisine styles, then by course and name.
export function sortForHousehold(
  dishes: Dish[],
  { healthFocus, cuisines }: { healthFocus: string[]; cuisines: string[] },
): Dish[] {
  const courseOrder = COURSES.map((c) => c.value);
  return [...dishes].sort(
    (a, b) =>
      healthMatches(b, healthFocus) - healthMatches(a, healthFocus) ||
      Number(cuisines.includes(b.cuisine)) - Number(cuisines.includes(a.cuisine)) ||
      courseOrder.indexOf(a.course_type) - courseOrder.indexOf(b.course_type) ||
      a.name.localeCompare(b.name),
  );
}

// ---------------------------------------------------------------------------
// Dish search (#036)
// ---------------------------------------------------------------------------

// Lowercase, letters/digits only, single spaces: "Chhole!!  " -> "chhole".
export function normaliseDishText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9ऀ-ॿ]+/g, ' ')
    .trim();
}

function searchableNames(dish: Dish): string[] {
  return [dish.name, ...dish.alternate_names].map(normaliseDishText);
}

export function matchesSearch(dish: Dish, query: string): boolean {
  const q = normaliseDishText(query);
  if (!q) return true;
  return searchableNames(dish).some((n) => n.includes(q));
}

export function isExactMatch(dish: Dish, query: string): boolean {
  const q = normaliseDishText(query);
  return q !== '' && searchableNames(dish).includes(q);
}
