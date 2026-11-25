-- #085 catalog growth: 34 -> 118 starter dishes, balanced across all 10
-- cuisine styles. Also: the 2 new cuisine styles (#088), the "Standalone
-- main" course (#089), and ingredient-level diet facts so every recipe's
-- diet_tier / contains_* / jain_friendly are COMPUTED from its ingredients
-- (a safer build of #080, OK'd by Saksham 2026-11-25).
--
-- Adding dishes later: insert the recipe (with a hand-typed diet_tier as a
-- cross-check), its recipe_ingredient lines, any new ingredients WITH their
-- diet facts, then run `select refresh_recipe_diet_facts();`.

-- ---------------------------------------------------------------------------
-- 1. Cuisine styles 8 -> 10 (#088), courses 6 -> 7 (#089)
-- ---------------------------------------------------------------------------
alter table recipe drop constraint recipe_cuisine_valid;
alter table recipe add constraint recipe_cuisine_valid check (cuisine in
  ('north_indian','south_indian','punjabi','gujarati','bengali',
   'maharashtrian','rajasthani','hyderabadi_deccan',
   'indo_chinese','italian_continental'));

alter table recipe drop constraint recipe_course_type_valid;
alter table recipe add constraint recipe_course_type_valid check (course_type in
  ('dal','sabzi','rice','roti','non_veg_curry','side','standalone_main'));

-- Household side: "Mixed" still can't be combined with the 8 regional styles,
-- but CAN be combined with Indo-Chinese / Italian-Continental (Saksham,
-- 2026-11-25): "no strong regional preference, but we do cook pasta".
alter table household drop constraint household_cuisine_valid;
alter table household add constraint household_cuisine_valid check (
  cuisine <@ array['north_indian','south_indian','punjabi','gujarati','bengali',
                   'maharashtrian','rajasthani','hyderabadi_deccan',
                   'indo_chinese','italian_continental','mixed']::text[]
  and not ('mixed' = any(cuisine) and cuisine && array['north_indian','south_indian',
           'punjabi','gujarati','bengali','maharashtrian','rajasthani',
           'hyderabadi_deccan']::text[])
);

-- ---------------------------------------------------------------------------
-- 2. Ingredient diet facts. A recipe's tags are computed from these.
--   diet_class    = the most permissive diet this ingredient needs
--                   (vegan < vegetarian < eggetarian < non_vegetarian).
--                   Dairy, ghee, bread/pav (may contain milk) = vegetarian.
--   meat_kind     = set exactly when diet_class is non_vegetarian.
--   jain_excluded = breaks the FULL Jain rule (#080): onion, garlic, root
--                   vegetables (incl. potato, ginger, carrot, sweet potato,
--                   yam), eggs, honey, meat, and (conservatively) brinjal
--                   and mushroom. Marked conservatively: when a
--                   packaged item often contains them (farsan, sauces), true.
--   onion_garlic  = for the household "Jain-style (no onion/garlic)" filter
--                   (#067). Also conservative for sauces/farsan.
-- ---------------------------------------------------------------------------
alter table ingredient
  add column diet_class text
    constraint ingredient_diet_class_valid
    check (diet_class in ('vegan','vegetarian','eggetarian','non_vegetarian')),
  add column meat_kind text
    constraint ingredient_meat_kind_valid
    check (meat_kind in ('chicken','mutton','fish','seafood','beef','pork')),
  add column jain_excluded boolean,
  add column onion_garlic boolean,
  add constraint ingredient_meat_kind_matches
    check ((diet_class = 'non_vegetarian') = (meat_kind is not null));

-- The 66 existing ingredients (full list in 20261110223453_starter_dishes.sql).
update ingredient set diet_class = 'vegan', jain_excluded = false, onion_garlic = false;
update ingredient set diet_class = 'vegetarian'
  where name in ('Ghee','Curd','Milk','Paneer','Butter','Fresh cream');
update ingredient set diet_class = 'eggetarian', jain_excluded = true where name = 'Eggs';
update ingredient set diet_class = 'non_vegetarian', jain_excluded = true,
  meat_kind = case name when 'Chicken' then 'chicken' when 'Mutton' then 'mutton'
                        when 'Beef' then 'beef' when 'Pork' then 'pork'
                        when 'Fish (rohu)' then 'fish' end
  where name in ('Chicken','Mutton','Beef','Pork','Fish (rohu)');
update ingredient set jain_excluded = true where name in ('Onion','Garlic','Potato','Ginger');
-- Brinjal: many strict Jains avoid it (many seeds). Conservative = hide rather
-- than wrongly show (Saksham 2026-11-25, pending Cowork confirmation). Same
-- for mushroom if one is ever added.
update ingredient set jain_excluded = true where name in ('Brinjal (large)','Small brinjal');
update ingredient set onion_garlic = true where name in ('Onion','Garlic');

-- New ingredients (#028: one everyday household unit + grams underneath).
insert into ingredient (name, category, household_unit, household_unit_to_grams,
                        typical_storage_zone_type, diet_class, meat_kind, jain_excluded, onion_garlic) values
  -- Dals, grains, flours, packaged staples
  ('Moong dal',             'staple', 'katori', 180, 'cabinet', 'vegan', null, false, false),
  ('Urad dal',              'staple', 'katori', 180, 'cabinet', 'vegan', null, false, false),
  ('Masoor dal',            'staple', 'katori', 180, 'cabinet', 'vegan', null, false, false),
  ('Matki (moth beans)',    'staple', 'katori', 170, 'cabinet', 'vegan', null, false, false),
  ('Dried peas (vatana)',   'staple', 'katori', 170, 'cabinet', 'vegan', null, false, false),
  ('Whole bajra',           'staple', 'katori', 170, 'cabinet', 'vegan', null, false, false),
  ('Broken wheat (dalia)',  'staple', 'katori', 160, 'cabinet', 'vegan', null, false, false),
  ('Rava (sooji)',          'staple', 'katori', 150, 'cabinet', 'vegan', null, false, false),
  ('Poha',                  'staple', 'katori',  80, 'cabinet', 'vegan', null, false, false),
  ('Sabudana',              'staple', 'katori', 150, 'cabinet', 'vegan', null, false, false),
  ('Maida',                 'staple', 'katori', 125, 'cabinet', 'vegan', null, false, false),
  ('Makki ka atta',         'staple', 'katori', 130, 'cabinet', 'vegan', null, false, false),
  ('Hakka noodles',         'staple', 'packet', 150, 'cabinet', 'vegan', null, false, false),
  ('Pasta',                 'staple', 'packet', 500, 'cabinet', 'vegan', null, false, false),
  ('Sev',                   'staple', 'katori',  50, 'cabinet', 'vegan', null, false, false),
  ('Farsan',                'staple', 'katori',  60, 'cabinet', 'vegan', null, true,  true),
  ('Papad',                 'staple', 'piece',   12, 'cabinet', 'vegan', null, false, false),
  ('Ker (dried)',           'staple', 'katori',  70, 'cabinet', 'vegan', null, false, false),
  ('Sangri (dried)',        'staple', 'katori',  60, 'cabinet', 'vegan', null, false, false),
  ('Coconut milk',          'staple', 'cup',    240, 'cabinet', 'vegan', null, false, false),
  -- Spices, sauces, pantry
  ('Sugar',                 'staple', 'tbsp',  12, 'cabinet', 'vegan', null, false, false),
  ('Black pepper',          'staple', 'tsp',    3, 'cabinet', 'vegan', null, false, false),
  ('Poppy seeds',           'staple', 'tbsp',   9, 'cabinet', 'vegan', null, false, false),
  ('Panch phoron',          'staple', 'tsp',    3, 'cabinet', 'vegan', null, false, false),
  ('Goda masala',           'staple', 'tbsp',   7, 'cabinet', 'vegan', null, false, false),
  ('Kokum',                 'staple', 'piece',  2, 'cabinet', 'vegan', null, false, false),
  ('Methi seeds',           'staple', 'tsp',    4, 'cabinet', 'vegan', null, false, false),
  ('Ajwain',                'staple', 'tsp',    2, 'cabinet', 'vegan', null, false, false),
  ('Saunf',                 'staple', 'tsp',    2, 'cabinet', 'vegan', null, false, false),
  ('Kasuri methi',          'staple', 'tbsp',   2, 'cabinet', 'vegan', null, false, false),
  ('Whole garam masala',    'staple', 'tsp',    3, 'cabinet', 'vegan', null, false, false),
  ('Pav bhaji masala',      'staple', 'tbsp',   7, 'cabinet', 'vegan', null, false, false),
  ('Rasam powder',          'staple', 'tbsp',   7, 'cabinet', 'vegan', null, false, false),
  ('Cornflour',             'staple', 'tbsp',   8, 'cabinet', 'vegan', null, false, false),
  ('Soy sauce',             'staple', 'tbsp',  16, 'cabinet', 'vegan', null, false, false),
  ('Red chilli sauce',      'staple', 'tbsp',  16, 'cabinet', 'vegan', null, true,  true),
  ('Schezwan sauce',        'staple', 'tbsp',  16, 'cabinet', 'vegan', null, true,  true),
  ('Tomato ketchup',        'staple', 'tbsp',  16, 'cabinet', 'vegan', null, true,  true),
  ('Mixed herbs (oregano)', 'staple', 'tsp',    1, 'cabinet', 'vegan', null, false, false),
  ('Chilli flakes',         'staple', 'tsp',    2, 'cabinet', 'vegan', null, false, false),
  ('Olive oil',             'staple', 'tbsp',  14, 'cabinet', 'vegan', null, false, false),
  -- Vegetables and greens
  ('Capsicum',              'perishable', 'piece', 120, 'crisper', 'vegan', null, false, false),
  ('Carrot',                'perishable', 'piece',  80, 'crisper', 'vegan', null, true,  false),
  ('Spring onion',          'perishable', 'bunch', 100, 'crisper', 'vegan', null, true,  true),
  ('French beans',          'perishable', 'pav',   250, 'crisper', 'vegan', null, false, false),
  ('Bottle gourd (lauki)',  'perishable', 'piece', 800, 'crisper', 'vegan', null, false, false),
  ('Mustard greens (sarson)','perishable','bunch', 300, 'crisper', 'vegan', null, false, false),
  ('Gongura leaves',        'perishable', 'bunch', 150, 'crisper', 'vegan', null, false, false),
  ('Tindora',               'perishable', 'pav',   250, 'crisper', 'vegan', null, false, false),
  ('Surti papdi',           'perishable', 'pav',   250, 'crisper', 'vegan', null, false, false),
  ('Bitter gourd',          'perishable', 'piece', 100, 'crisper', 'vegan', null, false, false),
  ('Large green chilli (bhavnagri)','perishable','piece', 15, 'crisper', 'vegan', null, false, false),
  ('Purple yam (kand)',     'perishable', 'piece', 300, 'other',   'vegan', null, true,  false),
  ('Sweet potato',          'perishable', 'piece', 200, 'other',   'vegan', null, true,  false),
  ('Raw banana',            'perishable', 'piece', 150, 'other',   'vegan', null, false, false),
  -- Breads and dairy
  ('Pav',                   'perishable', 'piece',  40, 'other',       'vegetarian', null, false, false),
  ('Bread',                 'perishable', 'slice',  25, 'other',       'vegetarian', null, false, false),
  ('Pizza base',            'perishable', 'piece', 150, 'fridge_door', 'vegetarian', null, false, false),
  ('Cheese',                'perishable', 'slice',  20, 'fridge_door', 'vegetarian', null, false, false),
  ('Mozzarella cheese',     'perishable', 'katori',100, 'fridge_door', 'vegetarian', null, false, false),
  -- Seafood
  ('Prawns',                'perishable', 'kg',   1000, 'freezer', 'non_vegetarian', 'seafood', true, false);

-- Every ingredient must now have its facts (fails here if one was missed).
alter table ingredient
  alter column diet_class set not null,
  alter column jain_excluded set not null,
  alter column onion_garlic set not null;

-- ---------------------------------------------------------------------------
-- 3. Computing a recipe's diet tags from its ingredients. Internal only (run
-- by migrations), never callable from the app.
-- ---------------------------------------------------------------------------
create or replace function refresh_recipe_diet_facts()
returns void language sql set search_path = public
as $$
  with facts as (
    select ri.recipe_id,
      max(case i.diet_class when 'vegan' then 1 when 'vegetarian' then 2
                            when 'eggetarian' then 3 else 4 end) as tier_rank,
      bool_or(i.meat_kind is not distinct from 'beef') as has_beef,
      bool_or(i.meat_kind is not distinct from 'pork') as has_pork,
      bool_or(i.diet_class = 'eggetarian') as has_egg,
      bool_or(i.onion_garlic) as has_onion_garlic,
      bool_or(i.jain_excluded) as has_jain_excluded
    from recipe_ingredient ri join ingredient i on i.id = ri.ingredient_id
    group by ri.recipe_id
  )
  update recipe r set
    diet_tier = (array['vegan','vegetarian','eggetarian','non_vegetarian'])[f.tier_rank],
    contains_beef = f.has_beef,
    contains_pork = f.has_pork,
    contains_egg = f.has_egg,
    contains_onion_garlic = f.has_onion_garlic,
    -- #080: vegan/vegetarian AND nothing the full Jain rule excludes.
    jain_friendly = f.tier_rank <= 2 and not f.has_jain_excluded
  from facts f
  where f.recipe_id = r.id;
$$;
revoke execute on function refresh_recipe_diet_facts() from public, anon, authenticated;

-- Snapshot of the 34 existing dishes' flags (5.4 computed them from ingredient
-- NAMES); step 7 checks the new ingredient facts give exactly the same answer.
create temp table old_recipe_tags as
  select id, name, jain_friendly, contains_beef, contains_pork, contains_egg, contains_onion_garlic
  from recipe;

-- ---------------------------------------------------------------------------
-- 4. Re-tag complete-meal dishes as Standalone main (#089, list OK'd by
-- Saksham 2026-11-25).
-- ---------------------------------------------------------------------------
update recipe set course_type = 'standalone_main' where name in ('Aloo paratha','Chicken biryani');

-- ---------------------------------------------------------------------------
-- 5. 84 new dishes. diet_tier here is HAND-TYPED as a cross-check: step 7
-- refuses to finish if it disagrees with what the ingredients say.
-- ---------------------------------------------------------------------------
insert into recipe (name, alternate_names, course_type, cuisine, diet_tier, spice_level, health_tags) values
  -- North Indian
  ('Matar paneer',        '{Mutter paneer,Paneer matar}',            'sabzi',           'north_indian', 'vegetarian',     'medium', '{more_protein}'),
  ('Moong dal',           '{Yellow moong dal,Moong dal tadka,Dhuli moong}','dal',       'north_indian', 'vegan',          'mild',   '{more_protein,less_oil,lighter_overall}'),
  ('Khichdi',             '{Moong dal khichdi,Dal khichdi}',         'standalone_main', 'north_indian', 'vegetarian',     'mild',   '{more_protein,less_oil,lighter_overall}'),
  ('Besan chilla',        '{Besan cheela,Chilla,Pudla}',             'standalone_main', 'north_indian', 'vegan',          'medium', '{more_protein}'),
  ('Egg bhurji',          '{Anda bhurji,Scrambled eggs}',            'non_veg_curry',   'north_indian', 'eggetarian',     'medium', '{more_protein}'),
  ('Lauki ki sabzi',      '{Lauki sabzi,Ghiya ki sabzi,Doodhi sabzi}','sabzi',          'north_indian', 'vegan',          'mild',   '{more_fibre,less_oil,lower_sodium,lighter_overall}'),
  -- Punjabi
  ('Kadhi pakora',        '{Punjabi kadhi,Kadhi chawal}',            'dal',             'punjabi',      'vegetarian',     'medium', '{}'),
  ('Sarson ka saag',      '{Sarson da saag,Saag}',                   'sabzi',           'punjabi',      'vegetarian',     'medium', '{more_fibre}'),
  ('Makki di roti',       '{Makki ki roti,Makki roti,Corn roti}',    'roti',            'punjabi',      'vegan',          'mild',   '{more_fibre}'),
  ('Butter chicken',      '{Murgh makhani,Chicken makhani}',         'non_veg_curry',   'punjabi',      'non_vegetarian', 'mild',   '{more_protein}'),
  ('Bhature',             '{Bhatura,Chole bhature}',                 'roti',            'punjabi',      'vegetarian',     'mild',   '{}'),
  -- South Indian
  ('Idli',                '{Idly,Idli sambar}',                      'standalone_main', 'south_indian', 'vegan',          'mild',   '{less_oil,lighter_overall}'),
  ('Dosa',                '{Plain dosa,Dosai,Sada dosa}',            'standalone_main', 'south_indian', 'vegan',          'mild',   '{}'),
  ('Masala dosa',         '{Masale dose,Mysore masala dosa}',        'standalone_main', 'south_indian', 'vegan',          'medium', '{}'),
  ('Upma',                '{Uppittu,Rava upma,Sooji upma}',          'standalone_main', 'south_indian', 'vegan',          'mild',   '{lighter_overall}'),
  ('Rasam',               '{Saaru,Tomato rasam,Chaaru}',             'dal',             'south_indian', 'vegetarian',     'spicy',  '{less_oil,lighter_overall}'),
  ('Coconut chutney',     '{Thengai chutney,Kayi chutney}',          'side',            'south_indian', 'vegan',          'medium', '{}'),
  ('Beans poriyal',       '{Beans palya,Beans thoran,Beans stir fry}','sabzi',          'south_indian', 'vegan',          'mild',   '{more_fibre,less_oil,lighter_overall}'),
  ('Bisi bele bath',      '{Bisibele bath,Bisi bele bhath}',         'standalone_main', 'south_indian', 'vegetarian',     'medium', '{more_protein,more_fibre}'),
  ('Chicken chettinad',   '{Chettinad chicken,Kozhi chettinad}',     'non_veg_curry',   'south_indian', 'non_vegetarian', 'spicy',  '{more_protein}'),
  -- Gujarati
  ('Gujarati dal',        '{Khatti meethi dal,Gujarati toor dal}',   'dal',             'gujarati',     'vegetarian',     'mild',   '{more_protein}'),
  ('Undhiyu',             '{Oondhiyu,Undhiyo}',                      'sabzi',           'gujarati',     'vegan',          'medium', '{more_fibre}'),
  ('Sev tameta nu shaak', '{Sev tamatar,Sev tameta,Sev tamatar ki sabzi}','sabzi',      'gujarati',     'vegan',          'medium', '{}'),
  ('Tindora nu shaak',    '{Tindora sabzi,Tendli bhaji,Kundru sabzi,Ivy gourd}','sabzi','gujarati',     'vegan',          'mild',   '{more_fibre,less_oil}'),
  ('Khaman dhokla',       '{Dhokla,Khaman}',                         'standalone_main', 'gujarati',     'vegan',          'mild',   '{less_oil}'),
  ('Handvo',              '{Gujarati handvo}',                       'standalone_main', 'gujarati',     'vegetarian',     'mild',   '{more_protein,more_fibre}'),
  ('Dal dhokli',          '{Dal dhokri}',                            'standalone_main', 'gujarati',     'vegetarian',     'medium', '{more_protein}'),
  ('Gujarati bhakri',     '{Bhakhri,Wheat bhakri}',                  'roti',            'gujarati',     'vegan',          'mild',   '{more_fibre}'),
  ('Masala chaas',        '{Chaas,Chhaas,Buttermilk,Majjige}',       'side',            'gujarati',     'vegetarian',     'mild',   '{less_oil,lighter_overall}'),
  -- Rajasthani
  ('Dal baati churma',    '{Dal baati,Baati,Churma}',                'standalone_main', 'rajasthani',   'vegetarian',     'medium', '{more_protein}'),
  ('Panchmel dal',        '{Panchratna dal,Pachmel dal}',            'dal',             'rajasthani',   'vegetarian',     'medium', '{more_protein,more_fibre}'),
  ('Rajasthani kadhi',    '{Marwari kadhi}',                         'dal',             'rajasthani',   'vegetarian',     'medium', '{lighter_overall}'),
  ('Ker sangri',          '{Kair sangri,Ker sangri ki sabzi}',       'sabzi',           'rajasthani',   'vegan',          'spicy',  '{more_fibre}'),
  ('Papad ki sabzi',      '{Papad sabzi,Papad ki sabji}',            'sabzi',           'rajasthani',   'vegetarian',     'medium', '{}'),
  ('Missi roti',          '{Besan roti,Missi}',                      'roti',            'rajasthani',   'vegan',          'medium', '{more_protein,more_fibre}'),
  ('Bajre ki khichdi',    '{Bajra khichdi,Bajre ka khichda}',        'standalone_main', 'rajasthani',   'vegetarian',     'mild',   '{more_fibre,less_oil,lighter_overall}'),
  ('Gatte ka pulao',      '{Gatte pulao,Gatte ki khichdi}',          'rice',            'rajasthani',   'vegetarian',     'medium', '{}'),
  ('Safed maas',          '{Safed maans,White mutton curry}',        'non_veg_curry',   'rajasthani',   'non_vegetarian', 'mild',   '{more_protein}'),
  -- Maharashtrian
  ('Kanda poha',          '{Poha,Kande pohe,Batata poha}',           'standalone_main', 'maharashtrian','vegan',          'mild',   '{less_oil,lighter_overall}'),
  ('Misal pav',           '{Misal,Puneri misal,Kolhapuri misal}',    'standalone_main', 'maharashtrian','vegetarian',     'spicy',  '{more_protein,more_fibre}'),
  ('Pav bhaji',           '{Bhaji pav}',                             'standalone_main', 'maharashtrian','vegetarian',     'medium', '{}'),
  ('Sabudana khichdi',    '{Sabudana khichadi,Sago khichdi}',        'standalone_main', 'maharashtrian','vegetarian',     'mild',   '{}'),
  ('Pithla',              '{Pithla bhakri,Zunka}',                   'dal',             'maharashtrian','vegan',          'spicy',  '{more_protein}'),
  ('Amti',                '{Katachi amti,Maharashtrian amti}',       'dal',             'maharashtrian','vegan',          'medium', '{more_protein,less_oil}'),
  ('Bharli vangi',        '{Bharleli vangi,Stuffed brinjal,Bharwa baingan}','sabzi',    'maharashtrian','vegan',          'spicy',  '{}'),
  ('Kakdi koshimbir',     '{Koshimbir,Cucumber koshimbir}',          'side',            'maharashtrian','vegetarian',     'mild',   '{less_oil,lower_sodium,lighter_overall}'),
  ('Kolhapuri chicken',   '{Chicken kolhapuri,Tambda rassa}',        'non_veg_curry',   'maharashtrian','non_vegetarian', 'spicy',  '{more_protein}'),
  -- Bengali
  ('Aloo posto',          '{Alu posto,Aloo posta}',                  'sabzi',           'bengali',      'vegan',          'mild',   '{}'),
  ('Shukto',              '{Shukta,Sukto}',                          'sabzi',           'bengali',      'vegetarian',     'mild',   '{more_fibre,lighter_overall}'),
  ('Begun bhaja',         '{Baingan bhaja,Brinjal fry}',             'side',            'bengali',      'vegan',          'mild',   '{}'),
  ('Musur dal',           '{Masoor dal,Bengali masoor dal,Lal dal}', 'dal',             'bengali',      'vegan',          'mild',   '{more_protein,less_oil,lighter_overall}'),
  ('Luchi',               '{Bengali luchi}',                         'roti',            'bengali',      'vegetarian',     'mild',   '{}'),
  ('Chingri malai curry', '{Prawn malai curry,Chingri malaikari}',   'non_veg_curry',   'bengali',      'non_vegetarian', 'mild',   '{more_protein}'),
  ('Kosha mangsho',       '{Kosha mangso,Bengali mutton curry}',     'non_veg_curry',   'bengali',      'non_vegetarian', 'spicy',  '{more_protein}'),
  ('Ghugni',              '{Ghughni,Matar ghugni}',                  'dal',             'bengali',      'vegan',          'medium', '{more_protein,more_fibre}'),
  -- Hyderabadi / Deccan
  ('Mirchi ka salan',     '{Mirchi salan}',                          'sabzi',           'hyderabadi_deccan','vegan',      'spicy',  '{}'),
  ('Khatti dal',          '{Hyderabadi khatti dal,Tomato pappu,Pappu}','dal',           'hyderabadi_deccan','vegan',      'medium', '{more_protein}'),
  ('Dalcha',              '{Lauki dalcha,Hyderabadi dalcha}',        'dal',             'hyderabadi_deccan','vegan',      'medium', '{more_protein,more_fibre}'),
  ('Bagara rice',         '{Bagara khana,Bagara annam}',             'rice',            'hyderabadi_deccan','vegetarian', 'mild',   '{}'),
  ('Veg dum biryani',     '{Veg biryani,Vegetable biryani,Hyderabadi veg biryani}','standalone_main','hyderabadi_deccan','vegetarian','medium','{}'),
  ('Haleem',              '{Hyderabadi haleem,Mutton haleem}',       'standalone_main', 'hyderabadi_deccan','non_vegetarian','medium','{more_protein,more_fibre}'),
  ('Chicken 65',          '{Chicken sixty five}',                    'non_veg_curry',   'hyderabadi_deccan','non_vegetarian','spicy', '{more_protein}'),
  ('Gongura mutton',      '{Gongura mamsam,Gongura maans}',          'non_veg_curry',   'hyderabadi_deccan','non_vegetarian','spicy', '{more_protein}'),
  ('Burani raita',        '{Hyderabadi raita,Garlic raita}',         'side',            'hyderabadi_deccan','vegetarian', 'mild',   '{less_oil,lighter_overall}'),
  -- Indo-Chinese (#088)
  ('Veg hakka noodles',   '{Hakka noodles,Veg noodles,Chowmein}',    'standalone_main', 'indo_chinese', 'vegan',          'medium', '{}'),
  ('Schezwan noodles',    '{Szechuan noodles,Schezwan chowmein}',    'standalone_main', 'indo_chinese', 'vegan',          'spicy',  '{}'),
  ('Veg fried rice',      '{Fried rice,Vegetable fried rice}',       'standalone_main', 'indo_chinese', 'vegan',          'mild',   '{}'),
  ('Egg fried rice',      '{Egg rice}',                              'standalone_main', 'indo_chinese', 'eggetarian',     'mild',   '{more_protein}'),
  ('Chicken fried rice',  '{Chicken rice}',                          'standalone_main', 'indo_chinese', 'non_vegetarian', 'mild',   '{more_protein}'),
  ('Veg Manchurian',      '{Manchurian,Veg manchurian gravy}',       'standalone_main', 'indo_chinese', 'vegan',          'medium', '{}'),
  ('Gobi Manchurian',     '{Gobi manchurian dry,Cauliflower manchurian}','standalone_main','indo_chinese','vegan',        'spicy',  '{}'),
  ('Chilli paneer',       '{Paneer chilli,Chilli paneer dry}',       'standalone_main', 'indo_chinese', 'vegetarian',     'spicy',  '{more_protein}'),
  ('Chilli chicken',      '{Chicken chilli,Chilli chicken dry}',     'standalone_main', 'indo_chinese', 'non_vegetarian', 'spicy',  '{more_protein}'),
  ('Hot and sour soup',   '{Hot n sour soup,Veg hot and sour soup}', 'side',            'indo_chinese', 'vegan',          'spicy',  '{less_oil,lighter_overall}'),
  -- Italian / Continental (#088)
  ('Red sauce pasta',     '{Arrabbiata pasta,Penne arrabbiata,Tomato pasta}','standalone_main','italian_continental','vegan','medium','{}'),
  ('White sauce pasta',   '{Alfredo pasta,Bechamel pasta,Creamy pasta}','standalone_main','italian_continental','vegetarian','mild', '{}'),
  ('Mac and cheese',      '{Macaroni and cheese,Mac n cheese,Cheese macaroni}','standalone_main','italian_continental','vegetarian','mild','{}'),
  ('Margherita pizza',    '{Pizza,Cheese pizza,Margarita pizza}',    'standalone_main', 'italian_continental','vegetarian','mild',  '{}'),
  ('Veg au gratin',       '{Vegetable au gratin,Baked vegetables}',  'standalone_main', 'italian_continental','vegetarian','mild',  '{}'),
  ('Veg grilled sandwich','{Grilled sandwich,Veg sandwich,Cheese sandwich}','standalone_main','italian_continental','vegetarian','mild','{}'),
  ('Cheese omelette',     '{Omelette,Omelet,Cheese omelet}',         'standalone_main', 'italian_continental','eggetarian','mild',  '{more_protein}'),
  ('French toast',        '{Eggy bread}',                            'standalone_main', 'italian_continental','eggetarian','mild',  '{}'),
  ('Garlic bread',        '{Cheesy garlic bread,Garlic toast}',      'side',            'italian_continental','vegetarian','mild',  '{}'),
  ('Grilled chicken',     '{Grilled chicken with veggies,Chicken steak}','standalone_main','italian_continental','non_vegetarian','mild','{more_protein,less_oil,lighter_overall}');

-- ---------------------------------------------------------------------------
-- 6. Ingredient lists for the new dishes, for a household of 4, in each
-- ingredient's household unit. Staged first so a misspelt dish or
-- ingredient name stops the migration instead of being silently skipped.
-- ---------------------------------------------------------------------------
create temp table new_recipe_lines (recipe_name text, ingredient_name text, qty numeric);
insert into new_recipe_lines values
  -- North Indian
  ('Matar paneer','Paneer',1),('Matar paneer','Green peas',1),('Matar paneer','Onion',2),('Matar paneer','Tomato',3),
  ('Matar paneer','Ginger',1),('Matar paneer','Garlic',4),('Matar paneer','Green chilli',1),('Matar paneer','Cooking oil',3),
  ('Matar paneer','Cumin seeds',1),('Matar paneer','Turmeric powder',0.5),('Matar paneer','Red chilli powder',1),
  ('Matar paneer','Coriander powder',1),('Matar paneer','Garam masala',0.5),('Matar paneer','Coriander leaves',0.25),

  ('Moong dal','Moong dal',1),('Moong dal','Tomato',1),('Moong dal','Ginger',1),('Moong dal','Green chilli',1),
  ('Moong dal','Cooking oil',1),('Moong dal','Cumin seeds',1),('Moong dal','Hing',1),('Moong dal','Turmeric powder',0.5),
  ('Moong dal','Coriander leaves',0.25),

  ('Khichdi','Rice',1),('Khichdi','Moong dal',0.5),('Khichdi','Ghee',2),('Khichdi','Cumin seeds',1),('Khichdi','Hing',1),
  ('Khichdi','Turmeric powder',0.5),('Khichdi','Ginger',1),('Khichdi','Green chilli',1),

  ('Besan chilla','Besan',2),('Besan chilla','Onion',1),('Besan chilla','Tomato',1),('Besan chilla','Green chilli',2),
  ('Besan chilla','Coriander leaves',0.25),('Besan chilla','Ajwain',0.5),('Besan chilla','Turmeric powder',0.5),
  ('Besan chilla','Red chilli powder',0.5),('Besan chilla','Cooking oil',2),

  ('Egg bhurji','Eggs',8),('Egg bhurji','Onion',2),('Egg bhurji','Tomato',2),('Egg bhurji','Green chilli',2),
  ('Egg bhurji','Butter',2),('Egg bhurji','Turmeric powder',0.5),('Egg bhurji','Red chilli powder',0.5),
  ('Egg bhurji','Garam masala',0.5),('Egg bhurji','Coriander leaves',0.25),

  ('Lauki ki sabzi','Bottle gourd (lauki)',1),('Lauki ki sabzi','Tomato',1),('Lauki ki sabzi','Green chilli',1),
  ('Lauki ki sabzi','Cooking oil',1),('Lauki ki sabzi','Cumin seeds',1),('Lauki ki sabzi','Hing',1),
  ('Lauki ki sabzi','Turmeric powder',0.5),('Lauki ki sabzi','Coriander powder',1),('Lauki ki sabzi','Coriander leaves',0.25),

  -- Punjabi
  ('Kadhi pakora','Curd',2),('Kadhi pakora','Besan',1),('Kadhi pakora','Onion',2),('Kadhi pakora','Ginger',1),
  ('Kadhi pakora','Green chilli',2),('Kadhi pakora','Cooking oil',4),('Kadhi pakora','Methi seeds',0.5),
  ('Kadhi pakora','Cumin seeds',1),('Kadhi pakora','Turmeric powder',0.5),('Kadhi pakora','Red chilli powder',1),
  ('Kadhi pakora','Dried red chilli',2),('Kadhi pakora','Hing',1),

  ('Sarson ka saag','Mustard greens (sarson)',2),('Sarson ka saag','Spinach',1),('Sarson ka saag','Makki ka atta',0.25),
  ('Sarson ka saag','Onion',1),('Sarson ka saag','Ginger',2),('Sarson ka saag','Garlic',6),('Sarson ka saag','Green chilli',3),
  ('Sarson ka saag','Ghee',3),('Sarson ka saag','Butter',2),

  ('Makki di roti','Makki ka atta',3),

  ('Butter chicken','Chicken',1),('Butter chicken','Curd',0.5),('Butter chicken','Tomato',5),('Butter chicken','Butter',4),
  ('Butter chicken','Fresh cream',3),('Butter chicken','Cashews',2),('Butter chicken','Ginger',2),('Butter chicken','Garlic',8),
  ('Butter chicken','Red chilli powder',1.5),('Butter chicken','Garam masala',1),('Butter chicken','Kasuri methi',1),

  ('Bhature','Maida',3),('Bhature','Curd',0.5),('Bhature','Sugar',1),('Bhature','Cooking oil',8),

  -- South Indian
  ('Idli','Rice',2),('Idli','Urad dal',0.5),('Idli','Methi seeds',0.5),

  ('Dosa','Rice',2),('Dosa','Urad dal',0.5),('Dosa','Methi seeds',0.5),('Dosa','Cooking oil',3),

  ('Masala dosa','Rice',2),('Masala dosa','Urad dal',0.5),('Masala dosa','Methi seeds',0.5),('Masala dosa','Potato',4),
  ('Masala dosa','Onion',2),('Masala dosa','Green chilli',2),('Masala dosa','Mustard seeds',1),('Masala dosa','Curry leaves',2),
  ('Masala dosa','Turmeric powder',0.5),('Masala dosa','Cooking oil',4),

  ('Upma','Rava (sooji)',2),('Upma','Onion',1),('Upma','Green chilli',2),('Upma','Ginger',1),('Upma','Mustard seeds',1),
  ('Upma','Curry leaves',2),('Upma','Cashews',1),('Upma','Green peas',0.25),('Upma','Cooking oil',3),

  ('Rasam','Toor dal',0.25),('Rasam','Tomato',2),('Rasam','Tamarind',1),('Rasam','Rasam powder',1),('Rasam','Garlic',4),
  ('Rasam','Black pepper',1),('Rasam','Cumin seeds',1),('Rasam','Mustard seeds',1),('Rasam','Curry leaves',2),
  ('Rasam','Hing',1),('Rasam','Ghee',1),('Rasam','Coriander leaves',0.25),

  ('Coconut chutney','Grated coconut',1),('Coconut chutney','Green chilli',2),('Coconut chutney','Ginger',1),
  ('Coconut chutney','Mustard seeds',1),('Coconut chutney','Curry leaves',1),('Coconut chutney','Dried red chilli',1),
  ('Coconut chutney','Cooking oil',1),

  ('Beans poriyal','French beans',2),('Beans poriyal','Grated coconut',0.25),('Beans poriyal','Mustard seeds',1),
  ('Beans poriyal','Curry leaves',1),('Beans poriyal','Green chilli',1),('Beans poriyal','Dried red chilli',1),
  ('Beans poriyal','Hing',1),('Beans poriyal','Cooking oil',1),

  ('Bisi bele bath','Rice',1),('Bisi bele bath','Toor dal',0.75),('Bisi bele bath','Carrot',1),('Bisi bele bath','French beans',0.5),
  ('Bisi bele bath','Green peas',0.5),('Bisi bele bath','Tamarind',1),('Bisi bele bath','Sambar powder',2),
  ('Bisi bele bath','Ghee',3),('Bisi bele bath','Cashews',2),('Bisi bele bath','Curry leaves',2),
  ('Bisi bele bath','Mustard seeds',1),('Bisi bele bath','Jaggery',0.5),

  ('Chicken chettinad','Chicken',1),('Chicken chettinad','Onion',2),('Chicken chettinad','Tomato',2),('Chicken chettinad','Ginger',2),
  ('Chicken chettinad','Garlic',8),('Chicken chettinad','Grated coconut',0.25),('Chicken chettinad','Black pepper',2),
  ('Chicken chettinad','Saunf',1),('Chicken chettinad','Dried red chilli',6),('Chicken chettinad','Coriander powder',2),
  ('Chicken chettinad','Curry leaves',2),('Chicken chettinad','Turmeric powder',0.5),('Chicken chettinad','Cooking oil',4),

  -- Gujarati
  ('Gujarati dal','Toor dal',1),('Gujarati dal','Tomato',1),('Gujarati dal','Jaggery',2),('Gujarati dal','Kokum',3),
  ('Gujarati dal','Peanuts',2),('Gujarati dal','Ginger',1),('Gujarati dal','Green chilli',2),('Gujarati dal','Mustard seeds',1),
  ('Gujarati dal','Cumin seeds',0.5),('Gujarati dal','Curry leaves',1),('Gujarati dal','Hing',1),
  ('Gujarati dal','Turmeric powder',0.5),('Gujarati dal','Ghee',1),

  ('Undhiyu','Surti papdi',1),('Undhiyu','Purple yam (kand)',1),('Undhiyu','Sweet potato',1),('Undhiyu','Small brinjal',1),
  ('Undhiyu','Potato',2),('Undhiyu','Methi leaves',1),('Undhiyu','Besan',0.5),('Undhiyu','Grated coconut',0.5),
  ('Undhiyu','Ginger',1),('Undhiyu','Green chilli',3),('Undhiyu','Garlic',4),('Undhiyu','Cooking oil',5),
  ('Undhiyu','Ajwain',0.5),('Undhiyu','Coriander leaves',0.5),('Undhiyu','Sugar',1),

  ('Sev tameta nu shaak','Tomato',5),('Sev tameta nu shaak','Sev',1),('Sev tameta nu shaak','Jaggery',1),
  ('Sev tameta nu shaak','Mustard seeds',1),('Sev tameta nu shaak','Cumin seeds',0.5),('Sev tameta nu shaak','Hing',1),
  ('Sev tameta nu shaak','Turmeric powder',0.5),('Sev tameta nu shaak','Red chilli powder',1),
  ('Sev tameta nu shaak','Coriander powder',1),('Sev tameta nu shaak','Cooking oil',2),('Sev tameta nu shaak','Coriander leaves',0.25),

  ('Tindora nu shaak','Tindora',2),('Tindora nu shaak','Mustard seeds',1),('Tindora nu shaak','Hing',1),
  ('Tindora nu shaak','Turmeric powder',0.5),('Tindora nu shaak','Red chilli powder',0.5),
  ('Tindora nu shaak','Coriander powder',1),('Tindora nu shaak','Cooking oil',2),

  ('Khaman dhokla','Besan',2),('Khaman dhokla','Lemon',1),('Khaman dhokla','Sugar',2),('Khaman dhokla','Ginger',1),
  ('Khaman dhokla','Green chilli',3),('Khaman dhokla','Mustard seeds',1),('Khaman dhokla','Sesame seeds',1),
  ('Khaman dhokla','Curry leaves',1),('Khaman dhokla','Hing',1),('Khaman dhokla','Turmeric powder',0.5),
  ('Khaman dhokla','Cooking oil',2),('Khaman dhokla','Coriander leaves',0.25),('Khaman dhokla','Grated coconut',0.25),

  ('Handvo','Rice',1),('Handvo','Chana dal',0.5),('Handvo','Toor dal',0.25),('Handvo','Curd',1),
  ('Handvo','Bottle gourd (lauki)',0.5),('Handvo','Ginger',1),('Handvo','Green chilli',2),('Handvo','Sesame seeds',1),
  ('Handvo','Mustard seeds',1),('Handvo','Hing',1),('Handvo','Turmeric powder',0.5),('Handvo','Sugar',1),('Handvo','Cooking oil',3),

  ('Dal dhokli','Toor dal',1),('Dal dhokli','Atta',1),('Dal dhokli','Peanuts',2),('Dal dhokli','Jaggery',2),
  ('Dal dhokli','Kokum',3),('Dal dhokli','Tomato',1),('Dal dhokli','Ginger',1),('Dal dhokli','Green chilli',2),
  ('Dal dhokli','Ghee',2),('Dal dhokli','Mustard seeds',1),('Dal dhokli','Cumin seeds',0.5),('Dal dhokli','Hing',1),
  ('Dal dhokli','Turmeric powder',1),('Dal dhokli','Red chilli powder',1),('Dal dhokli','Ajwain',0.5),

  ('Gujarati bhakri','Atta',3),('Gujarati bhakri','Cooking oil',3),

  ('Masala chaas','Curd',2),('Masala chaas','Cumin seeds',1),('Masala chaas','Mint leaves',0.25),
  ('Masala chaas','Coriander leaves',0.25),('Masala chaas','Ginger',1),('Masala chaas','Green chilli',1),

  -- Rajasthani
  ('Dal baati churma','Atta',4),('Dal baati churma','Ghee',10),('Dal baati churma','Sugar',4),('Dal baati churma','Toor dal',0.5),
  ('Dal baati churma','Chana dal',0.25),('Dal baati churma','Moong dal',0.25),('Dal baati churma','Tomato',2),
  ('Dal baati churma','Ginger',1),('Dal baati churma','Green chilli',2),('Dal baati churma','Cumin seeds',1),
  ('Dal baati churma','Hing',1),('Dal baati churma','Turmeric powder',0.5),('Dal baati churma','Red chilli powder',1),
  ('Dal baati churma','Ajwain',1),

  ('Panchmel dal','Toor dal',0.25),('Panchmel dal','Chana dal',0.25),('Panchmel dal','Urad dal',0.25),
  ('Panchmel dal','Moong dal',0.25),('Panchmel dal','Masoor dal',0.25),('Panchmel dal','Tomato',1),('Panchmel dal','Ginger',1),
  ('Panchmel dal','Green chilli',2),('Panchmel dal','Ghee',2),('Panchmel dal','Cumin seeds',1),('Panchmel dal','Hing',1),
  ('Panchmel dal','Turmeric powder',0.5),('Panchmel dal','Red chilli powder',1),('Panchmel dal','Garam masala',0.5),

  ('Rajasthani kadhi','Curd',2),('Rajasthani kadhi','Besan',0.25),('Rajasthani kadhi','Ghee',1),
  ('Rajasthani kadhi','Methi seeds',0.5),('Rajasthani kadhi','Cumin seeds',1),('Rajasthani kadhi','Dried red chilli',2),
  ('Rajasthani kadhi','Hing',1),('Rajasthani kadhi','Turmeric powder',0.5),('Rajasthani kadhi','Red chilli powder',0.5),

  ('Ker sangri','Sangri (dried)',1),('Ker sangri','Ker (dried)',0.5),('Ker sangri','Cooking oil',3),('Ker sangri','Cumin seeds',1),
  ('Ker sangri','Hing',1),('Ker sangri','Red chilli powder',1.5),('Ker sangri','Turmeric powder',0.5),
  ('Ker sangri','Coriander powder',2),('Ker sangri','Amchur powder',1),('Ker sangri','Dried red chilli',2),

  ('Papad ki sabzi','Papad',6),('Papad ki sabzi','Curd',1.5),('Papad ki sabzi','Ghee',1),('Papad ki sabzi','Cumin seeds',1),
  ('Papad ki sabzi','Hing',1),('Papad ki sabzi','Turmeric powder',0.5),('Papad ki sabzi','Red chilli powder',1),
  ('Papad ki sabzi','Coriander powder',1),('Papad ki sabzi','Coriander leaves',0.25),

  ('Missi roti','Besan',1.5),('Missi roti','Atta',1.5),('Missi roti','Onion',1),('Missi roti','Green chilli',2),
  ('Missi roti','Ajwain',0.5),('Missi roti','Kasuri methi',1),('Missi roti','Coriander leaves',0.25),('Missi roti','Cooking oil',2),

  ('Bajre ki khichdi','Whole bajra',1),('Bajre ki khichdi','Moong dal',0.5),('Bajre ki khichdi','Ghee',2),
  ('Bajre ki khichdi','Cumin seeds',1),('Bajre ki khichdi','Hing',1),('Bajre ki khichdi','Turmeric powder',0.5),

  ('Gatte ka pulao','Basmati rice',2),('Gatte ka pulao','Besan',1),('Gatte ka pulao','Curd',0.5),('Gatte ka pulao','Ghee',3),
  ('Gatte ka pulao','Cumin seeds',1),('Gatte ka pulao','Whole garam masala',1),('Gatte ka pulao','Red chilli powder',1),
  ('Gatte ka pulao','Turmeric powder',0.5),('Gatte ka pulao','Ajwain',0.5),('Gatte ka pulao','Coriander leaves',0.25),

  ('Safed maas','Mutton',1),('Safed maas','Curd',1),('Safed maas','Cashews',4),('Safed maas','Fresh cream',3),
  ('Safed maas','Ghee',4),('Safed maas','Onion',2),('Safed maas','Ginger',2),('Safed maas','Garlic',6),
  ('Safed maas','Whole garam masala',1),('Safed maas','Black pepper',1),('Safed maas','Green chilli',2),

  -- Maharashtrian
  ('Kanda poha','Poha',3),('Kanda poha','Onion',2),('Kanda poha','Potato',1),('Kanda poha','Peanuts',3),
  ('Kanda poha','Green chilli',2),('Kanda poha','Curry leaves',2),('Kanda poha','Mustard seeds',1),
  ('Kanda poha','Turmeric powder',0.5),('Kanda poha','Sugar',1),('Kanda poha','Lemon',1),('Kanda poha','Cooking oil',2),
  ('Kanda poha','Coriander leaves',0.25),('Kanda poha','Grated coconut',0.25),

  ('Misal pav','Matki (moth beans)',1),('Misal pav','Onion',2),('Misal pav','Tomato',2),('Misal pav','Ginger',1),
  ('Misal pav','Garlic',6),('Misal pav','Grated coconut',0.25),('Misal pav','Goda masala',1),
  ('Misal pav','Red chilli powder',1.5),('Misal pav','Turmeric powder',0.5),('Misal pav','Cooking oil',4),
  ('Misal pav','Farsan',1),('Misal pav','Pav',8),('Misal pav','Lemon',1),('Misal pav','Coriander leaves',0.25),

  ('Pav bhaji','Potato',4),('Pav bhaji','Cauliflower',0.25),('Pav bhaji','Green peas',0.5),('Pav bhaji','Capsicum',1),
  ('Pav bhaji','Onion',2),('Pav bhaji','Tomato',4),('Pav bhaji','Ginger',1),('Pav bhaji','Garlic',6),('Pav bhaji','Butter',6),
  ('Pav bhaji','Pav bhaji masala',2),('Pav bhaji','Red chilli powder',1),('Pav bhaji','Lemon',1),
  ('Pav bhaji','Coriander leaves',0.25),('Pav bhaji','Pav',8),

  ('Sabudana khichdi','Sabudana',2),('Sabudana khichdi','Peanuts',6),('Sabudana khichdi','Potato',1),
  ('Sabudana khichdi','Green chilli',3),('Sabudana khichdi','Cumin seeds',1),('Sabudana khichdi','Ghee',2),
  ('Sabudana khichdi','Sugar',0.5),('Sabudana khichdi','Lemon',1),('Sabudana khichdi','Coriander leaves',0.25),

  ('Pithla','Besan',1),('Pithla','Onion',1),('Pithla','Garlic',5),('Pithla','Green chilli',3),('Pithla','Mustard seeds',1),
  ('Pithla','Cumin seeds',1),('Pithla','Hing',1),('Pithla','Turmeric powder',0.5),('Pithla','Curry leaves',1),
  ('Pithla','Cooking oil',2),('Pithla','Coriander leaves',0.25),

  ('Amti','Toor dal',1),('Amti','Kokum',3),('Amti','Jaggery',1),('Amti','Goda masala',1),('Amti','Mustard seeds',1),
  ('Amti','Cumin seeds',0.5),('Amti','Hing',1),('Amti','Curry leaves',2),('Amti','Turmeric powder',0.5),
  ('Amti','Red chilli powder',0.5),('Amti','Cooking oil',1),('Amti','Coriander leaves',0.25),

  ('Bharli vangi','Small brinjal',2),('Bharli vangi','Peanuts',3),('Bharli vangi','Grated coconut',0.5),
  ('Bharli vangi','Sesame seeds',1),('Bharli vangi','Onion',1),('Bharli vangi','Garlic',4),('Bharli vangi','Goda masala',1),
  ('Bharli vangi','Red chilli powder',1),('Bharli vangi','Jaggery',1),('Bharli vangi','Tamarind',1),
  ('Bharli vangi','Cooking oil',3),('Bharli vangi','Coriander leaves',0.25),

  ('Kakdi koshimbir','Cucumber',2),('Kakdi koshimbir','Peanuts',3),('Kakdi koshimbir','Curd',0.5),
  ('Kakdi koshimbir','Green chilli',1),('Kakdi koshimbir','Lemon',0.5),('Kakdi koshimbir','Sugar',0.5),
  ('Kakdi koshimbir','Coriander leaves',0.25),('Kakdi koshimbir','Mustard seeds',0.5),('Kakdi koshimbir','Cooking oil',0.5),

  ('Kolhapuri chicken','Chicken',1),('Kolhapuri chicken','Onion',3),('Kolhapuri chicken','Tomato',1),
  ('Kolhapuri chicken','Ginger',2),('Kolhapuri chicken','Garlic',8),('Kolhapuri chicken','Grated coconut',0.5),
  ('Kolhapuri chicken','Sesame seeds',1),('Kolhapuri chicken','Dried red chilli',8),('Kolhapuri chicken','Red chilli powder',1),
  ('Kolhapuri chicken','Whole garam masala',1),('Kolhapuri chicken','Cooking oil',4),('Kolhapuri chicken','Coriander leaves',0.25),

  -- Bengali
  ('Aloo posto','Potato',4),('Aloo posto','Poppy seeds',4),('Aloo posto','Green chilli',3),('Aloo posto','Mustard oil',3),
  ('Aloo posto','Panch phoron',0.5),

  ('Shukto','Bitter gourd',1),('Shukto','Raw banana',1),('Shukto','Sweet potato',1),('Shukto','Drumstick',2),
  ('Shukto','Small brinjal',0.5),('Shukto','Milk',0.5),('Shukto','Mustard seeds',2),('Shukto','Poppy seeds',1),
  ('Shukto','Ginger',1),('Shukto','Ghee',1),('Shukto','Panch phoron',1),('Shukto','Mustard oil',2),('Shukto','Sugar',1),

  ('Begun bhaja','Brinjal (large)',1),('Begun bhaja','Mustard oil',4),('Begun bhaja','Turmeric powder',0.5),
  ('Begun bhaja','Red chilli powder',0.5),('Begun bhaja','Sugar',0.5),

  ('Musur dal','Masoor dal',1),('Musur dal','Onion',1),('Musur dal','Green chilli',2),('Musur dal','Tomato',1),
  ('Musur dal','Panch phoron',1),('Musur dal','Turmeric powder',0.5),('Musur dal','Mustard oil',1),('Musur dal','Coriander leaves',0.25),

  ('Luchi','Maida',3),('Luchi','Ghee',1),('Luchi','Cooking oil',8),

  ('Chingri malai curry','Prawns',0.5),('Chingri malai curry','Coconut milk',1.5),('Chingri malai curry','Onion',2),
  ('Chingri malai curry','Ginger',1),('Chingri malai curry','Garlic',3),('Chingri malai curry','Green chilli',3),
  ('Chingri malai curry','Ghee',2),('Chingri malai curry','Mustard oil',2),('Chingri malai curry','Whole garam masala',1),
  ('Chingri malai curry','Turmeric powder',0.5),('Chingri malai curry','Sugar',0.5),('Chingri malai curry','Bay leaf',1),

  ('Kosha mangsho','Mutton',1),('Kosha mangsho','Curd',1),('Kosha mangsho','Onion',4),('Kosha mangsho','Ginger',2),
  ('Kosha mangsho','Garlic',8),('Kosha mangsho','Potato',2),('Kosha mangsho','Mustard oil',5),
  ('Kosha mangsho','Whole garam masala',1),('Kosha mangsho','Red chilli powder',1.5),('Kosha mangsho','Turmeric powder',1),
  ('Kosha mangsho','Sugar',1),('Kosha mangsho','Bay leaf',2),

  ('Ghugni','Dried peas (vatana)',1.5),('Ghugni','Potato',1),('Ghugni','Onion',1),('Ghugni','Tomato',1),('Ghugni','Ginger',1),
  ('Ghugni','Green chilli',2),('Ghugni','Mustard oil',2),('Ghugni','Cumin seeds',1),('Ghugni','Turmeric powder',0.5),
  ('Ghugni','Red chilli powder',1),('Ghugni','Coriander leaves',0.25),('Ghugni','Tamarind',1),

  -- Hyderabadi / Deccan
  ('Mirchi ka salan','Large green chilli (bhavnagri)',8),('Mirchi ka salan','Peanuts',3),('Mirchi ka salan','Sesame seeds',2),
  ('Mirchi ka salan','Grated coconut',0.25),('Mirchi ka salan','Tamarind',2),('Mirchi ka salan','Onion',1),
  ('Mirchi ka salan','Ginger',1),('Mirchi ka salan','Garlic',4),('Mirchi ka salan','Cumin seeds',1),
  ('Mirchi ka salan','Curry leaves',1),('Mirchi ka salan','Turmeric powder',0.5),('Mirchi ka salan','Red chilli powder',1),
  ('Mirchi ka salan','Cooking oil',4),('Mirchi ka salan','Jaggery',0.5),

  ('Khatti dal','Toor dal',1),('Khatti dal','Tamarind',1),('Khatti dal','Tomato',2),('Khatti dal','Green chilli',3),
  ('Khatti dal','Garlic',5),('Khatti dal','Cumin seeds',1),('Khatti dal','Mustard seeds',1),('Khatti dal','Dried red chilli',2),
  ('Khatti dal','Curry leaves',2),('Khatti dal','Turmeric powder',0.5),('Khatti dal','Red chilli powder',0.5),
  ('Khatti dal','Cooking oil',2),('Khatti dal','Coriander leaves',0.25),

  ('Dalcha','Chana dal',1),('Dalcha','Bottle gourd (lauki)',0.5),('Dalcha','Tamarind',1),('Dalcha','Tomato',1),
  ('Dalcha','Onion',1),('Dalcha','Ginger',1),('Dalcha','Garlic',4),('Dalcha','Green chilli',2),('Dalcha','Turmeric powder',0.5),
  ('Dalcha','Red chilli powder',1),('Dalcha','Garam masala',0.5),('Dalcha','Curry leaves',1),('Dalcha','Cooking oil',2),
  ('Dalcha','Mint leaves',0.25),

  ('Bagara rice','Basmati rice',2),('Bagara rice','Onion',1),('Bagara rice','Ginger',1),('Bagara rice','Garlic',3),
  ('Bagara rice','Green chilli',2),('Bagara rice','Mint leaves',0.25),('Bagara rice','Whole garam masala',1),
  ('Bagara rice','Ghee',2),('Bagara rice','Cooking oil',1),

  ('Veg dum biryani','Basmati rice',2.5),('Veg dum biryani','Carrot',2),('Veg dum biryani','French beans',0.5),
  ('Veg dum biryani','Green peas',0.5),('Veg dum biryani','Cauliflower',0.25),('Veg dum biryani','Potato',1),
  ('Veg dum biryani','Curd',1),('Veg dum biryani','Onion',3),('Veg dum biryani','Ginger',1),('Veg dum biryani','Garlic',5),
  ('Veg dum biryani','Green chilli',3),('Veg dum biryani','Mint leaves',0.5),('Veg dum biryani','Coriander leaves',0.25),
  ('Veg dum biryani','Biryani masala',2),('Veg dum biryani','Ghee',4),('Veg dum biryani','Lemon',1),
  ('Veg dum biryani','Whole garam masala',1),

  ('Haleem','Mutton',1),('Haleem','Broken wheat (dalia)',1),('Haleem','Chana dal',0.25),('Haleem','Moong dal',0.25),
  ('Haleem','Masoor dal',0.25),('Haleem','Urad dal',0.25),('Haleem','Onion',3),('Haleem','Ginger',2),('Haleem','Garlic',8),
  ('Haleem','Green chilli',4),('Haleem','Ghee',6),('Haleem','Garam masala',1),('Haleem','Mint leaves',0.5),
  ('Haleem','Cashews',2),('Haleem','Lemon',1),('Haleem','Whole garam masala',1),

  ('Chicken 65','Chicken',1),('Chicken 65','Curd',0.5),('Chicken 65','Cornflour',3),('Chicken 65','Ginger',2),
  ('Chicken 65','Garlic',8),('Chicken 65','Green chilli',4),('Chicken 65','Curry leaves',3),('Chicken 65','Red chilli powder',1.5),
  ('Chicken 65','Lemon',1),('Chicken 65','Eggs',1),('Chicken 65','Cooking oil',12),

  ('Gongura mutton','Mutton',1),('Gongura mutton','Gongura leaves',2),('Gongura mutton','Onion',3),('Gongura mutton','Ginger',2),
  ('Gongura mutton','Garlic',8),('Gongura mutton','Green chilli',5),('Gongura mutton','Red chilli powder',1.5),
  ('Gongura mutton','Coriander powder',2),('Gongura mutton','Garam masala',1),('Gongura mutton','Turmeric powder',0.5),
  ('Gongura mutton','Cooking oil',5),('Gongura mutton','Dried red chilli',4),('Gongura mutton','Methi seeds',0.5),

  ('Burani raita','Curd',2),('Burani raita','Garlic',4),('Burani raita','Cumin seeds',1),('Burani raita','Red chilli powder',0.25),
  ('Burani raita','Ghee',0.5),('Burani raita','Coriander leaves',0.25),

  -- Indo-Chinese
  ('Veg hakka noodles','Hakka noodles',2),('Veg hakka noodles','Cabbage',0.25),('Veg hakka noodles','Carrot',1),
  ('Veg hakka noodles','Capsicum',1),('Veg hakka noodles','Spring onion',0.5),('Veg hakka noodles','Garlic',6),
  ('Veg hakka noodles','Green chilli',2),('Veg hakka noodles','Soy sauce',2),('Veg hakka noodles','Vinegar',1),
  ('Veg hakka noodles','Red chilli sauce',1),('Veg hakka noodles','Black pepper',0.5),('Veg hakka noodles','Cooking oil',3),

  ('Schezwan noodles','Hakka noodles',2),('Schezwan noodles','Cabbage',0.25),('Schezwan noodles','Carrot',1),
  ('Schezwan noodles','Capsicum',1),('Schezwan noodles','Spring onion',0.5),('Schezwan noodles','Garlic',6),
  ('Schezwan noodles','Schezwan sauce',3),('Schezwan noodles','Soy sauce',1),('Schezwan noodles','Vinegar',1),
  ('Schezwan noodles','Cooking oil',3),

  ('Veg fried rice','Basmati rice',2),('Veg fried rice','Carrot',1),('Veg fried rice','French beans',0.5),
  ('Veg fried rice','Cabbage',0.25),('Veg fried rice','Capsicum',1),('Veg fried rice','Spring onion',0.5),
  ('Veg fried rice','Garlic',6),('Veg fried rice','Soy sauce',2),('Veg fried rice','Vinegar',1),
  ('Veg fried rice','Black pepper',0.5),('Veg fried rice','Cooking oil',3),

  ('Egg fried rice','Basmati rice',2),('Egg fried rice','Eggs',4),('Egg fried rice','Carrot',1),
  ('Egg fried rice','Spring onion',0.5),('Egg fried rice','Garlic',6),('Egg fried rice','Soy sauce',2),
  ('Egg fried rice','Vinegar',1),('Egg fried rice','Black pepper',0.5),('Egg fried rice','Cooking oil',3),

  ('Chicken fried rice','Basmati rice',2),('Chicken fried rice','Chicken',0.5),('Chicken fried rice','Eggs',2),
  ('Chicken fried rice','Carrot',1),('Chicken fried rice','Spring onion',0.5),('Chicken fried rice','Garlic',6),
  ('Chicken fried rice','Soy sauce',2),('Chicken fried rice','Vinegar',1),('Chicken fried rice','Black pepper',0.5),
  ('Chicken fried rice','Cooking oil',3),

  ('Veg Manchurian','Cabbage',0.5),('Veg Manchurian','Carrot',2),('Veg Manchurian','Maida',0.5),('Veg Manchurian','Cornflour',4),
  ('Veg Manchurian','Onion',1),('Veg Manchurian','Capsicum',1),('Veg Manchurian','Spring onion',0.5),('Veg Manchurian','Garlic',8),
  ('Veg Manchurian','Ginger',1),('Veg Manchurian','Green chilli',3),('Veg Manchurian','Soy sauce',2),
  ('Veg Manchurian','Red chilli sauce',1),('Veg Manchurian','Tomato ketchup',1),('Veg Manchurian','Vinegar',1),
  ('Veg Manchurian','Cooking oil',10),

  ('Gobi Manchurian','Cauliflower',1),('Gobi Manchurian','Maida',0.5),('Gobi Manchurian','Cornflour',4),
  ('Gobi Manchurian','Onion',1),('Gobi Manchurian','Capsicum',1),('Gobi Manchurian','Spring onion',0.5),
  ('Gobi Manchurian','Garlic',8),('Gobi Manchurian','Ginger',1),('Gobi Manchurian','Green chilli',3),
  ('Gobi Manchurian','Soy sauce',2),('Gobi Manchurian','Red chilli sauce',2),('Gobi Manchurian','Tomato ketchup',1),
  ('Gobi Manchurian','Cooking oil',10),

  ('Chilli paneer','Paneer',2),('Chilli paneer','Cornflour',3),('Chilli paneer','Maida',0.25),('Chilli paneer','Capsicum',2),
  ('Chilli paneer','Onion',2),('Chilli paneer','Spring onion',0.5),('Chilli paneer','Garlic',8),('Chilli paneer','Ginger',1),
  ('Chilli paneer','Green chilli',4),('Chilli paneer','Soy sauce',2),('Chilli paneer','Red chilli sauce',2),
  ('Chilli paneer','Vinegar',1),('Chilli paneer','Cooking oil',6),

  ('Chilli chicken','Chicken',1),('Chilli chicken','Eggs',1),('Chilli chicken','Cornflour',4),('Chilli chicken','Maida',0.25),
  ('Chilli chicken','Capsicum',2),('Chilli chicken','Onion',2),('Chilli chicken','Spring onion',0.5),('Chilli chicken','Garlic',10),
  ('Chilli chicken','Ginger',1),('Chilli chicken','Green chilli',5),('Chilli chicken','Soy sauce',3),
  ('Chilli chicken','Red chilli sauce',2),('Chilli chicken','Vinegar',1),('Chilli chicken','Cooking oil',8),

  ('Hot and sour soup','Cabbage',0.25),('Hot and sour soup','Carrot',1),('Hot and sour soup','French beans',0.25),
  ('Hot and sour soup','Capsicum',0.5),('Hot and sour soup','Spring onion',0.5),('Hot and sour soup','Garlic',4),
  ('Hot and sour soup','Ginger',1),('Hot and sour soup','Soy sauce',2),('Hot and sour soup','Vinegar',2),
  ('Hot and sour soup','Red chilli sauce',1),('Hot and sour soup','Black pepper',1),('Hot and sour soup','Cornflour',2),
  ('Hot and sour soup','Cooking oil',1),

  -- Italian / Continental
  ('Red sauce pasta','Pasta',0.8),('Red sauce pasta','Tomato',5),('Red sauce pasta','Onion',1),('Red sauce pasta','Garlic',6),
  ('Red sauce pasta','Olive oil',3),('Red sauce pasta','Mixed herbs (oregano)',1),('Red sauce pasta','Chilli flakes',1),
  ('Red sauce pasta','Capsicum',1),('Red sauce pasta','Sugar',0.5),

  ('White sauce pasta','Pasta',0.8),('White sauce pasta','Milk',2),('White sauce pasta','Butter',3),
  ('White sauce pasta','Maida',0.15),('White sauce pasta','Cheese',3),('White sauce pasta','Garlic',4),
  ('White sauce pasta','Capsicum',1),('White sauce pasta','Mixed herbs (oregano)',1),('White sauce pasta','Black pepper',1),
  ('White sauce pasta','Chilli flakes',0.5),

  ('Mac and cheese','Pasta',0.8),('Mac and cheese','Milk',2),('Mac and cheese','Butter',3),('Mac and cheese','Maida',0.15),
  ('Mac and cheese','Cheese',6),('Mac and cheese','Black pepper',0.5),('Mac and cheese','Mixed herbs (oregano)',0.5),

  ('Margherita pizza','Pizza base',2),('Margherita pizza','Tomato',3),('Margherita pizza','Garlic',3),
  ('Margherita pizza','Mozzarella cheese',2),('Margherita pizza','Olive oil',2),('Margherita pizza','Mixed herbs (oregano)',1),
  ('Margherita pizza','Chilli flakes',0.5),

  ('Veg au gratin','Carrot',2),('Veg au gratin','French beans',0.5),('Veg au gratin','Cauliflower',0.25),
  ('Veg au gratin','Green peas',0.5),('Veg au gratin','Milk',2),('Veg au gratin','Butter',3),('Veg au gratin','Maida',0.15),
  ('Veg au gratin','Cheese',4),('Veg au gratin','Mozzarella cheese',1),('Veg au gratin','Black pepper',1),
  ('Veg au gratin','Mixed herbs (oregano)',0.5),

  ('Veg grilled sandwich','Bread',8),('Veg grilled sandwich','Butter',3),('Veg grilled sandwich','Cheese',4),
  ('Veg grilled sandwich','Cucumber',1),('Veg grilled sandwich','Tomato',2),('Veg grilled sandwich','Onion',1),
  ('Veg grilled sandwich','Capsicum',1),('Veg grilled sandwich','Potato',2),('Veg grilled sandwich','Mint leaves',0.25),
  ('Veg grilled sandwich','Coriander leaves',0.25),('Veg grilled sandwich','Green chilli',1),

  ('Cheese omelette','Eggs',8),('Cheese omelette','Cheese',4),('Cheese omelette','Butter',2),('Cheese omelette','Milk',0.25),
  ('Cheese omelette','Black pepper',0.5),('Cheese omelette','Mixed herbs (oregano)',0.5),

  ('French toast','Bread',8),('French toast','Eggs',4),('French toast','Milk',1),('French toast','Sugar',1),('French toast','Butter',3),

  ('Garlic bread','Bread',8),('Garlic bread','Butter',4),('Garlic bread','Garlic',6),('Garlic bread','Mozzarella cheese',1),
  ('Garlic bread','Mixed herbs (oregano)',1),('Garlic bread','Chilli flakes',0.5),

  ('Grilled chicken','Chicken',1),('Grilled chicken','Garlic',6),('Grilled chicken','Lemon',1),('Grilled chicken','Olive oil',3),
  ('Grilled chicken','Black pepper',1),('Grilled chicken','Mixed herbs (oregano)',1),('Grilled chicken','Carrot',2),
  ('Grilled chicken','French beans',0.5),('Grilled chicken','Capsicum',1),('Grilled chicken','Butter',1);

do $$
declare
  missing text;
begin
  select string_agg(distinct format('%s -> %s', l.recipe_name, l.ingredient_name), '; ') into missing
  from new_recipe_lines l
  left join recipe r on r.name = l.recipe_name
  left join ingredient i on i.name = l.ingredient_name
  where r.id is null or i.id is null;
  if missing is not null then
    raise exception 'Unknown dish or ingredient name in the new lines: %', missing;
  end if;
end;
$$;

insert into recipe_ingredient (recipe_id, ingredient_id, quantity, unit)
select r.id, i.id, l.qty, i.household_unit
from new_recipe_lines l
join recipe r on r.name = l.recipe_name
join ingredient i on i.name = l.ingredient_name;

drop table new_recipe_lines;

-- ---------------------------------------------------------------------------
-- 7. Compute every recipe's diet tags from its ingredients, with two safety
-- checks: (a) the computed diet_tier must equal the hand-typed one for ALL
-- recipes; (b) the 34 older dishes' flags must not change.
-- ---------------------------------------------------------------------------
create temp table recipe_tags_before as
  select id, name, diet_tier, jain_friendly, contains_beef, contains_pork,
         contains_egg, contains_onion_garlic
  from recipe;

do $$
declare
  problem text;
begin
  select string_agg(name, ', ') into problem
  from recipe r
  where not exists (select 1 from recipe_ingredient ri where ri.recipe_id = r.id);
  if problem is not null then
    raise exception 'Dishes with no ingredients: %', problem;
  end if;
end;
$$;

select refresh_recipe_diet_facts();

do $$
declare
  problem text;
begin
  select string_agg(format('%s (typed %s, ingredients say %s)', b.name, b.diet_tier, r.diet_tier), '; ')
    into problem
  from recipe r join recipe_tags_before b on b.id = r.id
  where r.diet_tier <> b.diet_tier;
  if problem is not null then
    raise exception 'Diet tier mismatch: %', problem;
  end if;

  select string_agg(o.name, ', ') into problem
  from recipe r join old_recipe_tags o on o.id = r.id
  where (r.jain_friendly, r.contains_beef, r.contains_pork, r.contains_egg, r.contains_onion_garlic)
        is distinct from
        (o.jain_friendly, o.contains_beef, o.contains_pork, o.contains_egg, o.contains_onion_garlic);
  if problem is not null then
    raise exception 'Flags changed for older dishes: %', problem;
  end if;
end;
$$;

drop table recipe_tags_before;
drop table old_recipe_tags;
