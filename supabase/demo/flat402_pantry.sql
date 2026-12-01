-- DEMO DATA ONLY (branch demo-ml, AIML demo). Not a migration: run by hand
-- with `supabase db query --linked -f supabase/demo/flat402_pantry.sql`,
-- only with Saksham's OK. Needs C0 (20261128205947_inventory_items.sql)
-- pushed first, because it adds Salt.
--
-- Gives Flat 402 an everyday pantry so the smart cart is short and readable:
-- 22 staples Available, Tea leaves Low (so Restock has something),
-- Tomato deliberately left OUT (so it shows up as Required in the demo).
-- The database trigger picks each item's spot. Re-running it is safe: an
-- existing item just gets its state reset to the value below.

do $$
declare
  hh uuid := (select id from household where name = 'Flat 402');
  wanted text[] := array[
    'Atta', 'Rice', 'Toor dal', 'Moong dal', 'Cooking oil', 'Ghee', 'Salt',
    'Sugar', 'Turmeric powder', 'Red chilli powder', 'Cumin seeds',
    'Garam masala', 'Coriander powder', 'Mustard seeds', 'Hing',
    'Onion', 'Potato', 'Ginger', 'Garlic', 'Green chilli', 'Milk', 'Curd',
    'Tea leaves (chai patti)'];
  missing text;
begin
  if hh is null then raise exception 'Flat 402 not found'; end if;
  select string_agg(n, ', ') into missing
  from unnest(wanted) n where not exists (select 1 from ingredient where name = n);
  if missing is not null then raise exception 'Unknown ingredient(s): %', missing; end if;

  insert into inventory_item (household_id, ingredient_id, state)
  select hh, g.id, case when g.name = 'Tea leaves (chai patti)' then 'low' else 'available' end
  from ingredient g
  where g.name = any (wanted)
  on conflict (household_id, ingredient_id) do update set state = excluded.state;
end;
$$;
