// ===========================================================================
// DEMO PROTOTYPE of Phase 9 (smart cart), built 2026-12-02 on branch demo-ml
// for the AIML demo. NOT the final cart. No new tables, no prices, nothing
// saved except the normal inventory writes ("Already got this").
//
// Three tiers (#004):
//   REQUIRED  needed for the approved meal and not Available in the kitchen
//             (not tracked at all, marked Out, or marked Low).
//   RESTOCK   running low/out in the kitchen but not needed for today's meal.
//   OPTIONAL  one or two items away from another dish you'd probably like.
//
// "Already got this" (#033) marks the item Available in Inventory (adding it
// first if it was never tracked), so it stops being suggested.
// Quantities are the catalog's, written for a household of 4 (no serving
// scaling yet, flagged for Phase 9).
// ===========================================================================

import { Linking, Share } from 'react-native';

import type { Ingredient, Item } from '@/lib/inventory';
import type { Recommendation } from '@/lib/recommend';
import { supabase } from '@/lib/supabase';

export type CartTier = 'required' | 'restock' | 'optional';

export const TIERS: { value: CartTier; label: string; color: string; hint: string }[] = [
  { value: 'required', label: 'Required', color: '#D64545', hint: 'Needed for today’s meal' },
  { value: 'restock', label: 'Restock', color: '#C77C02', hint: 'Running low in your kitchen' },
  { value: 'optional', label: 'Optional', color: '#208AEF', hint: 'Unlocks more dishes' },
];

export type CartLine = {
  ingredientId: string;
  name: string;
  tier: CartTier;
  reason: string;
  quantity: string | null; // "1 piece", for the approved meal only
  item: Item | null; // its Inventory row, if it has one
};

export type MealLine = {
  dishId: string;
  dishName: string;
  ingredientId: string;
  quantity: number;
  unit: string;
};

// Ingredient lines of the approved dishes (read-only).
export async function loadMealLines(dishIds: string[]): Promise<MealLine[] | null> {
  if (dishIds.length === 0) return [];
  const { data, error } = await supabase
    .from('recipe_ingredient')
    .select('recipe_id, ingredient_id, quantity, unit, recipe(name)')
    .in('recipe_id', dishIds);
  if (error || !data) return null;
  return (data as any[]).map((r) => ({
    dishId: r.recipe_id,
    dishName: r.recipe?.name ?? '',
    ingredientId: r.ingredient_id,
    quantity: Number(r.quantity),
    unit: r.unit,
  }));
}

function trimNumber(n: number) {
  return String(Math.round(n * 100) / 100);
}

// Same unit lines are added up; mixed units are joined ("1 piece + 2 tsp").
function quantityText(lines: MealLine[]): string {
  const byUnit = new Map<string, number>();
  for (const l of lines) byUnit.set(l.unit, (byUnit.get(l.unit) ?? 0) + l.quantity);
  return [...byUnit].map(([unit, q]) => `${trimNumber(q)} ${unit}`).join(' + ');
}

const joinNames = (names: string[]) => [...new Set(names)].join(', ');

const MAX_OPTIONAL = 4;
const OPTIONAL_LOOKAHEAD = 25; // best-ranked dishes checked for "almost cookable"
const OPTIONAL_MAX_MISSING = 2;

export function buildCart(input: {
  mealLines: MealLine[];
  items: Item[];
  ingredients: Ingredient[];
  ranking: Recommendation[]; // rankAll(): every allowed dish, best first
  ingredientsByDish: Map<string, string[]>;
  approvedDishIds: string[];
}): CartLine[] {
  const { mealLines, items, ingredients, ranking, ingredientsByDish, approvedDishIds } = input;
  const nameOf = new Map(ingredients.map((g) => [g.id, g.name]));
  const itemOf = new Map(items.map((i) => [i.ingredient_id, i]));
  const lines: CartLine[] = [];
  const inCart = new Set<string>();

  // REQUIRED: what the approved meal needs and the kitchen can't cover.
  const byIngredient = new Map<string, MealLine[]>();
  for (const l of mealLines) byIngredient.set(l.ingredientId, [...(byIngredient.get(l.ingredientId) ?? []), l]);
  for (const [ingredientId, ml] of byIngredient) {
    const item = itemOf.get(ingredientId) ?? null;
    if (item?.state === 'available') continue;
    const forDishes = joinNames(ml.map((l) => l.dishName));
    const why = !item ? 'not in your kitchen' : item.state === 'low' ? 'marked Low' : 'marked Out';
    lines.push({
      ingredientId,
      name: nameOf.get(ingredientId) ?? 'Unknown',
      tier: 'required',
      reason: `${why}, needed for ${forDishes}`,
      quantity: quantityText(ml),
      item,
    });
    inCart.add(ingredientId);
  }

  // RESTOCK: tracked items that are Low or Out and not already above.
  for (const item of items) {
    if (item.state === 'available' || inCart.has(item.ingredient_id)) continue;
    lines.push({
      ingredientId: item.ingredient_id,
      name: item.name,
      tier: 'restock',
      reason: item.state === 'low' ? 'marked Low' : 'marked Out',
      quantity: null,
      item,
    });
    inCart.add(item.ingredient_id);
  }

  // OPTIONAL: other dishes you'd like that are only 1-2 ingredients away.
  const approved = new Set(approvedDishIds);
  let optional = 0;
  for (const r of ranking.slice(0, OPTIONAL_LOOKAHEAD)) {
    if (optional >= MAX_OPTIONAL) break;
    if (approved.has(r.dish.id)) continue;
    const missing = [...new Set(ingredientsByDish.get(r.dish.id) ?? [])].filter(
      (id) => itemOf.get(id)?.state !== 'available',
    );
    const fresh = missing.filter((id) => !inCart.has(id));
    // Only dishes that this cart would finish (everything missing is
    // either already in the cart or one of at most 2 extras).
    if (missing.length === 0 || fresh.length === 0 || fresh.length > OPTIONAL_MAX_MISSING) continue;
    for (const id of fresh) {
      if (optional >= MAX_OPTIONAL) break;
      lines.push({
        ingredientId: id,
        name: nameOf.get(id) ?? 'Unknown',
        tier: 'optional',
        reason: `so you can cook ${r.dish.name} (${Math.round(r.score * 100)}% match)`,
        quantity: null,
        item: itemOf.get(id) ?? null,
      });
      inCart.add(id);
      optional += 1;
    }
  }

  const order = TIERS.map((t) => t.value);
  return lines.sort(
    (a, b) => order.indexOf(a.tier) - order.indexOf(b.tier) || a.name.localeCompare(b.name),
  );
}

// Plain text for WhatsApp / any share sheet. No prices (demo).
export function cartText(lines: CartLine[], heading: string): string {
  const out = [`🛒 ${heading}`];
  for (const t of TIERS) {
    const mine = lines.filter((l) => l.tier === t.value);
    if (mine.length === 0) continue;
    out.push('', `${t.label.toUpperCase()}`);
    for (const l of mine) out.push(`• ${l.name}${l.quantity ? ` (${l.quantity})` : ''}`);
  }
  out.push('', 'Sent from MyKitchen');
  return out.join('\n');
}

// Opens WhatsApp with the text ready to send; if WhatsApp isn't installed,
// falls back to the normal share sheet.
export async function shareCart(text: string): Promise<void> {
  const url = `whatsapp://send?text=${encodeURIComponent(text)}`;
  // canOpenURL needs the scheme declared in the app's Info.plist (not possible
  // in Expo Go), so just try to open it and fall back if that fails.
  try {
    await Linking.openURL(url);
    return;
  } catch {}
  await Share.share({ message: text });
}
