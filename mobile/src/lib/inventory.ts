import { supabase } from '@/lib/supabase';

// Phase 6 (Inventory). Storage spots are a simple tap setup, no photo (#041).
// Any member can set them up and edit them (Saksham, 2026-11-26).

export type SpotType =
  | 'fridge'
  | 'fridge_door'
  | 'freezer'
  | 'crisper'
  | 'cabinet'
  | 'drawer'
  | 'other';

export type SpotSize = 'small' | 'medium' | 'large';

// Same codes as the database check on storage_zone.zone_type.
export const SPOT_TYPES: { value: SpotType; label: string; hint: string }[] = [
  { value: 'fridge', label: 'Fridge', hint: 'Main shelves: curd, leftovers, paneer' },
  { value: 'fridge_door', label: 'Fridge door', hint: 'Milk, eggs, sauces' },
  { value: 'freezer', label: 'Freezer', hint: 'Frozen peas, meat, ice' },
  { value: 'crisper', label: 'Vegetable tray (fridge)', hint: 'Sabzi, fruit, dhaniya' },
  { value: 'cabinet', label: 'Kitchen shelf', hint: 'Dal, rice, atta, masalas' },
  { value: 'drawer', label: 'Drawer', hint: 'Spices, dry fruits, tea packets' },
  { value: 'other', label: 'Somewhere else', hint: 'e.g. onion-potato basket' },
];

export const SPOT_SIZES: { value: SpotSize; label: string }[] = [
  { value: 'small', label: 'Small' },
  { value: 'medium', label: 'Medium' },
  { value: 'large', label: 'Large' },
];

export const NOTE_MAX_LENGTH = 40;

// Pre-ticked the first time Inventory is opened (Saksham, 2026-11-26).
// Nothing is saved until the household taps Save.
export const STARTER_SPOTS: { zone_type: SpotType; rough_size: SpotSize }[] = [
  { zone_type: 'fridge', rough_size: 'medium' },
  { zone_type: 'fridge_door', rough_size: 'small' },
  { zone_type: 'freezer', rough_size: 'small' },
  { zone_type: 'crisper', rough_size: 'small' },
  { zone_type: 'cabinet', rough_size: 'large' },
];

export type Spot = {
  id: string;
  zone_type: SpotType;
  rough_size: SpotSize;
  note: string | null;
};

// A row in the editor: `id` is missing for a spot not saved yet.
export type SpotDraft = {
  key: string;
  id?: string;
  zone_type: SpotType;
  rough_size: SpotSize;
  note: string;
};

export function spotLabel(type: SpotType): string {
  return SPOT_TYPES.find((t) => t.value === type)?.label ?? type;
}

export function sizeLabel(size: SpotSize): string {
  return SPOT_SIZES.find((s) => s.value === size)?.label ?? size;
}

const TYPE_ORDER = SPOT_TYPES.map((t) => t.value);

// Fridge things first, then the rest, in the same order as SPOT_TYPES;
// spots of the same type in the order they were added.
export function sortSpots<T extends { zone_type: SpotType }>(spots: T[]): T[] {
  return [...spots].sort(
    (a, b) => TYPE_ORDER.indexOf(a.zone_type) - TYPE_ORDER.indexOf(b.zone_type),
  );
}

// null = couldn't load (show "Try again").
export async function loadSpots(householdId: string): Promise<Spot[] | null> {
  const { data, error } = await supabase
    .from('storage_zone')
    .select('id, zone_type, rough_size, note')
    .eq('household_id', householdId)
    .order('created_at')
    .order('id');
  if (error) return null;
  return sortSpots(data as Spot[]);
}

// Saves the editor's rows against what was loaded: new rows are added,
// changed rows updated, missing rows deleted. Order matters: new spots go in
// FIRST, so items in a deleted spot can move into a new matching one (the
// database moves them; see the inventory migration).
export async function saveSpots(
  householdId: string,
  before: Spot[],
  drafts: SpotDraft[],
): Promise<string | null> {
  const clean = (note: string) => note.trim().replace(/\s+/g, ' ') || null;

  const added = drafts.filter((d) => !d.id);
  if (added.length > 0) {
    const { error } = await supabase.from('storage_zone').insert(
      added.map((d) => ({
        household_id: householdId,
        zone_type: d.zone_type,
        rough_size: d.rough_size,
        note: clean(d.note),
      })),
    );
    if (error) return error.message;
  }

  for (const d of drafts) {
    if (!d.id) continue;
    const old = before.find((s) => s.id === d.id);
    if (old && old.rough_size === d.rough_size && old.note === clean(d.note)) continue;
    const { error } = await supabase
      .from('storage_zone')
      .update({ rough_size: d.rough_size, note: clean(d.note) })
      .eq('id', d.id);
    if (error) return error.message;
  }

  const keptIds = new Set(drafts.map((d) => d.id).filter(Boolean));
  const removed = before.filter((s) => !keptIds.has(s.id)).map((s) => s.id);
  if (removed.length > 0) {
    const { error } = await supabase.from('storage_zone').delete().in('id', removed);
    if (error) return error.message;
  }

  return null;
}

// ---------------------------------------------------------------------------
// Inventory items (step C). Every item is one catalog ingredient — snacks and
// tea staples (chai patti, biscuits, khakhra...) included, same as atta or
// dal (#025). Any member can add, change and remove items (Saksham,
// 2026-11-29). The database picks a new item's spot and starts it as
// Available (#024/#041); the app never asks.
// ---------------------------------------------------------------------------

export type ItemState = 'available' | 'low' | 'out';

export const ITEM_STATES: { value: ItemState; label: string; color: string }[] = [
  { value: 'available', label: 'Available', color: '#2E9E5B' },
  { value: 'low', label: 'Low', color: '#C77C02' },
  { value: 'out', label: 'Out', color: '#D64545' },
];

// One tap moves to the next state, Out wraps back to Available (#033).
export function nextState(state: ItemState): ItemState {
  const i = ITEM_STATES.findIndex((s) => s.value === state);
  return ITEM_STATES[(i + 1) % ITEM_STATES.length].value;
}

export function stateInfo(state: ItemState) {
  return ITEM_STATES.find((s) => s.value === state) ?? ITEM_STATES[0];
}

export type Ingredient = {
  id: string;
  name: string;
  alternate_names: string[];
};

export type Item = {
  id: string;
  ingredient_id: string;
  name: string;
  state: ItemState;
  storage_zone_id: string | null;
};

// The whole ingredient catalog (~130 rows), filtered on the phone.
export async function loadIngredients(): Promise<Ingredient[] | null> {
  const { data, error } = await supabase
    .from('ingredient')
    .select('id, name, alternate_names')
    .order('name');
  if (error || !data) return null;
  return data as Ingredient[];
}

type ItemRow = {
  id: string;
  ingredient_id: string;
  state: ItemState;
  storage_zone_id: string | null;
  ingredient: { name: string } | null;
};

const ITEM_COLUMNS = 'id, ingredient_id, state, storage_zone_id, ingredient(name)';

function toItem(row: ItemRow): Item {
  return {
    id: row.id,
    ingredient_id: row.ingredient_id,
    name: row.ingredient?.name ?? '',
    state: row.state,
    storage_zone_id: row.storage_zone_id,
  };
}

// null = couldn't load.
export async function loadItems(householdId: string): Promise<Item[] | null> {
  const { data, error } = await supabase
    .from('inventory_item')
    .select(ITEM_COLUMNS)
    .eq('household_id', householdId);
  if (error || !data) return null;
  return (data as unknown as ItemRow[])
    .map(toItem)
    .sort((a, b) => a.name.localeCompare(b.name));
}

// Adds one ingredient. If it's already in the household's list (another
// member just added it), that counts as done, not as an error.
export async function addItem(
  householdId: string,
  ingredientId: string,
): Promise<{ item: Item | null; error: string | null }> {
  const { data, error } = await supabase
    .from('inventory_item')
    .insert({ household_id: householdId, ingredient_id: ingredientId })
    .select(ITEM_COLUMNS)
    .single();
  if (error) {
    if (error.code === '23505') return { item: null, error: null };
    return { item: null, error: error.message };
  }
  return { item: toItem(data as unknown as ItemRow), error: null };
}

export async function setItemState(itemId: string, state: ItemState): Promise<string | null> {
  const { error } = await supabase.from('inventory_item').update({ state }).eq('id', itemId);
  return error ? error.message : null;
}

export async function moveItem(itemId: string, spotId: string): Promise<string | null> {
  const { error } = await supabase
    .from('inventory_item')
    .update({ storage_zone_id: spotId })
    .eq('id', itemId);
  return error ? error.message : null;
}

export async function removeItem(itemId: string): Promise<string | null> {
  const { error } = await supabase.from('inventory_item').delete().eq('id', itemId);
  return error ? error.message : null;
}

// Something typed that isn't in the catalog: noted for us (#082), never saved
// as an ingredient or an item.
export async function logUnmatchedIngredient(typedName: string): Promise<string | null> {
  const { error } = await supabase.rpc('log_unmatched_dishes', {
    typed_names: [typedName],
    source: 'inventory_search',
  });
  return error ? error.message : null;
}

export function spotTitle(spot: Spot): string {
  return spot.note ? `${spotLabel(spot.zone_type)} · ${spot.note}` : spotLabel(spot.zone_type);
}

// Items grouped under their spot, in the usual spot order; spots with no
// items are left out; "No spot yet" comes last. Items stay A→Z inside a group
// so rows don't jump around while someone taps through states.
export function groupItemsBySpot(
  items: Item[],
  spots: Spot[],
): { key: string; title: string; items: Item[] }[] {
  const known = new Set(spots.map((s) => s.id));
  const groups = spots
    .map((s) => ({
      key: s.id,
      title: spotTitle(s),
      items: items.filter((i) => i.storage_zone_id === s.id),
    }))
    .filter((g) => g.items.length > 0);
  const unplaced = items.filter((i) => !i.storage_zone_id || !known.has(i.storage_zone_id));
  if (unplaced.length > 0) groups.push({ key: 'none', title: 'No spot yet', items: unplaced });
  return groups;
}
