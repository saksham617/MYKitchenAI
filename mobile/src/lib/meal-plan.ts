// ===========================================================================
// DEMO PROTOTYPE of Phases 8/10 (built 2026-11-26 for an AIML class demo,
// branch demo-ai). NOT the final engine or scheduler. App-side, read-only,
// nothing here is saved anywhere.
//
//   nextMeal()   which meal is coming up next, and what time anchors it:
//                the cook's arrival if the cook comes for that meal,
//                otherwise the household's own time for it (#079).
//   buildMeal()  a balanced meal from the recommender's full ranking (#039):
//                dal + sabzi + (roti or rice), or one Standalone main on its
//                own (#089). Each slot keeps its ranked list, so a swap is
//                just "the next one down" (#096).
//
// Not decided product policy: the combo-vs-standalone rule below, and the
// lack of a time-of-day check (poha could come up at dinner until #091's
// typical_meal_times exists).
// ===========================================================================

import type { ActiveCook } from '@/lib/cook-times';
import { mealName, mealOrder, type MealLabel, type MealTime } from '@/lib/meals';
import type { Recommendation } from '@/lib/recommend';

// ---------------------------------------------------------------------------
// Next meal
// ---------------------------------------------------------------------------

export type NextMeal = {
  label: MealLabel;
  name: string; // "Lunch"
  time: string; // "HH:MM:SS", the anchor time
  cookName: string | null; // set when the anchor is the cook's arrival
  at: Date; // the next time this anchor happens (today or tomorrow)
};

function nextOccurrence(time: string, now: Date) {
  const [h, m = '0'] = time.split(':');
  const at = new Date(now);
  at.setHours(Number(h), Number(m), 0, 0);
  if (at.getTime() <= now.getTime()) at.setDate(at.getDate() + 1);
  return at;
}

// null = the household has no meal times and no cook arrivals at all.
export function nextMeal(mealTimes: MealTime[], cook: ActiveCook | null, now: Date): NextMeal | null {
  const labels = new Set<MealLabel>([
    ...mealTimes.map((m) => m.meal_label),
    ...(cook?.arrivals ?? []).map((a) => a.meal_label),
  ]);

  let best: NextMeal | null = null;
  for (const label of labels) {
    // Per meal (#079): the cook's arrival wins if set, else the household's time.
    const arrival = cook?.arrivals.find((a) => a.meal_label === label);
    const own = mealTimes.find((m) => m.meal_label === label);
    const time = arrival?.arrival_time ?? own?.target_time;
    if (!time) continue;
    const candidate: NextMeal = {
      label,
      name: mealName(label),
      time,
      cookName: arrival ? (cook?.name ?? 'Your cook') : null,
      at: nextOccurrence(time, now),
    };
    if (
      !best ||
      candidate.at.getTime() < best.at.getTime() ||
      (candidate.at.getTime() === best.at.getTime() && mealOrder(label) < mealOrder(best.label))
    ) {
      best = candidate;
    }
  }
  return best;
}

// "in 2h 10m", "in 45m", "tomorrow, in 14h 5m"
export function countdown(at: Date, now: Date) {
  const minutes = Math.max(0, Math.ceil((at.getTime() - now.getTime()) / 60000));
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const span = h > 0 ? `${h}h ${m}m` : `${m}m`;
  const tomorrow = at.getDate() !== now.getDate();
  return tomorrow ? `tomorrow, in ${span}` : `in ${span}`;
}

// ---------------------------------------------------------------------------
// Balanced meal
// ---------------------------------------------------------------------------

export type SlotKind = 'dal' | 'sabzi' | 'carb' | 'main';

export type MealSlot = {
  kind: SlotKind;
  title: string; // "Dal", "Sabzi", "Roti or rice", "Complete meal"
  ranked: Recommendation[]; // every dish that can fill this slot, best first
};

const SLOT_COURSES: Record<SlotKind, string[]> = {
  dal: ['dal'],
  sabzi: ['sabzi'],
  // The third dish is "one roti OR one rice", so swapping it can move
  // between the two; they're ranked together by score.
  carb: ['roti', 'rice'],
  main: ['standalone_main'],
};

const SLOT_TITLES: Record<SlotKind, string> = {
  dal: 'Dal',
  sabzi: 'Sabzi',
  carb: 'Roti or rice',
  main: 'Complete meal',
};

function slot(kind: SlotKind, ranking: Recommendation[]): MealSlot {
  const courses = SLOT_COURSES[kind];
  return { kind, title: SLOT_TITLES[kind], ranked: ranking.filter((r) => courses.includes(r.dish.course_type)) };
}

// `ranking` must already be diet/restriction-filtered and sorted best first
// (rankAll() does both). Returns [] if nothing at all fits.
export function buildMeal(ranking: Recommendation[]): MealSlot[] {
  const combo = (['dal', 'sabzi', 'carb'] as const).map((k) => slot(k, ranking));
  const main = slot('main', ranking);

  const comboComplete = combo.every((s) => s.ranked.length > 0);
  const comboScore = comboComplete
    ? combo.reduce((sum, s) => sum + s.ranked[0].score, 0) / combo.length
    : -1;
  const mainScore = main.ranked[0]?.score ?? -1;

  if (comboScore < 0 && mainScore < 0) return [];
  // Demo rule: whichever fits this person better on average wins.
  return mainScore > comboScore ? [main] : combo;
}

// ---------------------------------------------------------------------------
// Swaps (#096): kept in memory only, never saved.
// ---------------------------------------------------------------------------

export const SWAP_REASONS = [
  'Had it recently',
  'Not in the mood',
  'Missing ingredient',
  'Cook can’t make it',
] as const;
export type SwapReason = (typeof SWAP_REASONS)[number];

// After this many swaps of one dish, show the rest as a short list (#096).
export const SWAPS_BEFORE_LIST = 3;
export const SHORT_LIST_SIZE = 5;
