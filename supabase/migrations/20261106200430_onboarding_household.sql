-- Phase 5 step 5.1: onboarding foundations (household answers + personal
-- answers + "where did I get to" bookmark), and admin-only household settings.
--
-- Stored values are short fixed codes (e.g. 'north_indian'); the app maps them
-- to the exact wording in CLAUDE.md section 4a (#062, #064-#069, #010/#011).
-- All existing rows had these fields empty when this was written (checked
-- 2026-11-07), so none of the checks below can fail on old data.

-- ---------------------------------------------------------------------------
-- 1. Household-wide answers (#064, #065, #067, #062, Health Mode #010/#011)
-- ---------------------------------------------------------------------------

-- Region (#064): one specific state / union territory (28 + 8).
alter table household add constraint household_region_valid check (region is null or region in (
  'andhra_pradesh','arunachal_pradesh','assam','bihar','chhattisgarh','goa','gujarat',
  'haryana','himachal_pradesh','jharkhand','karnataka','kerala','madhya_pradesh',
  'maharashtra','manipur','meghalaya','mizoram','nagaland','odisha','punjab','rajasthan',
  'sikkim','tamil_nadu','telangana','tripura','uttar_pradesh','uttarakhand','west_bengal',
  'andaman_nicobar','chandigarh','dadra_nagar_haveli_daman_diu','delhi','jammu_kashmir',
  'ladakh','lakshadweep','puducherry'
));

-- Cuisine (#065) is multi-select, so it becomes a list. 'mixed' (the
-- catch-all) can't be combined with a named style.
alter table household alter column cuisine type text[]
  using case when cuisine is null then '{}'::text[] else array[cuisine] end;
alter table household alter column cuisine set default '{}';
alter table household alter column cuisine set not null;
alter table household add constraint household_cuisine_valid check (
  cuisine <@ array['north_indian','south_indian','punjabi','gujarati','bengali',
                   'maharashtrian','rajasthani','hyderabadi_deccan','mixed']::text[]
  and not ('mixed' = any(cuisine) and cardinality(cuisine) > 1)
);

-- Dietary restrictions (#067). An empty list = "No restrictions".
update household set dietary_restrictions = '{}' where dietary_restrictions is null;
alter table household alter column dietary_restrictions set not null;
alter table household add constraint household_dietary_restrictions_valid check (
  dietary_restrictions <@ array['no_beef','no_pork','jain_style','eggless','halal']::text[]
);

-- Shopping frequency (#062): the original schema already restricts both
-- questions to 'daily','few_times_week','weekly','monthly' (= Daily / A few
-- times a week / About once a week / Monthly or less), so nothing to add here.

-- Health Mode (#010/#011): turning it on means picking at least one focus.
update household set health_mode_focus = '{}' where health_mode_focus is null;
alter table household alter column health_mode_focus set not null;
alter table household add constraint household_health_focus_valid check (
  health_mode_focus <@ array['more_protein','less_oil','more_fibre','lower_sodium','lighter_overall']::text[]
  and (not health_mode_enabled or cardinality(health_mode_focus) >= 1)
);
alter table household add constraint household_health_targets_positive check (
  (health_mode_protein_target_g is null or health_mode_protein_target_g > 0)
  and (health_mode_carb_target_g is null or health_mode_carb_target_g > 0)
);

-- ---------------------------------------------------------------------------
-- 2. Personal answers (#066, #068, #069) + onboarding bookmark
-- ---------------------------------------------------------------------------

-- Language is per person (#066). household.language stays in place but is
-- no longer used or editable from the app (open question 4, 2026-11-06).
alter table person add column language text not null default 'english'
  constraint person_language_valid check (language in ('english','hindi','hinglish'));

alter table person add constraint person_diet_type_valid check (
  diet_type is null or diet_type in ('vegetarian','eggetarian','non_vegetarian','vegan','jain'));
alter table person add constraint person_spice_level_valid check (
  spice_level is null or spice_level in ('mild','medium','spicy'));

-- The last onboarding screen this person finished, so the app can resume at
-- the next one. Empty = not started. "Finished onboarding" = finished the
-- last screen of their path (the app works that out), so a screen added later
-- automatically shows up for people who were already past the others.
-- Admin path:  household_basics -> about_you -> cook_meal_times -> shopping
--              -> health_mode -> dishes   (#059)
-- Joiner path: about_you -> dishes
alter table person add column onboarding_step text
  constraint person_onboarding_step_valid check (onboarding_step is null or onboarding_step in
  ('household_basics','about_you','cook_meal_times','shopping','health_mode','dishes'));

grant update (language, onboarding_step) on person to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Household-wide settings are admin-only (#055, #075). Until now any
--    member could change them, and even id / created_by / created_at.
-- ---------------------------------------------------------------------------
drop policy household_update on household;
create policy household_update on household for update to authenticated
  using (id = my_household_id() and i_am_household_admin())
  with check (id = my_household_id() and i_am_household_admin());

revoke update on household from authenticated;
grant update (
  name, region, cuisine, dietary_restrictions,
  perishable_shopping_frequency, staple_shopping_frequency,
  health_mode_enabled, health_mode_focus,
  health_mode_protein_target_g, health_mode_carb_target_g,
  budget_tier, usual_dishes_per_meal, show_storage_tips_after_shopping
) on household to authenticated;
