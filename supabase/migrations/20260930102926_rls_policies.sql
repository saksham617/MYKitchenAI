create or replace function my_person_id()
returns uuid language sql security definer stable set search_path = public
as $$ select id from person where user_id = auth.uid() limit 1; $$;

create or replace function my_household_id()
returns uuid language sql security definer stable set search_path = public
as $$ select household_id from person where user_id = auth.uid() limit 1; $$;

revoke execute on function my_person_id() from anon;
revoke execute on function my_household_id() from anon;

create policy household_select on household for select using (id = my_household_id());
create policy household_update on household for update
  using (id = my_household_id()) with check (id = my_household_id());
create policy household_insert on household for insert with check (auth.uid() is not null);

create policy person_select on person for select using (household_id = my_household_id());
create policy person_insert on person for insert
  with check (user_id = auth.uid() and my_person_id() is null);
create policy person_update on person for update
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy cook_assignment_all on cook_assignment for all
  using (household_id = my_household_id()) with check (household_id = my_household_id());
create policy household_meal_time_all on household_meal_time for all
  using (household_id = my_household_id()) with check (household_id = my_household_id());
create policy cook_select on cook for select
  using (exists (select 1 from cook_assignment ca where ca.cook_id = cook.id and ca.household_id = my_household_id()));
create policy cook_insert on cook for insert with check (auth.uid() is not null);
create policy cook_update on cook for update
  using (exists (select 1 from cook_assignment ca where ca.cook_id = cook.id and ca.household_id = my_household_id()));

create policy recipe_select on recipe for select using (auth.uid() is not null);
create policy ingredient_select on ingredient for select using (auth.uid() is not null);
create policy recipe_ingredient_select on recipe_ingredient for select using (auth.uid() is not null);

create policy person_liked_recipe_all on person_liked_recipe for all
  using (person_id = my_person_id()) with check (person_id = my_person_id());

create policy storage_zone_all on storage_zone for all
  using (household_id = my_household_id()) with check (household_id = my_household_id());
create policy inventory_item_all on inventory_item for all
  using (household_id = my_household_id()) with check (household_id = my_household_id());

create policy dish_proposal_all on dish_proposal for all
  using (household_id = my_household_id()) with check (household_id = my_household_id());
create policy dish_proposal_recipe_all on dish_proposal_recipe for all
  using (exists (select 1 from dish_proposal dp where dp.id = dish_proposal_recipe.dish_proposal_id and dp.household_id = my_household_id()))
  with check (exists (select 1 from dish_proposal dp where dp.id = dish_proposal_recipe.dish_proposal_id and dp.household_id = my_household_id()));
create policy dish_proposal_response_select on dish_proposal_response for select
  using (exists (select 1 from dish_proposal dp where dp.id = dish_proposal_response.dish_proposal_id and dp.household_id = my_household_id()));
create policy dish_proposal_response_insert on dish_proposal_response for insert
  with check (
    person_id = my_person_id()
    and exists (select 1 from dish_proposal dp where dp.id = dish_proposal_id and dp.household_id = my_household_id())
  );
create policy dish_proposal_response_update on dish_proposal_response for update
  using (person_id = my_person_id()) with check (person_id = my_person_id());

create policy meal_all on meal for all
  using (household_id = my_household_id()) with check (household_id = my_household_id());
create policy meal_recipe_all on meal_recipe for all
  using (exists (select 1 from meal m where m.id = meal_recipe.meal_id and m.household_id = my_household_id()))
  with check (exists (select 1 from meal m where m.id = meal_recipe.meal_id and m.household_id = my_household_id()));

create policy cart_all on cart for all
  using (household_id = my_household_id()) with check (household_id = my_household_id());
create policy cart_item_all on cart_item for all
  using (exists (select 1 from cart c where c.id = cart_item.cart_id and c.household_id = my_household_id()))
  with check (exists (select 1 from cart c where c.id = cart_item.cart_id and c.household_id = my_household_id()));

create policy invite_select on invite for select using (household_id = my_household_id());
create policy invite_insert on invite for insert with check (household_id = my_household_id());
create policy invite_update on invite for update
  using (household_id = my_household_id()) with check (household_id = my_household_id());
