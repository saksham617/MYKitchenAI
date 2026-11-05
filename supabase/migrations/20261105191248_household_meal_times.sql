-- Phase 5 step 4.3: saving the household's meal times (#045, #074, #075).
--
-- The admin edits the whole list on one screen and taps Save once. Doing that
-- as many separate inserts/updates/deletes from the app could leave a
-- half-saved list if the connection drops midway, so it's one function call
-- that either saves everything or nothing.
--
-- Input: a JSON list, at most 4 items, e.g.
--   [{"id": "<existing id>", "label": "Lunch", "target_time": "13:30"},
--    {"label": "Dinner", "target_time": "20:30"}]
-- Items with the id of an existing active meal time update it; items without
-- an id are added. Active meal times missing from the list are switched off
-- (active = false), never deleted: meals and dish proposals will point at
-- them later, and that history must keep working (same idea as #073).

create or replace function set_household_meal_times(meal_times jsonb)
returns void language plpgsql security definer set search_path = public
as $$
declare
  me person%rowtype;
  item jsonb;
  clean_label text;
  clean_time time;
  item_id uuid;
  kept uuid[] := '{}';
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
  if jsonb_array_length(meal_times) > 4 then
    raise exception 'At most 4 meal times.';
  end if;

  -- Two saves at the same moment wait for each other instead of clashing.
  perform 1 from household where id = me.household_id for update;

  for item in select value from jsonb_array_elements(meal_times) loop
    clean_label := nullif(btrim(item ->> 'label'), '');
    if clean_label is null then
      raise exception 'Please give every meal a name.';
    end if;
    if length(clean_label) > 30 then
      raise exception 'Meal names can be 30 characters at most.';
    end if;

    begin
      clean_time := (item ->> 'target_time')::time;
    exception when others then
      clean_time := null;
    end;
    if clean_time is null then
      raise exception 'Please pick a time for %.', clean_label;
    end if;

    item_id := null;
    begin
      item_id := nullif(item ->> 'id', '')::uuid;
    exception when others then
      item_id := null;
    end;

    if item_id is not null and not item_id = any(kept) then
      update household_meal_time
      set label = clean_label, target_time = clean_time
      where id = item_id and household_id = me.household_id and active;
      if not found then
        item_id := null;
      end if;
    else
      item_id := null;
    end if;

    if item_id is null then
      insert into household_meal_time (household_id, label, target_time)
      values (me.household_id, clean_label, clean_time)
      returning id into item_id;
    end if;

    kept := kept || item_id;
  end loop;

  update household_meal_time set active = false
  where household_id = me.household_id and active and not id = any(kept);
end;
$$;

revoke execute on function set_household_meal_times(jsonb) from public, anon;
grant execute on function set_household_meal_times(jsonb) to authenticated;
