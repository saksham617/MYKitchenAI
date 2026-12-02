-- DEMO DATA ONLY (branch demo-ml). NOT a migration. Run by hand, only with
-- Saksham's OK:   supabase db query --linked -f supabase/demo/reset_demo.sql
--
-- Puts the demo back to its starting state. Safe to run any number of times.
--   1. Flat 402: removes the Tomato item (so Tomato shows up as REQUIRED again).
--   2. Flat 402: sets Tea leaves back to Low (so the cart's Restock tier has something).
--   3. Wipes whatever the signup REHEARSAL account 919876543215 created:
--        - its household (and, by cascade, that household's invites, spots, items,
--          meal times, meals) if no other real login belongs to it;
--        - otherwise (it joined someone else's household) only its own person row;
--        - its liked dishes (cascade from person) and any cook row.
--      The auth login itself is kept, so the rehearsal number still works.
--
-- NEVER touches accounts 210-214: step 3 only ever looks at user 919876543215,
-- and refuses to delete a household that has another real login in it.

do $$
declare
  hh   uuid := (select id from household where name = 'Flat 402');
  n    int;
begin
  if hh is null then raise exception 'Flat 402 not found'; end if;

  delete from inventory_item
  where household_id = hh
    and ingredient_id = (select id from ingredient where name = 'Tomato');
  get diagnostics n = row_count;
  raise notice 'Flat 402: Tomato rows removed: %', n;

  update inventory_item set state = 'low'
  where household_id = hh
    and ingredient_id = (select id from ingredient where name = 'Tea leaves (chai patti)');
  get diagnostics n = row_count;
  raise notice 'Flat 402: Tea leaves set to Low: % row(s)', n;
end $$;

do $$
declare
  uid uuid := (select id from auth.users where phone in ('919876543215', '+919876543215'));
  p   record;
  others int;
  n   int;
begin
  if uid is null then
    raise notice 'rehearsal account (915) has never logged in: nothing to clean';
    return;
  end if;

  delete from cook where user_id = uid;
  get diagnostics n = row_count;
  raise notice 'rehearsal cook rows removed: %', n;

  for p in select id, household_id from person where user_id = uid loop
    -- other REAL logins (not this one, not profile-only dependents) in the same household?
    select count(*) into others
    from person where household_id = p.household_id and user_id is not null and user_id <> uid;

    if others = 0 then
      delete from household where id = p.household_id;   -- cascades to person, invite, spots, items, ...
      raise notice 'rehearsal household % deleted', p.household_id;
    else
      delete from person where id = p.id;                -- joined someone else's home: remove only itself
      raise notice 'rehearsal person removed from shared household % (household kept)', p.household_id;
    end if;
  end loop;
end $$;

-- What the demo starts from (shown when run for real):
select 'Flat 402 items' as what, count(*)::text as value
from inventory_item i join household h on h.id = i.household_id where h.name = 'Flat 402'
union all
select 'Flat 402 Tomato rows', count(*)::text
from inventory_item i join household h on h.id = i.household_id join ingredient g on g.id = i.ingredient_id
where h.name = 'Flat 402' and g.name = 'Tomato'
union all
select 'Flat 402 Tea leaves', i.state
from inventory_item i join household h on h.id = i.household_id join ingredient g on g.id = i.ingredient_id
where h.name = 'Flat 402' and g.name = 'Tea leaves (chai patti)'
union all
select '915 person rows', count(*)::text
from person p join auth.users u on u.id = p.user_id where u.phone in ('919876543215', '+919876543215');
