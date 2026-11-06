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
const BUILT_STEPS: readonly OnboardingStep[] = ['household_basics'];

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

export type Option<T extends string = string> = { value: T; label: string };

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

// Cuisine style (#065): 8 named styles + the catch-all.
export const MIXED_CUISINE = 'mixed';
export const CUISINES: Option[] = [
  { value: 'north_indian', label: 'North Indian' },
  { value: 'south_indian', label: 'South Indian' },
  { value: 'punjabi', label: 'Punjabi' },
  { value: 'gujarati', label: 'Gujarati' },
  { value: 'bengali', label: 'Bengali' },
  { value: 'maharashtrian', label: 'Maharashtrian' },
  { value: 'rajasthani', label: 'Rajasthani' },
  { value: 'hyderabadi_deccan', label: 'Hyderabadi/Deccan' },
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
