-- Phase 5 step 5.4: recipe tags, the unmatched-dish log, liked-dish saving,
-- and the ~30-dish starter catalog for the onboarding dish picker.
-- Decisions: #028 (household units), #060 (real starter catalog), #067
-- (restriction flags), #069 (spice), #070 (course), #071 (starter dishes),
-- #080 (diet_tier + jain_friendly), #082 (unmatched-dish log).
-- recipe, ingredient and recipe_ingredient were empty before this migration.

-- ---------------------------------------------------------------------------
-- 1. Recipe tags
-- ---------------------------------------------------------------------------

-- #080 replaces the single 5-value diet tag; nothing ever used either column.
alter table recipe drop column dietary_restriction_tags;
alter table recipe drop column diet_type;

alter table recipe
  add column diet_tier text not null
    constraint recipe_diet_tier_valid
    check (diet_tier in ('vegan','vegetarian','eggetarian','non_vegetarian')),
  -- FULL Jain rule (#080): no onion, garlic, root vegetables (incl. potato,
  -- ginger), eggs or honey. Computed from the ingredients below for the seed.
  add column jain_friendly boolean not null default false,
  -- Household restriction filters (#067). "Halal only" reuses contains_pork
  -- (#081); "Jain-style" uses contains_onion_garlic.
  add column contains_beef boolean not null default false,
  add column contains_pork boolean not null default false,
  add column contains_egg boolean not null default false,
  add column contains_onion_garlic boolean not null default false;

-- Every recipe gets exactly ONE of the 8 named styles (never "mixed", #065),
-- one spice level (#069) and one course (#070).
alter table recipe
  alter column cuisine set not null,
  add constraint recipe_cuisine_valid check (cuisine in
    ('north_indian','south_indian','punjabi','gujarati','bengali',
     'maharashtrian','rajasthani','hyderabadi_deccan')),
  alter column spice_level set not null,
  add constraint recipe_spice_level_valid check (spice_level in ('mild','medium','spicy')),
  alter column course_type set not null,
  add constraint recipe_course_type_valid check (course_type in
    ('dal','sabzi','rice','roti','non_veg_curry','side')),
  -- Same codes as household Health Mode focus.
  add constraint recipe_health_tags_valid check (health_tags <@
    array['more_protein','less_oil','more_fibre','lower_sodium','lighter_overall']),
  add constraint recipe_name_length check (char_length(name) between 1 and 80);

create unique index recipe_name_unique on recipe (lower(name));
create unique index ingredient_name_unique on ingredient (lower(name));

alter table recipe_ingredient
  add constraint recipe_ingredient_quantity_positive check (quantity > 0);

-- ---------------------------------------------------------------------------
-- 2. Unmatched dish log (#082): names people typed that aren't in the
-- catalog yet. Internal only: RLS on with NO policies, so the app can't read
-- it; rows only arrive through log_unmatched_dishes().
-- ---------------------------------------------------------------------------
create table unmatched_dish_log (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references household(id) on delete cascade,
  person_id uuid references person(id) on delete set null,
  typed_name text not null check (char_length(typed_name) between 1 and 80),
  source text not null check (source in ('onboarding_dish_picker')),
  created_at timestamptz not null default now()
);
alter table unmatched_dish_log enable row level security;
revoke all on unmatched_dish_log from anon, authenticated;

create or replace function log_unmatched_dishes(
  typed_names text[],
  source text default 'onboarding_dish_picker'
)
returns void language plpgsql security definer set search_path = public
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
  if source is null or source not in ('onboarding_dish_picker') then
    raise exception 'Unknown place the dish was typed.';
  end if;
  -- Trim, collapse spaces, drop blanks and repeats (ignoring case).
  select coalesce(array_agg(n), '{}') into clean from (
    select distinct on (lower(n)) n
    from (select regexp_replace(btrim(t), '\s+', ' ', 'g') as n
          from unnest(coalesce(typed_names, '{}')) t) x
    where n <> ''
  ) y;
  if cardinality(clean) > 10 then
    raise exception 'At most 10 dish names at a time.';
  end if;
  if exists (select 1 from unnest(clean) n where char_length(n) > 80) then
    raise exception 'Dish names can be at most 80 characters.';
  end if;
  insert into unmatched_dish_log (household_id, person_id, typed_name, source)
  select me.household_id, me.id, n, log_unmatched_dishes.source from unnest(clean) n;
end;
$$;
revoke execute on function log_unmatched_dishes(text[], text) from public, anon;
grant execute on function log_unmatched_dishes(text[], text) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Save "dishes I like" in one go (replaces the caller's whole list).
-- person_liked_recipe already has an own-rows RLS policy; this just makes the
-- replace all-or-nothing.
-- ---------------------------------------------------------------------------
create or replace function set_my_liked_recipes(recipe_ids uuid[])
returns void language plpgsql security definer set search_path = public
as $$
declare
  me uuid := my_person_id();
  ids uuid[] := coalesce(recipe_ids, '{}');
begin
  if me is null then
    raise exception 'You don''t belong to a household yet.';
  end if;
  if cardinality(ids) > 100 then
    raise exception 'At most 100 dishes.';
  end if;
  if exists (select 1 from unnest(ids) i where not exists (select 1 from recipe r where r.id = i)) then
    raise exception 'One of those dishes doesn''t exist.';
  end if;
  delete from person_liked_recipe where person_id = me and recipe_id <> all (ids);
  insert into person_liked_recipe (person_id, recipe_id)
  select distinct me, i from unnest(ids) i
  on conflict do nothing;
end;
$$;
revoke execute on function set_my_liked_recipes(uuid[]) from public, anon;
grant execute on function set_my_liked_recipes(uuid[]) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Starter ingredients (#028): each has ONE everyday household unit and its
-- weight in grams underneath. category / typical_storage_zone_type use the
-- original schema's codes (perishable/staple; fridge_door/freezer/crisper/
-- cabinet/drawer/other).
-- ---------------------------------------------------------------------------
insert into ingredient (name, category, household_unit, household_unit_to_grams, typical_storage_zone_type) values
  -- Dals, grains, flours
  ('Toor dal',          'staple', 'katori', 180, 'cabinet'),
  ('Chana dal',         'staple', 'katori', 180, 'cabinet'),
  ('Whole urad dal',    'staple', 'katori', 180, 'cabinet'),
  ('Rajma',             'staple', 'katori', 180, 'cabinet'),
  ('Kabuli chana',      'staple', 'katori', 170, 'cabinet'),
  ('Rice',              'staple', 'katori', 180, 'cabinet'),
  ('Basmati rice',      'staple', 'katori', 180, 'cabinet'),
  ('Atta',              'staple', 'katori', 130, 'cabinet'),
  ('Besan',             'staple', 'katori', 110, 'cabinet'),
  ('Bajra flour',       'staple', 'katori', 130, 'cabinet'),
  ('Jowar flour',       'staple', 'katori', 130, 'cabinet'),
  -- Oils and fats
  ('Cooking oil',       'staple', 'tbsp', 14, 'cabinet'),
  ('Mustard oil',       'staple', 'tbsp', 14, 'cabinet'),
  ('Coconut oil',       'staple', 'tbsp', 14, 'cabinet'),
  ('Ghee',              'staple', 'tbsp', 13, 'cabinet'),
  -- Spices and pantry
  ('Cumin seeds',       'staple', 'tsp', 3, 'cabinet'),
  ('Mustard seeds',     'staple', 'tsp', 4, 'cabinet'),
  ('Turmeric powder',   'staple', 'tsp', 3, 'cabinet'),
  ('Red chilli powder', 'staple', 'tsp', 3, 'cabinet'),
  ('Coriander powder',  'staple', 'tsp', 2, 'cabinet'),
  ('Garam masala',      'staple', 'tsp', 2, 'cabinet'),
  ('Hing',              'staple', 'pinch', 0.3, 'cabinet'),
  ('Amchur powder',     'staple', 'tsp', 2, 'cabinet'),
  ('Sambar powder',     'staple', 'tbsp', 7, 'cabinet'),
  ('Chole masala',      'staple', 'tbsp', 7, 'cabinet'),
  ('Biryani masala',    'staple', 'tbsp', 7, 'cabinet'),
  ('Dried red chilli',  'staple', 'piece', 1, 'cabinet'),
  ('Bay leaf',          'staple', 'piece', 0.5, 'cabinet'),
  ('Tamarind',          'staple', 'tbsp', 15, 'cabinet'),
  ('Jaggery',           'staple', 'tbsp', 15, 'cabinet'),
  ('Peanuts',           'staple', 'tbsp', 9, 'cabinet'),
  ('Sesame seeds',      'staple', 'tbsp', 9, 'cabinet'),
  ('Cashews',           'staple', 'tbsp', 8, 'cabinet'),
  ('Vinegar',           'staple', 'tbsp', 15, 'cabinet'),
  -- Vegetables, herbs, fruit
  ('Onion',             'perishable', 'piece', 120, 'other'),
  ('Potato',            'perishable', 'piece', 150, 'other'),
  ('Garlic',            'perishable', 'clove', 4, 'other'),
  ('Tomato',            'perishable', 'piece', 100, 'crisper'),
  ('Ginger',            'perishable', 'inch', 10, 'crisper'),
  ('Green chilli',      'perishable', 'piece', 3, 'crisper'),
  ('Coriander leaves',  'perishable', 'bunch', 100, 'crisper'),
  ('Curry leaves',      'perishable', 'sprig', 2, 'crisper'),
  ('Mint leaves',       'perishable', 'bunch', 50, 'crisper'),
  ('Methi leaves',      'perishable', 'bunch', 100, 'crisper'),
  ('Spinach',           'perishable', 'bunch', 250, 'crisper'),
  ('Cauliflower',       'perishable', 'piece', 600, 'crisper'),
  ('Okra',              'perishable', 'pav', 250, 'crisper'),
  ('Brinjal (large)',   'perishable', 'piece', 400, 'crisper'),
  ('Small brinjal',     'perishable', 'pav', 250, 'crisper'),
  ('Cabbage',           'perishable', 'piece', 700, 'crisper'),
  ('Drumstick',         'perishable', 'piece', 60, 'crisper'),
  ('Cucumber',          'perishable', 'piece', 200, 'crisper'),
  ('Lemon',             'perishable', 'piece', 50, 'crisper'),
  ('Green peas',        'perishable', 'katori', 140, 'freezer'),
  ('Grated coconut',    'perishable', 'katori', 80, 'freezer'),
  -- Dairy and eggs
  ('Curd',              'perishable', 'katori', 200, 'fridge_door'),
  ('Milk',              'perishable', 'cup', 240, 'fridge_door'),
  ('Paneer',            'perishable', 'packet', 200, 'fridge_door'),
  ('Butter',            'perishable', 'tbsp', 14, 'fridge_door'),
  ('Fresh cream',       'perishable', 'tbsp', 15, 'fridge_door'),
  ('Eggs',              'perishable', 'piece', 50, 'fridge_door'),
  -- Meat and fish
  ('Chicken',           'perishable', 'kg', 1000, 'freezer'),
  ('Mutton',            'perishable', 'kg', 1000, 'freezer'),
  ('Beef',              'perishable', 'kg', 1000, 'freezer'),
  ('Pork',              'perishable', 'kg', 1000, 'freezer'),
  ('Fish (rohu)',       'perishable', 'piece', 100, 'freezer');

-- ---------------------------------------------------------------------------
-- 5. Starter dishes (#071). Photos are placeholders (photo_url null; the app
-- draws a coloured card). alternate_names feed the dish search (#036).
-- ---------------------------------------------------------------------------
insert into recipe (name, alternate_names, course_type, cuisine, diet_tier, spice_level, health_tags) values
  -- Dal / lentil
  ('Dal tadka',            '{Dal fry,Arhar dal,Toor dal}',        'dal', 'north_indian',  'vegetarian', 'medium', '{more_protein}'),
  ('Dal makhani',          '{Maa ki dal,Kaali dal}',              'dal', 'punjabi',       'vegetarian', 'medium', '{more_protein}'),
  ('Rajma',                '{Rajma masala,Rajma chawal}',         'dal', 'punjabi',       'vegan',      'medium', '{more_protein,more_fibre}'),
  ('Chole',                '{Chhole,Chana masala,Chole masala}',  'dal', 'punjabi',       'vegan',      'spicy',  '{more_protein,more_fibre}'),
  ('Sambar',               '{Sambhar}',                           'dal', 'south_indian',  'vegan',      'medium', '{more_protein,more_fibre,lighter_overall}'),
  ('Cholar dal',           '{Chholar dal,Bengali chana dal}',     'dal', 'bengali',       'vegetarian', 'mild',   '{more_protein}'),
  ('Varan',                '{Varan bhaat,Maharashtrian dal}',     'dal', 'maharashtrian', 'vegetarian', 'mild',   '{more_protein,less_oil,lighter_overall}'),
  ('Gujarati kadhi',       '{Kadhi}',                             'dal', 'gujarati',      'vegetarian', 'mild',   '{lighter_overall}'),
  -- Sabzi / vegetable
  ('Aloo gobi',            '{Aloo gobhi,Gobi aloo}',              'sabzi', 'north_indian',      'vegan',      'medium', '{more_fibre}'),
  ('Palak paneer',         '{Saag paneer}',                       'sabzi', 'punjabi',           'vegetarian', 'medium', '{more_protein,more_fibre}'),
  ('Sukhi bhindi',         '{Bhindi fry,Bhindi masala,Okra}',     'sabzi', 'north_indian',      'vegan',      'medium', '{more_fibre}'),
  ('Baingan bharta',       '{Bharta,Baingan ka bharta}',          'sabzi', 'punjabi',           'vegan',      'spicy',  '{more_fibre}'),
  ('Kobi vatana nu shaak', '{Cabbage peas sabzi,Patta gobi matar}','sabzi','gujarati',          'vegan',      'mild',   '{more_fibre,less_oil,lighter_overall}'),
  ('Gatte ki sabzi',       '{Gatte,Besan gatte}',                 'sabzi', 'rajasthani',        'vegetarian', 'spicy',  '{more_protein}'),
  ('Paneer butter masala', '{Paneer makhani,Butter paneer}',      'sabzi', 'punjabi',           'vegetarian', 'mild',   '{more_protein}'),
  ('Bagara baingan',       '{Baghare baingan}',                   'sabzi', 'hyderabadi_deccan', 'vegan',      'spicy',  '{}'),
  ('Batata bhaji',         '{Batatyachi bhaji,Aloo sabzi}',       'sabzi', 'maharashtrian',     'vegan',      'mild',   '{}'),
  -- Rice
  ('Jeera rice',           '{Zeera rice}',                        'rice', 'north_indian',      'vegetarian',     'mild',  '{}'),
  ('Curd rice',            '{Thayir sadam,Dahi chawal}',          'rice', 'south_indian',      'vegetarian',     'mild',  '{less_oil,lighter_overall}'),
  ('Lemon rice',           '{Chitranna,Nimbu chawal}',            'rice', 'south_indian',      'vegan',          'mild',  '{}'),
  ('Chicken biryani',      '{Hyderabadi biryani,Dum biryani}',    'rice', 'hyderabadi_deccan', 'non_vegetarian', 'spicy', '{more_protein}'),
  -- Roti / bread
  ('Phulka',               '{Roti,Chapati,Chapathi}',             'roti', 'north_indian',  'vegan',      'mild',   '{more_fibre,less_oil,lower_sodium,lighter_overall}'),
  ('Aloo paratha',         '{Aloo ka paratha}',                   'roti', 'punjabi',       'vegetarian', 'medium', '{}'),
  ('Bajre ki roti',        '{Bajra roti,Bajra rotla}',            'roti', 'rajasthani',    'vegan',      'mild',   '{more_fibre,less_oil,lower_sodium}'),
  ('Methi thepla',         '{Thepla}',                            'roti', 'gujarati',      'vegetarian', 'mild',   '{more_fibre}'),
  ('Jowar bhakri',         '{Bhakri,Jowar roti,Jolada rotti}',    'roti', 'maharashtrian', 'vegan',      'mild',   '{more_fibre,less_oil,lower_sodium}'),
  -- Non-veg curry
  ('Chicken curry',        '{Chicken masala,Chicken gravy}',      'non_veg_curry', 'north_indian', 'non_vegetarian', 'medium', '{more_protein}'),
  ('Dimer dalna',          '{Egg curry,Anda curry}',              'non_veg_curry', 'bengali',      'eggetarian',     'medium', '{more_protein}'),
  ('Machher jhol',         '{Fish curry,Macher jhol,Rohu curry}', 'non_veg_curry', 'bengali',      'non_vegetarian', 'medium', '{more_protein,lighter_overall}'),
  ('Laal maas',            '{Lal maas,Mutton curry}',             'non_veg_curry', 'rajasthani',   'non_vegetarian', 'spicy',  '{more_protein}'),
  ('Kerala beef fry',      '{Beef ularthiyathu,Beef fry}',        'non_veg_curry', 'south_indian', 'non_vegetarian', 'spicy',  '{more_protein}'),
  ('Pandi curry',          '{Coorg pork curry,Pork curry}',       'non_veg_curry', 'south_indian', 'non_vegetarian', 'spicy',  '{more_protein}'),
  -- Raita / side / salad
  ('Cucumber raita',       '{Kheera raita,Raita}',                'side', 'north_indian', 'vegetarian', 'mild', '{less_oil,lower_sodium,lighter_overall}'),
  ('Kachumber salad',      '{Kachumber,Salad}',                   'side', 'north_indian', 'vegan',      'mild', '{more_fibre,less_oil,lower_sodium,lighter_overall}');

-- Ingredient lists, quantities for a household of 4, in each ingredient's
-- household unit (recipe_ingredient.unit copies it).
insert into recipe_ingredient (recipe_id, ingredient_id, quantity, unit)
select r.id, i.id, v.qty, i.household_unit
from (values
  ('Dal tadka','Toor dal',1),('Dal tadka','Onion',1),('Dal tadka','Tomato',1),('Dal tadka','Ginger',1),
  ('Dal tadka','Garlic',4),('Dal tadka','Green chilli',2),('Dal tadka','Ghee',2),('Dal tadka','Cumin seeds',1),
  ('Dal tadka','Turmeric powder',0.5),('Dal tadka','Red chilli powder',0.5),('Dal tadka','Hing',1),('Dal tadka','Coriander leaves',0.25),

  ('Dal makhani','Whole urad dal',1),('Dal makhani','Rajma',0.25),('Dal makhani','Onion',1),('Dal makhani','Tomato',3),
  ('Dal makhani','Ginger',1),('Dal makhani','Garlic',4),('Dal makhani','Butter',3),('Dal makhani','Fresh cream',2),
  ('Dal makhani','Red chilli powder',1),('Dal makhani','Garam masala',0.5),

  ('Rajma','Rajma',1.5),('Rajma','Onion',2),('Rajma','Tomato',3),('Rajma','Ginger',1),('Rajma','Garlic',5),
  ('Rajma','Green chilli',1),('Rajma','Cooking oil',3),('Rajma','Cumin seeds',1),('Rajma','Turmeric powder',0.5),
  ('Rajma','Red chilli powder',1),('Rajma','Coriander powder',1),('Rajma','Garam masala',0.5),

  ('Chole','Kabuli chana',1.5),('Chole','Onion',2),('Chole','Tomato',3),('Chole','Ginger',1),('Chole','Garlic',5),
  ('Chole','Green chilli',2),('Chole','Cooking oil',3),('Chole','Chole masala',2),('Chole','Red chilli powder',1),('Chole','Bay leaf',1),

  ('Sambar','Toor dal',1),('Sambar','Tamarind',1),('Sambar','Sambar powder',2),('Sambar','Drumstick',2),
  ('Sambar','Onion',1),('Sambar','Tomato',2),('Sambar','Mustard seeds',1),('Sambar','Curry leaves',2),
  ('Sambar','Hing',1),('Sambar','Turmeric powder',0.5),('Sambar','Cooking oil',1),

  ('Cholar dal','Chana dal',1),('Cholar dal','Grated coconut',0.25),('Cholar dal','Ginger',1),('Cholar dal','Ghee',2),
  ('Cholar dal','Bay leaf',2),('Cholar dal','Cumin seeds',1),('Cholar dal','Dried red chilli',2),
  ('Cholar dal','Turmeric powder',0.5),('Cholar dal','Jaggery',1),

  ('Varan','Toor dal',1),('Varan','Turmeric powder',0.5),('Varan','Hing',1),('Varan','Jaggery',0.5),('Varan','Ghee',1),

  ('Gujarati kadhi','Curd',2),('Gujarati kadhi','Besan',0.25),('Gujarati kadhi','Ginger',1),('Gujarati kadhi','Green chilli',2),
  ('Gujarati kadhi','Jaggery',1),('Gujarati kadhi','Ghee',1),('Gujarati kadhi','Cumin seeds',0.5),
  ('Gujarati kadhi','Mustard seeds',0.5),('Gujarati kadhi','Curry leaves',1),('Gujarati kadhi','Hing',1),

  ('Aloo gobi','Cauliflower',1),('Aloo gobi','Potato',2),('Aloo gobi','Onion',1),('Aloo gobi','Tomato',1),
  ('Aloo gobi','Ginger',1),('Aloo gobi','Green chilli',1),('Aloo gobi','Cooking oil',3),('Aloo gobi','Cumin seeds',1),
  ('Aloo gobi','Turmeric powder',0.5),('Aloo gobi','Red chilli powder',0.5),('Aloo gobi','Coriander powder',1),
  ('Aloo gobi','Coriander leaves',0.25),

  ('Palak paneer','Spinach',2),('Palak paneer','Paneer',1),('Palak paneer','Onion',1),('Palak paneer','Tomato',1),
  ('Palak paneer','Ginger',1),('Palak paneer','Garlic',4),('Palak paneer','Green chilli',2),('Palak paneer','Cooking oil',2),
  ('Palak paneer','Fresh cream',1),('Palak paneer','Cumin seeds',1),('Palak paneer','Garam masala',0.5),

  ('Sukhi bhindi','Okra',2),('Sukhi bhindi','Cooking oil',3),('Sukhi bhindi','Cumin seeds',1),
  ('Sukhi bhindi','Turmeric powder',0.5),('Sukhi bhindi','Red chilli powder',1),('Sukhi bhindi','Coriander powder',1),
  ('Sukhi bhindi','Amchur powder',1),

  ('Baingan bharta','Brinjal (large)',2),('Baingan bharta','Onion',2),('Baingan bharta','Tomato',2),
  ('Baingan bharta','Garlic',6),('Baingan bharta','Green chilli',2),('Baingan bharta','Cooking oil',3),
  ('Baingan bharta','Cumin seeds',1),('Baingan bharta','Red chilli powder',0.5),('Baingan bharta','Coriander leaves',0.25),

  ('Kobi vatana nu shaak','Cabbage',1),('Kobi vatana nu shaak','Green peas',0.5),('Kobi vatana nu shaak','Cooking oil',2),
  ('Kobi vatana nu shaak','Mustard seeds',1),('Kobi vatana nu shaak','Hing',1),('Kobi vatana nu shaak','Green chilli',2),
  ('Kobi vatana nu shaak','Turmeric powder',0.5),

  ('Gatte ki sabzi','Besan',1.5),('Gatte ki sabzi','Curd',1.5),('Gatte ki sabzi','Cooking oil',4),
  ('Gatte ki sabzi','Cumin seeds',1),('Gatte ki sabzi','Hing',1),('Gatte ki sabzi','Turmeric powder',0.5),
  ('Gatte ki sabzi','Red chilli powder',1.5),('Gatte ki sabzi','Coriander powder',1),

  ('Paneer butter masala','Paneer',2),('Paneer butter masala','Tomato',4),('Paneer butter masala','Onion',1),
  ('Paneer butter masala','Butter',3),('Paneer butter masala','Fresh cream',3),('Paneer butter masala','Cashews',2),
  ('Paneer butter masala','Ginger',1),('Paneer butter masala','Garlic',4),('Paneer butter masala','Red chilli powder',1),
  ('Paneer butter masala','Garam masala',0.5),

  ('Bagara baingan','Small brinjal',2),('Bagara baingan','Peanuts',3),('Bagara baingan','Sesame seeds',2),
  ('Bagara baingan','Grated coconut',0.25),('Bagara baingan','Tamarind',1),('Bagara baingan','Onion',2),
  ('Bagara baingan','Ginger',1),('Bagara baingan','Garlic',4),('Bagara baingan','Cooking oil',4),
  ('Bagara baingan','Red chilli powder',1.5),('Bagara baingan','Curry leaves',1),

  ('Batata bhaji','Potato',4),('Batata bhaji','Mustard seeds',1),('Batata bhaji','Cumin seeds',0.5),
  ('Batata bhaji','Curry leaves',2),('Batata bhaji','Green chilli',3),('Batata bhaji','Turmeric powder',0.5),
  ('Batata bhaji','Hing',1),('Batata bhaji','Cooking oil',2),('Batata bhaji','Coriander leaves',0.25),

  ('Jeera rice','Basmati rice',2),('Jeera rice','Ghee',2),('Jeera rice','Cumin seeds',2),

  ('Curd rice','Rice',1.5),('Curd rice','Curd',2),('Curd rice','Milk',0.5),('Curd rice','Mustard seeds',1),
  ('Curd rice','Ginger',1),('Curd rice','Green chilli',2),('Curd rice','Curry leaves',1),('Curd rice','Cooking oil',1),
  ('Curd rice','Hing',1),

  ('Lemon rice','Rice',2),('Lemon rice','Lemon',2),('Lemon rice','Peanuts',3),('Lemon rice','Mustard seeds',1),
  ('Lemon rice','Curry leaves',2),('Lemon rice','Green chilli',2),('Lemon rice','Turmeric powder',0.5),
  ('Lemon rice','Hing',1),('Lemon rice','Cooking oil',3),

  ('Chicken biryani','Basmati rice',3),('Chicken biryani','Chicken',1),('Chicken biryani','Curd',1),
  ('Chicken biryani','Onion',4),('Chicken biryani','Ginger',2),('Chicken biryani','Garlic',8),('Chicken biryani','Ghee',4),
  ('Chicken biryani','Biryani masala',2),('Chicken biryani','Mint leaves',1),('Chicken biryani','Green chilli',4),
  ('Chicken biryani','Red chilli powder',1),('Chicken biryani','Lemon',1),

  ('Phulka','Atta',3),

  ('Aloo paratha','Atta',3),('Aloo paratha','Potato',4),('Aloo paratha','Green chilli',2),('Aloo paratha','Ghee',4),
  ('Aloo paratha','Coriander leaves',0.5),('Aloo paratha','Amchur powder',1),('Aloo paratha','Red chilli powder',0.5),

  ('Bajre ki roti','Bajra flour',3),

  ('Methi thepla','Atta',2.5),('Methi thepla','Methi leaves',1),('Methi thepla','Curd',0.5),('Methi thepla','Cooking oil',3),
  ('Methi thepla','Ginger',1),('Methi thepla','Green chilli',2),('Methi thepla','Turmeric powder',0.5),
  ('Methi thepla','Red chilli powder',0.5),

  ('Jowar bhakri','Jowar flour',3),

  ('Chicken curry','Chicken',1),('Chicken curry','Onion',3),('Chicken curry','Tomato',2),('Chicken curry','Ginger',2),
  ('Chicken curry','Garlic',8),('Chicken curry','Curd',0.5),('Chicken curry','Cooking oil',4),
  ('Chicken curry','Turmeric powder',0.5),('Chicken curry','Red chilli powder',1.5),('Chicken curry','Coriander powder',2),
  ('Chicken curry','Garam masala',1),('Chicken curry','Coriander leaves',0.25),

  ('Dimer dalna','Eggs',6),('Dimer dalna','Potato',2),('Dimer dalna','Onion',2),('Dimer dalna','Tomato',1),
  ('Dimer dalna','Ginger',1),('Dimer dalna','Garlic',4),('Dimer dalna','Mustard oil',4),('Dimer dalna','Turmeric powder',1),
  ('Dimer dalna','Red chilli powder',1),('Dimer dalna','Garam masala',0.5),('Dimer dalna','Bay leaf',1),

  ('Machher jhol','Fish (rohu)',6),('Machher jhol','Potato',2),('Machher jhol','Tomato',1),('Machher jhol','Ginger',1),
  ('Machher jhol','Green chilli',3),('Machher jhol','Mustard oil',3),('Machher jhol','Turmeric powder',1),
  ('Machher jhol','Cumin seeds',1),('Machher jhol','Coriander leaves',0.25),

  ('Laal maas','Mutton',1),('Laal maas','Dried red chilli',15),('Laal maas','Curd',1),('Laal maas','Onion',3),
  ('Laal maas','Garlic',10),('Laal maas','Ghee',5),('Laal maas','Coriander powder',2),('Laal maas','Bay leaf',2),

  ('Kerala beef fry','Beef',1),('Kerala beef fry','Onion',2),('Kerala beef fry','Ginger',2),('Kerala beef fry','Garlic',8),
  ('Kerala beef fry','Green chilli',3),('Kerala beef fry','Grated coconut',0.5),('Kerala beef fry','Curry leaves',3),
  ('Kerala beef fry','Coconut oil',4),('Kerala beef fry','Red chilli powder',1),('Kerala beef fry','Coriander powder',2),
  ('Kerala beef fry','Garam masala',1),('Kerala beef fry','Turmeric powder',0.5),

  ('Pandi curry','Pork',1),('Pandi curry','Onion',2),('Pandi curry','Ginger',2),('Pandi curry','Garlic',10),
  ('Pandi curry','Green chilli',4),('Pandi curry','Vinegar',2),('Pandi curry','Cooking oil',2),
  ('Pandi curry','Red chilli powder',1),('Pandi curry','Coriander powder',2),('Pandi curry','Cumin seeds',1),
  ('Pandi curry','Turmeric powder',0.5),

  ('Cucumber raita','Curd',2),('Cucumber raita','Cucumber',1),('Cucumber raita','Cumin seeds',0.5),

  ('Kachumber salad','Onion',1),('Kachumber salad','Tomato',2),('Kachumber salad','Cucumber',1),
  ('Kachumber salad','Lemon',1),('Kachumber salad','Green chilli',1),('Kachumber salad','Coriander leaves',0.25)
) as v(recipe_name, ingredient_name, qty)
join recipe r on r.name = v.recipe_name
join ingredient i on i.name = v.ingredient_name;

-- Restriction flags and the Jain flag come straight from the ingredient lists,
-- so they can't disagree with them.
update recipe r set
  contains_beef = exists (select 1 from recipe_ingredient ri join ingredient i on i.id = ri.ingredient_id
                          where ri.recipe_id = r.id and i.name = 'Beef'),
  contains_pork = exists (select 1 from recipe_ingredient ri join ingredient i on i.id = ri.ingredient_id
                          where ri.recipe_id = r.id and i.name = 'Pork'),
  contains_egg = exists (select 1 from recipe_ingredient ri join ingredient i on i.id = ri.ingredient_id
                         where ri.recipe_id = r.id and i.name = 'Eggs'),
  contains_onion_garlic = exists (select 1 from recipe_ingredient ri join ingredient i on i.id = ri.ingredient_id
                                  where ri.recipe_id = r.id and i.name in ('Onion','Garlic')),
  -- #080: vegetarian/vegan only, and none of onion, garlic, root vegetables
  -- (potato, ginger here), eggs or honey.
  jain_friendly = r.diet_tier in ('vegan','vegetarian') and not exists (
    select 1 from recipe_ingredient ri join ingredient i on i.id = ri.ingredient_id
    where ri.recipe_id = r.id
      and i.name in ('Onion','Garlic','Potato','Ginger','Carrot','Radish','Turnip','Beetroot','Eggs','Honey'));
