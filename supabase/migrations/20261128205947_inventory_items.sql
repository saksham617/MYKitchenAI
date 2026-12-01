-- Phase 6 step C (inventory items). Database part. Saksham's calls of
-- 2026-11-29 (relayed to Cowork as FYI):
--   * Ingredients get everyday Hindi/Hinglish names so the Inventory search
--     works for "haldi", "jeera", "dahi"... (recipes already have this).
--   * Fallback spot: if the household has no spot of the ingredient's usual
--     type, onion-basket items ('other' hint: onion, potato, garlic, bread...)
--     go to the Kitchen shelf ('cabinet') and freezer items go to the Fridge.
--     Otherwise "No spot yet". Always movable by hand.
-- Also: Salt was missing from the catalog (an everyday staple), added here
-- with its 4 diet facts (#090). No recipe uses it, so no dish changes.
--
-- Nothing else changes: inventory_item's RLS, grants and triggers from
-- 20261126165359_inventory.sql already cover add / cycle state / move /
-- remove for any member, and log_unmatched_dishes already accepts
-- 'inventory_search' (#082).

-- ---------------------------------------------------------------------------
-- 1. Salt (vegan, Jain-friendly, no onion/garlic).
-- ---------------------------------------------------------------------------
insert into ingredient
  (name, category, household_unit, household_unit_to_grams, typical_storage_zone_type,
   diet_class, meat_kind, jain_excluded, onion_garlic)
values
  ('Salt', 'staple', 'tsp', 6, 'cabinet', 'vegan', null, false, false);

-- ---------------------------------------------------------------------------
-- 2. Other names for ingredients (search only; never shown as the name).
--    Same shape as recipe.alternate_names. The catalog is read-only for the
--    app, so only migrations fill this.
-- ---------------------------------------------------------------------------
alter table ingredient add column alternate_names text[] not null default '{}';

create temporary table ingredient_names (name text primary key, alt text[]) on commit drop;
insert into ingredient_names values
  -- vegetable tray
  ('Bitter gourd',               '{karela}'),
  ('Bottle gourd (lauki)',       '{ghiya,dudhi}'),
  ('Brinjal (large)',            '{baingan,bharta baingan,eggplant}'),
  ('Small brinjal',              '{baingan,chhota baingan,eggplant}'),
  ('Cabbage',                    '{patta gobhi,band gobhi}'),
  ('Capsicum',                   '{shimla mirch,bell pepper}'),
  ('Carrot',                     '{gajar}'),
  ('Cauliflower',                '{gobhi,phool gobhi}'),
  ('Coriander leaves',           '{dhaniya,hara dhaniya,cilantro}'),
  ('Cucumber',                   '{kheera,kakdi}'),
  ('Curry leaves',               '{kadi patta,kari patta}'),
  ('Drumstick',                  '{sahjan,moringa,shevga}'),
  ('French beans',               '{beans,phali}'),
  ('Ginger',                     '{adrak}'),
  ('Gongura leaves',             '{ambadi,sorrel leaves}'),
  ('Green chilli',               '{hari mirch}'),
  ('Lemon',                      '{nimbu,lime}'),
  ('Methi leaves',               '{fenugreek leaves}'),
  ('Mint leaves',                '{pudina}'),
  ('Mustard greens (sarson)',    '{sarson ka saag}'),
  ('Okra',                       '{bhindi,lady finger}'),
  ('Spinach',                    '{palak}'),
  ('Spring onion',               '{hara pyaz,hara pyaaz}'),
  ('Surti papdi',                '{papdi}'),
  ('Tindora',                    '{tendli,kundru,ivy gourd}'),
  ('Tomato',                     '{tamatar}'),
  -- freezer
  ('Chicken',                    '{murgi,murga}'),
  ('Fish (rohu)',                '{machli,machhi}'),
  ('Grated coconut',             '{nariyal,kopra}'),
  ('Green peas',                 '{matar,hara matar}'),
  ('Mutton',                     '{gosht,goat meat}'),
  ('Prawns',                     '{jhinga,shrimp}'),
  -- fridge door
  ('Butter',                     '{makhan,makkhan}'),
  ('Curd',                       '{dahi,yogurt}'),
  ('Eggs',                       '{anda,ande,egg}'),
  ('Fresh cream',                '{malai,cream}'),
  ('Milk',                       '{doodh,dudh}'),
  ('Paneer',                     '{cottage cheese}'),
  -- onion basket
  ('Bread',                      '{double roti}'),
  ('Garlic',                     '{lahsun,lehsun}'),
  ('Onion',                      '{pyaz,pyaaz,kanda}'),
  ('Potato',                     '{aloo,batata}'),
  ('Purple yam (kand)',          '{ratalu}'),
  ('Raw banana',                 '{kachcha kela}'),
  ('Sweet potato',               '{shakarkandi}'),
  -- kitchen shelf
  ('Ajwain',                     '{carom seeds}'),
  ('Amchur powder',              '{amchoor,dry mango powder}'),
  ('Atta',                       '{wheat flour,gehun ka atta}'),
  ('Bajra flour',                '{bajra atta,pearl millet flour}'),
  ('Basmati rice',               '{basmati chawal}'),
  ('Bay leaf',                   '{tej patta}'),
  ('Besan',                      '{gram flour,chickpea flour}'),
  ('Biscuits',                   '{biscuit}'),
  ('Black pepper',               '{kali mirch}'),
  ('Broken wheat (dalia)',       '{daliya}'),
  ('Cashews',                    '{kaju}'),
  ('Coconut oil',                '{nariyal tel}'),
  ('Cooking oil',                '{tel,oil,refined oil}'),
  ('Coriander powder',           '{dhaniya powder}'),
  ('Cornflour',                  '{corn starch}'),
  ('Cumin seeds',                '{jeera,zeera}'),
  ('Dried red chilli',           '{sukhi lal mirch,sabut lal mirch}'),
  ('Ghee',                       '{desi ghee}'),
  ('Hakka noodles',              '{noodles}'),
  ('Hing',                       '{asafoetida}'),
  ('Instant coffee',             '{coffee}'),
  ('Jaggery',                    '{gud,gur}'),
  ('Jowar flour',                '{jowar atta}'),
  ('Kabuli chana',               '{chole,chickpeas,safed chana}'),
  ('Kasuri methi',               '{dried fenugreek leaves}'),
  ('Khakhra',                    '{khakra}'),
  ('Maida',                      '{all purpose flour,refined flour}'),
  ('Makki ka atta',              '{maize flour,cornmeal}'),
  ('Masoor dal',                 '{red lentils}'),
  ('Methi seeds',                '{methi dana,fenugreek seeds}'),
  ('Mixed herbs (oregano)',      '{oregano}'),
  ('Mustard oil',                '{sarson ka tel}'),
  ('Mustard seeds',              '{rai,sarson}'),
  ('Namkeen / farsan',           '{bhujia,mixture}'),
  ('Peanuts',                    '{moongphali,shengdana}'),
  ('Poha',                       '{chivda,flattened rice,aval}'),
  ('Poppy seeds',                '{khus khus,posto}'),
  ('Rajma',                      '{kidney beans}'),
  ('Rava (sooji)',               '{semolina,suji}'),
  ('Red chilli powder',          '{lal mirch,mirchi powder}'),
  ('Rice',                       '{chawal}'),
  ('Rusk',                       '{toast}'),
  ('Sabudana',                   '{sago}'),
  ('Salt',                       '{namak}'),
  ('Saunf',                      '{fennel seeds}'),
  ('Sesame seeds',               '{til}'),
  ('Sugar',                      '{chini,cheeni,shakkar}'),
  ('Tamarind',                   '{imli}'),
  ('Tea leaves (chai patti)',    '{chai,tea}'),
  ('Tomato ketchup',             '{ketchup}'),
  ('Toor dal',                   '{arhar dal,tuvar dal}'),
  ('Turmeric powder',            '{haldi}'),
  ('Vinegar',                    '{sirka}'),
  ('Whole garam masala',         '{khada masala}'),
  ('Whole urad dal',             '{sabut urad,kali dal}');

-- Refuse to finish if any name above doesn't match a real ingredient (a typo
-- would otherwise be silently skipped).
do $$
declare
  missing text;
begin
  select string_agg(n.name, ', ') into missing
  from ingredient_names n
  where not exists (select 1 from ingredient g where g.name = n.name);
  if missing is not null then
    raise exception 'Unknown ingredient name(s): %', missing;
  end if;
end;
$$;

update ingredient g
set alternate_names = n.alt
from ingredient_names n
where g.name = n.name;

-- ---------------------------------------------------------------------------
-- 3. Default spot, with Saksham's fallbacks. Same signature, so the triggers
--    and place_unplaced_items() keep working unchanged. An exact type match
--    always wins over a fallback.
--      fridge_door -> fridge   (from the 2026-11-26 migration)
--      freezer     -> fridge   (new)
--      other       -> cabinet  (new: onion/potato basket -> Kitchen shelf)
--    Anything else with no matching spot: null ("No spot yet").
-- ---------------------------------------------------------------------------
create or replace function pick_storage_zone(p_household uuid, p_hint text, skip_zone uuid default null)
returns uuid
language sql stable
set search_path = public
as $$
  select z.id
  from storage_zone z
  where z.household_id = p_household
    and (skip_zone is null or z.id <> skip_zone)
    and (z.zone_type = p_hint
         or (p_hint in ('fridge_door', 'freezer') and z.zone_type = 'fridge')
         or (p_hint = 'other' and z.zone_type = 'cabinet'))
  order by (z.zone_type = p_hint) desc, z.created_at, z.id
  limit 1;
$$;
