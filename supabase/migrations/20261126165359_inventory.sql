-- Phase 6 (Inventory) foundation. Section 4d of CLAUDE.md; decisions #024,
-- #025, #033, #041, #041b, plus Saksham's calls of 2026-11-26:
--   * ANY member (not admin-only) sets up / edits storage spots.
--   * Keep both 'fridge' and 'fridge_door' spot types. An ingredient with a
--     fridge_door hint falls back to the household's 'fridge' spot if the
--     household has no fridge door spot.
--   * "How full" counts Available AND Low items (Low is still physically
--     there); only Out doesn't count.
--   * Unknown ingredient names typed into the Inventory search go into the
--     same unmatched_dish_log table, source 'inventory_search'.
--   * Delete the September RLS-test spot ("Household b", note "Pantry B").
--
-- storage_zone and inventory_item already exist (original schema) with one
-- "own household" RLS policy each; those policies are kept unchanged.

-- ---------------------------------------------------------------------------
-- 1. Remove the old RLS-test spot (no type, no size, so it would block the
--    NOT NULL rules below). Deleted by its exact id, nothing else.
-- ---------------------------------------------------------------------------
delete from storage_zone where id = 'e9121ef5-af82-40c2-b1f3-e78671aba9d9';

-- ---------------------------------------------------------------------------
-- 2. Storage spots: add 'fridge', require type + size, tidy the note.
-- ---------------------------------------------------------------------------
alter table storage_zone drop constraint storage_zone_zone_type_check;
alter table storage_zone add constraint storage_zone_zone_type_check
  check (zone_type in ('fridge','fridge_door','freezer','crisper','cabinet','drawer','other'));
alter table storage_zone alter column zone_type set not null;
alter table storage_zone alter column rough_size set not null;
alter table storage_zone add constraint storage_zone_note_length
  check (note is null or char_length(note) between 1 and 40);

-- Ingredient hints may also say 'fridge' from now on (none do yet; the
-- existing fridge_door hints stay as they are).
alter table ingredient drop constraint ingredient_typical_storage_zone_type_check;
alter table ingredient add constraint ingredient_typical_storage_zone_type_check
  check (typical_storage_zone_type in ('fridge','fridge_door','freezer','crisper','cabinet','drawer','other'));

-- New items start as Available (#024), not Out.
alter table inventory_item alter column state set default 'available';

-- ---------------------------------------------------------------------------
-- 3. Which spot does an item go to by default? (#024/#041: a backend call,
--    never asked.) The household's oldest spot of the ingredient's usual
--    type; a fridge_door hint falls back to the oldest 'fridge' spot.
--    No match = null ("No spot yet"). Runs as the caller, so RLS limits it to
--    the caller's own household. skip_zone lets a spot that is being deleted
--    be ignored.
-- ---------------------------------------------------------------------------
create function pick_storage_zone(p_household uuid, p_hint text, skip_zone uuid default null)
returns uuid
language sql stable
set search_path = public
as $$
  select z.id
  from storage_zone z
  where z.household_id = p_household
    and (skip_zone is null or z.id <> skip_zone)
    and (z.zone_type = p_hint
         or (p_hint = 'fridge_door' and z.zone_type = 'fridge'))
  -- an exact match always beats the fridge fallback
  order by (z.zone_type = p_hint) desc, z.created_at, z.id
  limit 1;
$$;

-- Items with no spot yet get one, if a matching spot now exists. Only items
-- with NO spot are touched: an item someone placed by hand never moves.
create function place_unplaced_items(p_household uuid)
returns void
language sql
set search_path = public
as $$
  update inventory_item i
  set storage_zone_id = pick_storage_zone(i.household_id, g.typical_storage_zone_type)
  from ingredient g
  where g.id = i.ingredient_id
    and i.household_id = p_household
    and i.storage_zone_id is null
    and pick_storage_zone(i.household_id, g.typical_storage_zone_type) is not null;
$$;

-- ---------------------------------------------------------------------------
-- 4. Inventory item rules (trigger, so every client gets them):
--    * the chosen spot must belong to the item's own household (the foreign
--      key alone doesn't check this, and RLS only checks the item's
--      household_id);
--    * a new item with no spot gets its default spot;
--    * last_updated is refreshed on every change.
-- ---------------------------------------------------------------------------
create function inventory_item_before_write()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  hint text;
begin
  if new.storage_zone_id is not null and not exists (
       select 1 from storage_zone z
       where z.id = new.storage_zone_id and z.household_id = new.household_id) then
    raise exception 'That storage spot isn''t part of your household.';
  end if;

  if tg_op = 'INSERT' and new.storage_zone_id is null then
    select typical_storage_zone_type into hint from ingredient where id = new.ingredient_id;
    new.storage_zone_id := pick_storage_zone(new.household_id, hint);
  end if;

  new.last_updated := now();
  return new;
end;
$$;

create trigger inventory_item_before_write
  before insert or update on inventory_item
  for each row execute function inventory_item_before_write();

-- ---------------------------------------------------------------------------
-- 5. Storage spot rules:
--    * note: trimmed, inner spaces collapsed, blank = no note;
--    * a new spot picks up any matching items that had no spot;
--    * deleting a spot moves its items to another matching spot if there is
--      one (else they become "No spot yet" via ON DELETE SET NULL).
-- ---------------------------------------------------------------------------
create function storage_zone_before_write()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.note := nullif(regexp_replace(btrim(coalesce(new.note, '')), '\s+', ' ', 'g'), '');
  return new;
end;
$$;

create trigger storage_zone_before_write
  before insert or update on storage_zone
  for each row execute function storage_zone_before_write();

create function storage_zone_after_insert()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  perform place_unplaced_items(new.household_id);
  return null;
end;
$$;

create trigger storage_zone_after_insert
  after insert on storage_zone
  for each row execute function storage_zone_after_insert();

create function storage_zone_before_delete()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  -- Skip when the whole household is being deleted (cascade): nothing to
  -- re-home, and touching its items mid-cascade would fail.
  if exists (select 1 from household where id = old.household_id) then
    update inventory_item i
    set storage_zone_id = pick_storage_zone(i.household_id, g.typical_storage_zone_type, old.id)
    from ingredient g
    where g.id = i.ingredient_id
      and i.storage_zone_id = old.id;
  end if;
  return old;
end;
$$;

create trigger storage_zone_before_delete
  before delete on storage_zone
  for each row execute function storage_zone_before_delete();

-- ---------------------------------------------------------------------------
-- 6. "How full" per spot (#041b). Computed, never reported. The numbers
--    below are Claude Code's starting defaults (section 4d) and live ONLY
--    here, so tuning them later is a one-function change:
--      small 8 / medium 15 / large 25 item slots;
--      < 50% full = lots of room, 50-85% = some room, > 85% = nearly full.
--    Available and Low items count; Out doesn't (Saksham, 2026-11-26).
--    Runs as the caller: RLS limits it to their own household; a cook (no
--    household) gets no rows.
-- ---------------------------------------------------------------------------
create function storage_zone_fullness()
returns table (storage_zone_id uuid, item_count int, capacity int, fullness text)
language sql stable
set search_path = public
as $$
  select z.id,
         count(i.id)::int,
         c.capacity,
         case
           when count(i.id) < 0.50 * c.capacity then 'lots_of_room'
           when count(i.id) <= 0.85 * c.capacity then 'some_room'
           else 'nearly_full'
         end
  from storage_zone z
  cross join lateral (
    select case z.rough_size when 'small' then 8 when 'medium' then 15 else 25 end as capacity
  ) c
  left join inventory_item i
    on i.storage_zone_id = z.id and i.state in ('available', 'low')
  where z.household_id = my_household_id()
  group by z.id, c.capacity;
$$;

-- ---------------------------------------------------------------------------
-- 7. Permissions.
--    * Any member keeps full insert/select/delete on their own household's
--      rows (existing RLS policies), but may only UPDATE the columns the app
--      edits — not household_id / ingredient_id / ids / timestamps.
--    * anon gets nothing; nobody gets TRUNCATE (it would skip RLS).
--    * Helper functions: callable by logged-in users (they run as the
--      caller under RLS, and the triggers need them).
-- ---------------------------------------------------------------------------
revoke all on storage_zone, inventory_item from anon;
revoke truncate, references, trigger on storage_zone, inventory_item from authenticated;

revoke update on storage_zone from authenticated;
grant update (zone_type, rough_size, note) on storage_zone to authenticated;

revoke update on inventory_item from authenticated;
grant update (state, storage_zone_id) on inventory_item to authenticated;

revoke execute on function pick_storage_zone(uuid, text, uuid) from public, anon;
revoke execute on function place_unplaced_items(uuid) from public, anon;
revoke execute on function storage_zone_fullness() from public, anon;
grant execute on function pick_storage_zone(uuid, text, uuid) to authenticated;
grant execute on function place_unplaced_items(uuid) to authenticated;
grant execute on function storage_zone_fullness() to authenticated;

-- ---------------------------------------------------------------------------
-- 8. Unknown typed ingredient names from the Inventory search (#082,
--    extended by Saksham 2026-11-26): same log table, new source value.
-- ---------------------------------------------------------------------------
alter table unmatched_dish_log drop constraint unmatched_dish_log_source_check;
alter table unmatched_dish_log add constraint unmatched_dish_log_source_check
  check (source in ('onboarding_dish_picker', 'inventory_search'));

create or replace function log_unmatched_dishes(typed_names text[], source text default 'onboarding_dish_picker')
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  me person%rowtype;
  clean text[];
begin
  if auth.uid() is null then
    raise exception 'You need to be logged in.';
  end if;
  select * into me from person where user_id = auth.uid();
  if me.id is null then
    raise exception 'You don''t belong to a household yet.';
  end if;
  if source is null or source not in ('onboarding_dish_picker', 'inventory_search') then
    raise exception 'Unknown place the name was typed.';
  end if;
  -- Trim, collapse spaces, drop blanks and repeats (ignoring case).
  select coalesce(array_agg(n), '{}') into clean from (
    select distinct on (lower(n)) n
    from (select regexp_replace(btrim(t), '\s+', ' ', 'g') as n
          from unnest(coalesce(typed_names, '{}')) t) x
    where n <> ''
  ) y;
  if cardinality(clean) > 10 then
    raise exception 'At most 10 names at a time.';
  end if;
  if exists (select 1 from unnest(clean) n where char_length(n) > 80) then
    raise exception 'Names can be at most 80 characters.';
  end if;
  insert into unmatched_dish_log (household_id, person_id, typed_name, source)
  select me.household_id, me.id, n, log_unmatched_dishes.source from unnest(clean) n;
end;
$$;

-- ---------------------------------------------------------------------------
-- 9. Snack / tea-time staples (#025). Ingredient rows, not recipes. Each has
--    its 4 diet facts (#090). Packaged snacks follow the same conservative
--    rule as farsan: may contain egg / onion-garlic / non-Jain items. No
--    recipe uses any of these, so no dish's computed diet tags change.
--    "Farsan" is renamed so a search for "namkeen" finds it (no duplicate).
-- ---------------------------------------------------------------------------
update ingredient set name = 'Namkeen / farsan' where name = 'Farsan';

insert into ingredient
  (name, category, household_unit, household_unit_to_grams, typical_storage_zone_type,
   diet_class, meat_kind, jain_excluded, onion_garlic)
values
  ('Tea leaves (chai patti)', 'staple', 'tsp',    2.5, 'cabinet', 'vegan',      null, false, false),
  ('Instant coffee',          'staple', 'tsp',    2,   'cabinet', 'vegan',      null, false, false),
  ('Biscuits',                'staple', 'packet', 100, 'cabinet', 'eggetarian', null, true,  false),
  ('Khakhra',                 'staple', 'packet', 200, 'cabinet', 'vegetarian', null, true,  true),
  ('Rusk',                    'staple', 'packet', 200, 'cabinet', 'eggetarian', null, true,  false);
