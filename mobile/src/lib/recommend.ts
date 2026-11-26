// ===========================================================================
// DEMO PROTOTYPE of the Phase 8 recommendation engine (built 2026-11-26 for an
// AIML class demo, branch demo-ai). NOT the final engine.
//
// What it does: content-based filtering.
//   1. Hard filters: the person's diet (inclusive, #083) and the household's
//      dietary restrictions (#067/#081). A filtered-out dish is never scored.
//   2. Every dish becomes a feature vector (cuisine, course, spice, diet tier,
//      health tags, ingredients).
//   3. The person's taste profile = the average vector of their liked dishes
//      (person_liked_recipe). Each candidate is scored by cosine similarity.
//   4. Small boosts: the household's cuisine styles (#065/#088) and Health
//      Mode focus (#010), only when Health Mode is on (#061).
//   5. No liked dishes -> the profile is built from the household's cuisines
//      + Health Mode focus instead.
//
// What the real Phase 8 engine will add: recency (#040), inventory fit,
// cook-skill fit (#051), typical meal times (#091), a ranked shortlist per
// meal slot (#096: a demo of it now lives in meal-plan.ts) and LLM "why"
// explanations. It's app-side and read-only:
// it reads existing tables and writes nothing.
// ===========================================================================

import { fitsDiet, fitsRestrictions, healthMatches, loadDishes, type Dish } from '@/lib/dishes';
import { CUISINES, HEALTH_FOCUSES, MIXED_CUISINE } from '@/lib/onboarding';
import { supabase } from '@/lib/supabase';

export type Recommendation = {
  dish: Dish;
  score: number; // 0..1, shown as a match %
  reason: string; // one line: why this dish
};

export type RecommendInput = {
  dishes: Dish[];
  ingredientsByDish: Map<string, string[]>; // recipe id -> ingredient ids
  likedIds: string[];
  diet: string | null;
  restrictions: string[];
  householdCuisines: string[];
  healthFocus: string[]; // empty when Health Mode is off
};

// ---------------------------------------------------------------------------
// Feature vectors
// ---------------------------------------------------------------------------

// How much each group of features counts. The ingredient block is scaled to
// length 1 first (see below), so a dish with 15 ingredients doesn't outweigh
// its cuisine/course just by having many ingredients.
const WEIGHTS = {
  cuisine: 1.0,
  course: 1.0,
  ingredients: 1.0,
  spice: 0.5,
  diet: 0.5,
  health: 0.5,
};

// Final score = mostly similarity, plus two small boosts. Adds up to 1 max.
const SCORE_MIX = { similarity: 0.85, cuisine: 0.1, health: 0.05 };

const TOP_N = 5;
const MAX_PER_COURSE = 2; // keep the top 5 varied (not five dals)

type Vector = Map<string, number>; // sparse: feature name -> value

function dishVector(dish: Dish, ingredientIds: string[]): Vector {
  const v: Vector = new Map();
  v.set(`cuisine:${dish.cuisine}`, WEIGHTS.cuisine);
  v.set(`course:${dish.course_type}`, WEIGHTS.course);
  v.set(`spice:${dish.spice_level}`, WEIGHTS.spice);
  v.set(`diet:${dish.diet_tier}`, WEIGHTS.diet);
  for (const tag of dish.health_tags) v.set(`health:${tag}`, WEIGHTS.health);
  if (ingredientIds.length > 0) {
    const each = WEIGHTS.ingredients / Math.sqrt(ingredientIds.length);
    for (const id of ingredientIds) v.set(`ing:${id}`, each);
  }
  return v;
}

function averageVector(vectors: Vector[]): Vector {
  const sum: Vector = new Map();
  for (const v of vectors) for (const [k, x] of v) sum.set(k, (sum.get(k) ?? 0) + x);
  for (const [k, x] of sum) sum.set(k, x / vectors.length);
  return sum;
}

function cosine(a: Vector, b: Vector): number {
  let dot = 0;
  let a2 = 0;
  let b2 = 0;
  for (const [k, x] of a) {
    a2 += x * x;
    const y = b.get(k);
    if (y !== undefined) dot += x * y;
  }
  for (const y of b.values()) b2 += y * y;
  return a2 === 0 || b2 === 0 ? 0 : dot / Math.sqrt(a2 * b2);
}

// ---------------------------------------------------------------------------
// Explanations
// ---------------------------------------------------------------------------

const COURSE_SHORT: Record<string, string> = {
  standalone_main: 'complete meal',
  dal: 'dal',
  sabzi: 'sabzi',
  rice: 'rice',
  roti: 'roti',
  non_veg_curry: 'non-veg curry',
  side: 'side',
};

function cuisineLabel(value: string) {
  return CUISINES.find((c) => c.value === value)?.label ?? value;
}

function healthLabels(dish: Dish, healthFocus: string[]) {
  return HEALTH_FOCUSES.filter(
    (f) => healthFocus.includes(f.value) && dish.health_tags.includes(f.value),
  ).map((f) => f.label.toLowerCase());
}

// "Similar to Rajma you liked: Punjabi, dal, 4 shared ingredients"
function likedReason(dish: Dish, closest: Dish, sharedIngredients: number): string {
  const traits: string[] = [];
  if (dish.cuisine === closest.cuisine) traits.push(cuisineLabel(dish.cuisine));
  if (dish.course_type === closest.course_type) traits.push(COURSE_SHORT[dish.course_type] ?? dish.course_type);
  if (dish.spice_level === closest.spice_level) traits.push(`${dish.spice_level} spice`);
  if (sharedIngredients > 0)
    traits.push(`${sharedIngredients} shared ingredient${sharedIngredients === 1 ? '' : 's'}`);
  return `Similar to ${closest.name} you liked${traits.length ? `: ${traits.slice(0, 3).join(', ')}` : ''}`;
}

function withHealth(reason: string, dish: Dish, healthFocus: string[]): string {
  const h = healthLabels(dish, healthFocus);
  if (!h.length) return reason;
  // At most 2 named, so the line stays one line on a phone.
  const more = h.length > 2 ? ` +${h.length - 2}` : '';
  return `${reason} · Health: ${h.slice(0, 2).join(', ')}${more}`;
}

// ---------------------------------------------------------------------------
// The engine (pure: same input -> same output, no database calls)
// ---------------------------------------------------------------------------

// Every dish this person may eat, best first, each with its match % and a
// one-line reason. Used by "Today's plan" (meal-plan.ts), which needs the
// whole ranking per course, not just the top 5.
export function rankAll(input: RecommendInput): Recommendation[] {
  const { dishes, ingredientsByDish, likedIds, diet, restrictions, healthFocus } = input;
  const householdCuisines = input.householdCuisines.filter((c) => c !== MIXED_CUISINE);

  const ingredientsOf = (d: Dish) => ingredientsByDish.get(d.id) ?? [];
  const vectors = new Map(dishes.map((d) => [d.id, dishVector(d, ingredientsOf(d))]));

  // 1. Hard filters first. Liked dishes are left out of the results (they
  //    already know them), but still shape the profile.
  const liked = dishes.filter((d) => likedIds.includes(d.id));
  const candidates = dishes.filter(
    (d) => !likedIds.includes(d.id) && fitsDiet(d, diet) && fitsRestrictions(d, restrictions),
  );

  // 2. Taste profile: average of liked dishes, or (cold start) the household's
  //    cuisines + Health Mode focus written in the same feature space.
  const hasLikes = liked.length > 0;
  let profile: Vector;
  if (hasLikes) {
    profile = averageVector(liked.map((d) => vectors.get(d.id)!));
  } else {
    profile = new Map();
    for (const c of householdCuisines) profile.set(`cuisine:${c}`, WEIGHTS.cuisine);
    for (const h of healthFocus) profile.set(`health:${h}`, WEIGHTS.health);
  }

  // 3. Score.
  const scored = candidates.map((dish) => {
    const v = vectors.get(dish.id)!;
    const similarity = cosine(profile, v);
    const cuisineBoost = householdCuisines.includes(dish.cuisine) ? 1 : 0;
    const healthBoost = healthFocus.length ? healthMatches(dish, healthFocus) / healthFocus.length : 0;
    const score =
      SCORE_MIX.similarity * similarity +
      SCORE_MIX.cuisine * cuisineBoost +
      SCORE_MIX.health * healthBoost;
    return { dish, v, score };
  });
  scored.sort((a, b) => b.score - a.score || a.dish.name.localeCompare(b.dish.name));

  // 4. One-line reason each.
  return scored.map(({ dish, v, score }) => {
    let reason: string;
    if (hasLikes) {
      // The single liked dish this one is closest to.
      let closest = liked[0];
      let best = -1;
      for (const l of liked) {
        const s = cosine(vectors.get(l.id)!, v);
        if (s > best) {
          best = s;
          closest = l;
        }
      }
      const mine = new Set(ingredientsOf(dish));
      const shared = ingredientsOf(closest).filter((id) => mine.has(id)).length;
      reason = likedReason(dish, closest, shared);
    } else if (householdCuisines.includes(dish.cuisine)) {
      reason = `Fits your household's ${cuisineLabel(dish.cuisine)} style`;
    } else {
      reason = 'A popular pick to get you started';
    }
    return { dish, score: Math.min(1, score), reason: withHealth(reason, dish, healthFocus) };
  });
}

// "Recommended for you": the top N, at most MAX_PER_COURSE from one course.
export function recommend(input: RecommendInput): Recommendation[] {
  const perCourse = new Map<string, number>();
  const top: Recommendation[] = [];
  for (const r of rankAll(input)) {
    const n = perCourse.get(r.dish.course_type) ?? 0;
    if (n >= MAX_PER_COURSE) continue;
    perCourse.set(r.dish.course_type, n + 1);
    top.push(r);
    if (top.length === TOP_N) break;
  }
  return top;
}

// ---------------------------------------------------------------------------
// Loading (read-only)
// ---------------------------------------------------------------------------

// recipe_ingredient has ~1,100 rows; Supabase returns at most 1,000 per
// request, so read it in pages.
async function loadIngredientsByDish(): Promise<Map<string, string[]> | null> {
  const PAGE = 1000;
  const map = new Map<string, string[]>();
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from('recipe_ingredient')
      .select('recipe_id, ingredient_id')
      .order('id')
      .range(from, from + PAGE - 1);
    if (error || !data) return null;
    for (const row of data) {
      const list = map.get(row.recipe_id) ?? [];
      list.push(row.ingredient_id);
      map.set(row.recipe_id, list);
    }
    if (data.length < PAGE) return map;
  }
}

export type RecommendResult = { recommendations: Recommendation[]; basedOnLikes: number };

// Everything the engine needs for this login (read-only). null = couldn't load.
export async function loadRecommendInput(
  userId: string,
  householdId: string,
): Promise<RecommendInput | null> {
  const [person, household, dishes, ingredientsByDish] = await Promise.all([
    supabase.from('person').select('id, diet_type').eq('user_id', userId).single(),
    supabase
      .from('household')
      .select('dietary_restrictions, cuisine, health_mode_enabled, health_mode_focus')
      .eq('id', householdId)
      .single(),
    loadDishes(),
    loadIngredientsByDish(),
  ]);
  if (person.error || household.error || !dishes || !ingredientsByDish) return null;

  const liked = await supabase
    .from('person_liked_recipe')
    .select('recipe_id')
    .eq('person_id', person.data.id);
  if (liked.error) return null;

  return {
    dishes,
    ingredientsByDish,
    likedIds: liked.data.map((l) => l.recipe_id as string),
    diet: person.data.diet_type,
    restrictions: household.data.dietary_restrictions ?? [],
    householdCuisines: household.data.cuisine ?? [],
    healthFocus: household.data.health_mode_enabled ? (household.data.health_mode_focus ?? []) : [],
  };
}

// The top 5 for "Recommended for you". null = couldn't load.
export async function loadRecommendations(
  userId: string,
  householdId: string,
): Promise<RecommendResult | null> {
  const input = await loadRecommendInput(userId, householdId);
  if (!input) return null;
  return { recommendations: recommend(input), basedOnLikes: input.likedIds.length };
}
