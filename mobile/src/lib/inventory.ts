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
