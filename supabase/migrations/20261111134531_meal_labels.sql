-- Phase 5 rework for decisions #077, #078, #079.
--
-- #078: every household meal time AND every cook arrival time belongs to one
--       fixed meal: breakfast / lunch / dinner / snacks_other (not free text).
--       At most one time per meal (Saksham, 2026-11-11 — Snacks/Other too).
-- #079: the scheduling anchor is chosen PER MEAL (cook's arrival for that
--       meal if set, else the household's own time for it). That logic is
--       Phase 10; here we only store the data so it's possible.
-- #077: the cook also sees the household's dietary restrictions — delivered
--       only through my_cook_households(), never a SELECT policy on
--       household (standing cook RLS rule, see CLAUDE.md under #050).
--
-- Nothing to move for cooks: there are 0 cook_assignment rows on 2026-11-11.

-- ---------------------------------------------------------------------------
-- 1. Household meal times: free-text `label` -> fixed `meal_label`.
-- ---------------------------------------------------------------------------
alter table household_meal_time add column meal_label text;

update household_meal_time
set meal_label = case lower(btrim(label))
  when 'breakfast' then 'breakfast'
  when 'lunch' then 'lunch'
  when 'dinner' then 'dinner'
  else 'snacks_other'
end;

-- If two active rows now share a meal (e.g. "Snacks" and "Tea" both became
-- snacks_other), keep the earliest one active and switch the rest off.
-- (Never delete: meal / dish_proposal rows may point at them.)
update household_meal_time h set active = false
where h.active and exists (
  select 1 from household_meal_time o
  where o.household_id = h.household_id and o.active
    and o.meal_label = h.meal_label
    and (o.created_at, o.id) < (h.created_at, h.id)
);

alter table household_meal_time alter column meal_label set not null;
alter table household_meal_time add constraint household_meal_time_meal_label_valid
  check (meal_label in ('breakfast', 'lunch', 'dinner', 'snacks_other'));
create unique index household_meal_time_one_active_per_meal
  on household_meal_time (household_id, meal_label) where active;

alter table household_meal_time drop constraint household_meal_time_label_length;
alter table household_meal_time drop column label;

-- ---------------------------------------------------------------------------
-- 2. Cook arrival times: one row per meal the cook comes for, replacing the
--    unlabelled cook_assignment.arrival_times list. Tied to the assignment
--    (not the cook), because a cook can serve several households on
--    different schedules (#021, #026). A replaced cook's old rows stay with
--    their old, inactive assignment.
-- ---------------------------------------------------------------------------
create table cook_arrival_time (
  id uuid primary key default gen_random_uuid(),
  cook_assignment_id uuid not null references cook_assignment(id) on delete cascade,
  meal_label text not null
    check (meal_label in ('breakfast', 'lunch', 'dinner', 'snacks_other')),
  arrival_time time not null,
  created_at timestamptz not null default now(),
  unique (cook_assignment_id, meal_label)
);

alter table cook_arrival_time enable row level security;

-- Read: household members see their household's arrivals; a cook sees the
-- arrivals on their own assignments (same rule as cook_assignment_select).
-- Write: only through set_cook_arrival_times() below — no write policies.
create policy cook_arrival_time_select on cook_arrival_time for select to authenticated
  using (exists (
    select 1 from cook_assignment ca
    where ca.id = cook_arrival_time.cook_assignment_id
      and (ca.household_id = my_household_id() or ca.cook_id = my_cook_id())
  ));

revoke all on cook_arrival_time from anon, authenticated;
grant select on cook_arrival_time to authenticated;

alter table cook_assignment drop column arrival_times;

-- ---------------------------------------------------------------------------
-- 3. Saving the household's meal times (admin only, #075). All or nothing.
--    Input: [{"meal_label": "lunch", "target_time": "13:30"}, ...]
--    A meal already active keeps its row (only the time changes), so meal
--    history stays attached to it. Meals left out are switched off.
-- ---------------------------------------------------------------------------
create or replace function set_household_meal_times(meal_times jsonb)
returns void language plpgsql security definer set search_path = public
as $$
declare
  me person%rowtype;
  item jsonb;
  clean_label text;
  clean_time time;
  seen text[] := '{}';
begin
  if auth.uid() is null then
    raise exception 'You need to be logged in.';
  end if;
  select * into me from person where user_id = auth.uid();
  if me.id is null then
    raise exception 'You don''t belong to a household yet.';
  end if;
  if not me.is_admin then
    raise exception 'Only the household admin can change meal times.';
  end if;
  if meal_times is null or jsonb_typeof(meal_times) <> 'array' then
    raise exception 'Meal times must be a list.';
  end if;

  -- Two saves at the same moment wait for each other instead of clashing.
  perform 1 from household where id = me.household_id for update;

  for item in select value from jsonb_array_elements(meal_times) loop
    clean_label := item ->> 'meal_label';
    if clean_label is null
       or clean_label not in ('breakfast', 'lunch', 'dinner', 'snacks_other') then
      raise exception 'Unknown meal. Pick Breakfast, Lunch, Dinner or Snacks/Other.';
    end if;
    if clean_label = any(seen) then
      raise exception 'Each meal can only have one time.';
    end if;
    seen := seen || clean_label;

    begin
      clean_time := (item ->> 'target_time')::time;
    exception when others then
      clean_time := null;
    end;
    if clean_time is null then
      raise exception 'Please pick a time for every meal.';
    end if;

    update household_meal_time set target_time = clean_time
    where household_id = me.household_id and active and meal_label = clean_label;
    if not found then
      insert into household_meal_time (household_id, meal_label, target_time)
      values (me.household_id, clean_label, clean_time);
    end if;
  end loop;

  update household_meal_time set active = false
  where household_id = me.household_id and active and not meal_label = any(seen);
end;
$$;

revoke execute on function set_household_meal_times(jsonb) from public, anon;
grant execute on function set_household_meal_times(jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Saving the active cook's arrival times (admin only, #021, #055, #074).
--    Input: [{"meal_label": "lunch", "arrival_time": "11:00"}, ...]
--    Replaces the whole list. Empty list = "not set": every meal then uses
--    the household's own time (#079).
-- ---------------------------------------------------------------------------
drop function set_cook_arrival_times(time[]);

create function set_cook_arrival_times(arrivals jsonb)
returns void language plpgsql security definer set search_path = public
as $$
declare
  me person%rowtype;
  assignment_id uuid;
  item jsonb;
  clean_label text;
  clean_time time;
  seen text[] := '{}';
begin
  if auth.uid() is null then
    raise exception 'You need to be logged in.';
  end if;
  select * into me from person where user_id = auth.uid();
  if me.id is null then
    raise exception 'You don''t belong to a household yet.';
  end if;
  if not me.is_admin then
    raise exception 'Only the household admin can set the cook''s arrival times.';
  end if;
  if arrivals is null or jsonb_typeof(arrivals) <> 'array' then
    raise exception 'Arrival times must be a list.';
  end if;

  perform 1 from household where id = me.household_id for update;

  select id into assignment_id from cook_assignment
  where household_id = me.household_id and active;
  if assignment_id is null then
    raise exception 'Your household has no cook yet. Share the cook code first.';
  end if;

  delete from cook_arrival_time where cook_assignment_id = assignment_id;

  for item in select value from jsonb_array_elements(arrivals) loop
    clean_label := item ->> 'meal_label';
    if clean_label is null
       or clean_label not in ('breakfast', 'lunch', 'dinner', 'snacks_other') then
      raise exception 'Unknown meal. Pick Breakfast, Lunch, Dinner or Snacks/Other.';
    end if;
    if clean_label = any(seen) then
      raise exception 'The cook can only have one arrival time per meal.';
    end if;
    seen := seen || clean_label;

    begin
      clean_time := (item ->> 'arrival_time')::time;
    exception when others then
      clean_time := null;
    end;
    if clean_time is null then
      raise exception 'Please pick an arrival time for every meal your cook comes for.';
    end if;

    insert into cook_arrival_time (cook_assignment_id, meal_label, arrival_time)
    values (assignment_id, clean_label, clean_time);
  end loop;
end;
$$;

revoke execute on function set_cook_arrival_times(jsonb) from public, anon;
grant execute on function set_cook_arrival_times(jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. What a cook may know about each household they're the ACTIVE cook for
--    (#030, #077): id, name, their own labelled arrival times, and the
--    household's dietary restrictions. Nothing else (no Health Mode, budget,
--    region/cuisine, shopping frequency, members). Return type changes, so
--    the function is dropped and recreated.
-- ---------------------------------------------------------------------------
drop function my_cook_households();

create function my_cook_households()
returns table (
  household_id uuid,
  household_name text,
  arrivals jsonb,
  dietary_restrictions text[]
)
language sql stable security definer set search_path = public
as $$
  select
    h.id,
    h.name,
    coalesce((
      select jsonb_agg(
        jsonb_build_object('meal_label', a.meal_label, 'arrival_time', a.arrival_time)
        order by a.arrival_time)
      from cook_arrival_time a
      where a.cook_assignment_id = ca.id
    ), '[]'::jsonb),
    h.dietary_restrictions
  from cook_assignment ca
  join household h on h.id = ca.household_id
  where ca.cook_id = my_cook_id() and ca.active
  order by h.name;
$$;

revoke execute on function my_cook_households() from public, anon;
grant execute on function my_cook_households() to authenticated;
