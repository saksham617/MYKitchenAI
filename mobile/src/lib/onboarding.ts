import { supabase } from '@/lib/supabase';

// ---------------------------------------------------------------------------
// Which screens each person goes through, and in what order (#059).
// ---------------------------------------------------------------------------

// Every onboarding screen, in #059's order. The database stores the last one
// a person finished (person.onboarding_step), so these names must match its
// check list exactly.
export const ALL_STEPS = [
  'household_basics', // admin only
  'about_you',
  'cook_meal_times', // admin only
  'shopping', // admin only
  'health_mode', // admin only
  'dishes',
] as const;
export type OnboardingStep = (typeof ALL_STEPS)[number];

// Screens that exist in the app so far. A screen is added here when it's
// built (5.2, 5.3, 5.4); people who had already finished the older screens
// then resume at the new one automatically.
const BUILT_STEPS: readonly OnboardingStep[] = [
  'household_basics',
  'about_you',
  'cook_meal_times',
  'shopping',
  'health_mode',
  'dishes',
];

// Household-wide questions are for the admin only; everyone (including people
// who join later with a code) answers the personal ones.
const ADMIN_ONLY_STEPS: readonly OnboardingStep[] = [
  'household_basics',
  'cook_meal_times',
  'shopping',
  'health_mode',
];

export function stepsFor(isAdmin: boolean): OnboardingStep[] {
  return ALL_STEPS.filter(
    (s) => BUILT_STEPS.includes(s) && (isAdmin || !ADMIN_ONLY_STEPS.includes(s)),
  );
}

// The screen this person should see next, or null if they're finished.
export function nextStep(
  lastFinished: OnboardingStep | null,
  isAdmin: boolean,
): OnboardingStep | null {
  const finishedIndex = lastFinished ? ALL_STEPS.indexOf(lastFinished) : -1;
  return stepsFor(isAdmin).find((s) => ALL_STEPS.indexOf(s) > finishedIndex) ?? null;
}

// Saves "I finished this screen" for the logged-in person.
export async function markStepFinished(userId: string, step: OnboardingStep) {
  return supabase.from('person').update({ onboarding_step: step }).eq('user_id', userId);
}

// ---------------------------------------------------------------------------
// Exact option lists from CLAUDE.md section 4a. Stored values are short
// codes; the labels are what people see.
// ---------------------------------------------------------------------------

// `description` is an optional one-line explanation shown under the label
// (ChoiceChips then shows the options as a full-width list instead of pills).
export type Option<T extends string = string> = { value: T; label: string; description?: string };

// Region (#064): 28 states + 8 union territories, grouped by zone only to make
// the list easier to scroll. The stored value is the state/UT.
export const REGION_ZONES: { zone: string; regions: Option[] }[] = [
  {
    zone: 'North',
    regions: [
      { value: 'chandigarh', label: 'Chandigarh' },
      { value: 'delhi', label: 'Delhi' },
      { value: 'haryana', label: 'Haryana' },
      { value: 'himachal_pradesh', label: 'Himachal Pradesh' },
      { value: 'jammu_kashmir', label: 'Jammu and Kashmir' },
      { value: 'ladakh', label: 'Ladakh' },
      { value: 'punjab', label: 'Punjab' },
      { value: 'rajasthan', label: 'Rajasthan' },
    ],
  },
  {
    zone: 'Central',
    regions: [
      { value: 'chhattisgarh', label: 'Chhattisgarh' },
      { value: 'madhya_pradesh', label: 'Madhya Pradesh' },
      { value: 'uttar_pradesh', label: 'Uttar Pradesh' },
      { value: 'uttarakhand', label: 'Uttarakhand' },
    ],
  },
  {
    zone: 'East',
    regions: [
      { value: 'bihar', label: 'Bihar' },
      { value: 'jharkhand', label: 'Jharkhand' },
      { value: 'odisha', label: 'Odisha' },
      { value: 'west_bengal', label: 'West Bengal' },
    ],
  },
  {
    zone: 'West',
    regions: [
      { value: 'dadra_nagar_haveli_daman_diu', label: 'Dadra and Nagar Haveli and Daman and Diu' },
      { value: 'goa', label: 'Goa' },
      { value: 'gujarat', label: 'Gujarat' },
      { value: 'maharashtra', label: 'Maharashtra' },
    ],
  },
  {
    zone: 'South',
    regions: [
      { value: 'andaman_nicobar', label: 'Andaman and Nicobar Islands' },
      { value: 'andhra_pradesh', label: 'Andhra Pradesh' },
      { value: 'karnataka', label: 'Karnataka' },
      { value: 'kerala', label: 'Kerala' },
      { value: 'lakshadweep', label: 'Lakshadweep' },
      { value: 'puducherry', label: 'Puducherry' },
      { value: 'tamil_nadu', label: 'Tamil Nadu' },
      { value: 'telangana', label: 'Telangana' },
    ],
  },
  {
    zone: 'Northeast',
    regions: [
      { value: 'arunachal_pradesh', label: 'Arunachal Pradesh' },
      { value: 'assam', label: 'Assam' },
      { value: 'manipur', label: 'Manipur' },
      { value: 'meghalaya', label: 'Meghalaya' },
      { value: 'mizoram', label: 'Mizoram' },
      { value: 'nagaland', label: 'Nagaland' },
      { value: 'sikkim', label: 'Sikkim' },
      { value: 'tripura', label: 'Tripura' },
    ],
  },
];

export function regionLabel(value: string | null) {
  for (const z of REGION_ZONES) {
    const found = z.regions.find((r) => r.value === value);
    if (found) return found.label;
  }
  return null;
}

// Cuisine style (#065, #088): 10 named styles + the catch-all.
export const MIXED_CUISINE = 'mixed';
// Not tied to a region (#088): never pre-ticked from the state, and "Mixed"
// may be combined with these (Saksham, 2026-11-25) but not with the 8
// regional styles. Same rule as the database check.
export const NON_REGIONAL_CUISINES = ['indo_chinese', 'italian_continental'];
export const CUISINES: Option[] = [
  { value: 'north_indian', label: 'North Indian' },
  { value: 'south_indian', label: 'South Indian' },
  { value: 'punjabi', label: 'Punjabi' },
  { value: 'gujarati', label: 'Gujarati' },
  { value: 'bengali', label: 'Bengali' },
  { value: 'maharashtrian', label: 'Maharashtrian' },
  { value: 'rajasthani', label: 'Rajasthani' },
  { value: 'hyderabadi_deccan', label: 'Hyderabadi/Deccan' },
  { value: 'indo_chinese', label: 'Indo-Chinese' },
  { value: 'italian_continental', label: 'Italian/Continental' },
  { value: MIXED_CUISINE, label: 'Mixed / no strong preference' },
];

// The style pre-ticked after picking a state (#065), editable. States with no
// clear match among the 8 styles get "Mixed". Drafted by Claude Code
// 2026-11-07 — for Saksham to spot-check.
const CUISINE_FOR_REGION: Record<string, string> = {
  chandigarh: 'punjabi',
  punjab: 'punjabi',
  delhi: 'north_indian',
  haryana: 'north_indian',
  himachal_pradesh: 'north_indian',
  jammu_kashmir: 'north_indian',
  ladakh: 'north_indian',
  uttar_pradesh: 'north_indian',
  uttarakhand: 'north_indian',
  madhya_pradesh: 'north_indian',
  chhattisgarh: 'north_indian',
  bihar: 'north_indian',
  jharkhand: 'north_indian',
  rajasthan: 'rajasthani',
  gujarat: 'gujarati',
  dadra_nagar_haveli_daman_diu: 'gujarati',
  maharashtra: 'maharashtrian',
  west_bengal: 'bengali',
  tripura: 'bengali',
  telangana: 'hyderabadi_deccan',
  andhra_pradesh: 'south_indian',
  karnataka: 'south_indian',
  kerala: 'south_indian',
  tamil_nadu: 'south_indian',
  puducherry: 'south_indian',
  lakshadweep: 'south_indian',
};

export function suggestedCuisine(region: string): string {
  return CUISINE_FOR_REGION[region] ?? MIXED_CUISINE;
}

// Household dietary restrictions (#067). "No restrictions" is stored as an
// empty list, so it isn't one of these.
export const DIETARY_RESTRICTIONS: (Option & { note?: string })[] = [
  { value: 'no_beef', label: 'No beef' },
  { value: 'no_pork', label: 'No pork' },
  { value: 'jain_style', label: 'Jain-style (no onion/garlic)' },
  { value: 'eggless', label: 'Eggless kitchen' },
  {
    value: 'halal',
    label: 'Halal only',
    // #081: must say plainly what it does and doesn't do.
    note: "Excludes pork dishes; you'll need to source halal meat yourself.",
  },
];

// Personal diet type (#068), one per person. A "Jain" person will only be
// shown jain_friendly dishes (#080).
// Asked as "the strictest rule you follow", ordered least -> most strict.
// The filter is INCLUSIVE (Saksham, 2026-11-11): non_vegetarian = all dishes,
// eggetarian = veg + egg, vegetarian = veg (incl. vegan), vegan = vegan only,
// jain = jain_friendly only (#080). The descriptions must match that rule.
export const DIET_TYPES: Option[] = [
  {
    value: 'non_vegetarian',
    label: 'Non-vegetarian',
    description: 'You eat everything, including vegetarian dishes.',
  },
  {
    value: 'eggetarian',
    label: 'Eggetarian',
    description: 'No meat, but eggs are fine — plus all vegetarian dishes.',
  },
  {
    value: 'vegetarian',
    label: 'Vegetarian',
    description: 'No meat or eggs — includes vegan dishes too.',
  },
  {
    value: 'vegan',
    label: 'Vegan',
    description: 'No animal products at all, including dairy.',
  },
  {
    value: 'jain',
    label: 'Jain',
    description: 'Vegetarian, plus no onion, garlic, root vegetables, or eggs.',
  },
];

// Spice level (#069): the same 3 levels are used to tag recipes.
export const SPICE_LEVELS: Option[] = [
  { value: 'mild', label: 'Mild' },
  { value: 'medium', label: 'Medium' },
  { value: 'spicy', label: 'Spicy' },
];

// Language (#066), per person, default English. Only changes the language of
// "why we suggested this" text and what typed dish names are matched in —
// the app's own buttons and labels stay English.
export const DEFAULT_LANGUAGE = 'english';
export const LANGUAGES: Option[] = [
  { value: 'english', label: 'English' },
  { value: 'hindi', label: 'Hindi' },
  { value: 'hinglish', label: 'Hinglish' },
];

// Shopping frequency (#062): the SAME four options for both questions. The
// codes are the ones the original schema already checks for.
export const SHOPPING_FREQUENCIES: Option[] = [
  { value: 'daily', label: 'Daily' },
  { value: 'few_times_week', label: 'A few times a week' },
  { value: 'weekly', label: 'About once a week' },
  { value: 'monthly', label: 'Monthly or less' },
];

// Health Mode nutrient focus (#010/#061). Household-wide; at least one is
// required when Health Mode is on (database check).
export const HEALTH_FOCUSES: Option[] = [
  { value: 'more_protein', label: 'More protein' },
  { value: 'less_oil', label: 'Less oil' },
  { value: 'more_fibre', label: 'More fibre' },
  { value: 'lower_sodium', label: 'Lower sodium' },
  { value: 'lighter_overall', label: 'Lighter overall' },
];
