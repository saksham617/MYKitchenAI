-- Phase 5 step 4.1: the cook flow, database side only (#021, #026, #030, #045,
-- #055, #056, #058, #072-#076). The app screens come in later sub-steps.

-- ---------------------------------------------------------------------------
-- 1. One login = one cook row (#072). A cook serving several households (#026)
--    has ONE cook row and one cook_assignment per household.
-- ---------------------------------------------------------------------------
alter table cook add constraint cook_user_id_key unique (user_id);

-- ---------------------------------------------------------------------------
-- 2. Small helpers used by the policies below. security definer so they can
--    look at person/cook regardless of the caller's own row-level access.
-- ---------------------------------------------------------------------------

-- The caller's cook row id, or null if they aren't a cook.
create or replace function my_cook_id()
returns uuid language sql stable security definer set search_path = public
as $$ select id from cook where user_id = auth.uid() limit 1; $$;

-- True only if the caller is their household's admin.
create or replace function i_am_household_admin()
returns boolean language sql stable security definer set search_path = public
as $$ select coalesce((select is_admin from person where user_id = auth.uid()), false); $$;

revoke execute on function my_cook_id() from public, anon;
revoke execute on function i_am_household_admin() from public, anon;
grant execute on function my_cook_id() to authenticated;
grant execute on function i_am_household_admin() to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Lock down cook / cook_assignment. Until now any logged-in user could
--    insert a cook row and any member could rewrite cook_assignment directly.
--    From now on, cooks and assignments only change through the functions below.
-- ---------------------------------------------------------------------------
drop policy cook_insert on cook;
drop policy cook_update on cook;
drop policy cook_assignment_all on cook_assignment;

-- A cook can read their own row (household members already can, via cook_select).
create policy cook_select_own on cook for select to authenticated
  using (user_id = auth.uid());

-- A cook can change their own name, and nothing else (no photo for now, #076).
create policy cook_update_own on cook for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke update on cook from authenticated;
grant update (name) on cook to authenticated;

-- Household members see their household's assignments (current and past);
-- a cook sees their own assignments in every household they serve.
create policy cook_assignment_select on cook_assignment for select to authenticated
  using (household_id = my_household_id() or cook_id = my_cook_id());

-- Cooks get NO direct read access to household or person (dietary
-- restrictions, Health Mode, budget tier etc. stay private to the household).
-- Instead, this function gives a cook exactly three things per household they
-- are CURRENTLY the active cook for (for their Home's household switcher,
-- #030): the household id, its name, and their own arrival times. Once
-- replaced (#073), that household drops out of the list.
create or replace function my_cook_households()
returns table (household_id uuid, household_name text, arrival_times time[])
language sql stable security definer set search_path = public
as $$
  select h.id, h.name, ca.arrival_times
  from cook_assignment ca
  join household h on h.id = ca.household_id
  where ca.cook_id = my_cook_id() and ca.active
  order by h.name;
$$;

-- ---------------------------------------------------------------------------
-- 4. Household meal times (#045): every member can read them, only the admin
--    can add/change/remove them (#075).
-- ---------------------------------------------------------------------------
drop policy household_meal_time_all on household_meal_time;

create policy household_meal_time_select on household_meal_time for select to authenticated
  using (household_id = my_household_id());
create policy household_meal_time_insert on household_meal_time for insert to authenticated
  with check (household_id = my_household_id() and i_am_household_admin());
create policy household_meal_time_update on household_meal_time for update to authenticated
  using (household_id = my_household_id() and i_am_household_admin())
  with check (household_id = my_household_id() and i_am_household_admin());
create policy household_meal_time_delete on household_meal_time for delete to authenticated
  using (household_id = my_household_id() and i_am_household_admin());

alter table household_meal_time add constraint household_meal_time_label_length
  check (length(btrim(label)) between 1 and 30);

-- ---------------------------------------------------------------------------
-- 5. One login, one role (#072): a cook can't create or join a household as a
--    member. Same as step 3's versions, plus the cook check.
-- ---------------------------------------------------------------------------
create or replace function create_household(household_name text)
returns uuid language plpgsql security definer set search_path = public
as $$
declare
  clean_name text := nullif(btrim(household_name), '');
  login_phone text;
  new_household_id uuid;
  new_person_id uuid;
begin
  if auth.uid() is null then
    raise exception 'You need to be logged in to create a household.';
  end if;
  if exists (select 1 from cook where user_id = auth.uid()) then
    raise exception 'This phone number is signed up as a cook. To use MyKitchen as a household member, log in with a different number.';
  end if;
  if clean_name is null then
    raise exception 'Please enter a household name.';
  end if;
  if length(clean_name) > 60 then
    raise exception 'Household name is too long (60 characters max).';
  end if;
  if exists (select 1 from person where user_id = auth.uid()) then
    raise exception 'You already belong to a household.';
  end if;

  -- Supabase stores phones without the leading +, e.g. 919876543210.
  select '+' || phone into login_phone from auth.users where id = auth.uid();

  insert into household (name) values (clean_name)
  returning id into new_household_id;

  insert into person (user_id, household_id, phone, is_admin)
  values (auth.uid(), new_household_id, login_phone, true)
  returning id into new_person_id;

  update household set created_by = new_person_id where id = new_household_id;

  insert into invite (household_id, code, type, created_by)
  values (new_household_id, new_invite_code(), 'member', new_person_id);

  return new_household_id;
end;
$$;

create or replace function redeem_invite(invite_code text)
returns uuid language plpgsql security definer set search_path = public
as $$
declare
  -- Ignore spaces and letter case in what was typed.
  clean_code text := upper(regexp_replace(coalesce(invite_code, ''), '\s', '', 'g'));
  matched invite%rowtype;
  login_phone text;
begin
  if auth.uid() is null then
    raise exception 'You need to be logged in to join a household.';
  end if;
  if exists (select 1 from cook where user_id = auth.uid()) then
    raise exception 'This phone number is signed up as a cook. To join as a household member, log in with a different number.';
  end if;
  if exists (select 1 from person where user_id = auth.uid()) then
    raise exception 'You already belong to a household.';
  end if;

  select * into matched from invite where code = clean_code;
  if matched.id is null then
    raise exception 'That code doesn''t match any household. Check it and try again.';
  end if;
  if matched.status = 'revoked' then
    raise exception 'This code has been reset. Ask your household admin for the new one.';
  end if;
  if matched.type = 'cook' then
    raise exception 'This is a cook invite code. If you are the cook, choose "I''m a cook" instead.';
  end if;

  select '+' || phone into login_phone from auth.users where id = auth.uid();

  insert into person (user_id, household_id, phone, is_admin)
  values (auth.uid(), matched.household_id, login_phone, false);

  update invite set last_used_at = now() where id = matched.id;

  return matched.household_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. Cook invite codes (#056, #074). Onboarding's "yes, we have a cook" calls
--    this: it returns the household's active cook code, making one if needed.
--    Admin only, since cook assignment is a household-wide setting (#055).
-- ---------------------------------------------------------------------------
create or replace function get_cook_invite_code()
returns text language plpgsql security definer set search_path = public
as $$
declare
  me person%rowtype;
  existing_code text;
  fresh_code text;
begin
  if auth.uid() is null then
    raise exception 'You need to be logged in.';
  end if;
  select * into me from person where user_id = auth.uid();
  if me.id is null then
    raise exception 'You don''t belong to a household yet.';
  end if;
  if not me.is_admin then
    raise exception 'Only the household admin can invite a cook.';
  end if;

  -- Two taps at the same moment wait for each other instead of clashing.
  perform 1 from household where id = me.household_id for update;

  select code into existing_code from invite
  where household_id = me.household_id and type = 'cook' and status = 'active';
  if existing_code is not null then
    return existing_code;
  end if;

  fresh_code := new_invite_code();
  insert into invite (household_id, code, type, created_by)
  values (me.household_id, fresh_code, 'cook', me.id);
  return fresh_code;
end;
$$;

-- reset_invite_code() now takes which code to reset: 'member' (the default,
-- so the app's existing call keeps working) or 'cook'. Still admin only.
-- Resetting the cook code is the household's protection against an unwanted
-- cook redeeming it (#073).
drop function reset_invite_code();

create or replace function reset_invite_code(invite_type text default 'member')
returns text language plpgsql security definer set search_path = public
as $$
declare
  me person%rowtype;
  fresh_code text;
begin
  if auth.uid() is null then
    raise exception 'You need to be logged in to reset the invite code.';
  end if;
  if invite_type is null or invite_type not in ('member', 'cook') then
    raise exception 'Unknown invite type.';
  end if;
  select * into me from person where user_id = auth.uid();
  if me.id is null then
    raise exception 'You don''t belong to a household yet.';
  end if;
  if not me.is_admin then
    raise exception 'Only the household admin can reset the invite code.';
  end if;

  perform 1 from household where id = me.household_id for update;

  update invite set status = 'revoked'
  where household_id = me.household_id and type = invite_type and status = 'active';

  fresh_code := new_invite_code();
  insert into invite (household_id, code, type, created_by)
  values (me.household_id, fresh_code, invite_type, me.id);

  return fresh_code;
end;
$$;

-- ---------------------------------------------------------------------------
-- 7. The cook accepts (#030 as amended by #076: name + accept, no photo).
--    Creates the caller's cook row if this is their first household, then
--    makes them this household's active cook. If the household already had a
--    different active cook, that assignment is switched off, never deleted
--    (#073). Arrival times start empty; the admin sets them afterwards (#074).
-- ---------------------------------------------------------------------------
create or replace function join_as_cook(invite_code text, cook_name text)
returns uuid language plpgsql security definer set search_path = public
as $$
declare
  clean_code text := upper(regexp_replace(coalesce(invite_code, ''), '\s', '', 'g'));
  clean_name text := nullif(btrim(cook_name), '');
  matched invite%rowtype;
  login_phone text;
  the_cook_id uuid;
begin
  if auth.uid() is null then
    raise exception 'You need to be logged in to join as a cook.';
  end if;
  if exists (select 1 from person where user_id = auth.uid()) then
    raise exception 'This phone number is already a household member. To join as a cook, log in with a different number.';
  end if;
  if clean_name is null then
    raise exception 'Please enter your name.';
  end if;
  if length(clean_name) > 60 then
    raise exception 'Name is too long (60 characters max).';
  end if;

  select * into matched from invite where code = clean_code;
  if matched.id is null then
    raise exception 'That code doesn''t match any household. Check it and try again.';
  end if;
  if matched.status = 'revoked' then
    raise exception 'This code has been reset. Ask the household for the new one.';
  end if;
  if matched.type = 'member' then
    raise exception 'This is a household member code, not a cook code. Ask the household for their cook code.';
  end if;

  -- Serialise with other joins/resets for this household.
  perform 1 from household where id = matched.household_id for update;

  select '+' || phone into login_phone from auth.users where id = auth.uid();

  insert into cook (user_id, name, phone)
  values (auth.uid(), clean_name, login_phone)
  on conflict (user_id) do update set name = excluded.name
  returning id into the_cook_id;

  -- Already this household's active cook: nothing more to do.
  if exists (select 1 from cook_assignment
             where household_id = matched.household_id
               and cook_id = the_cook_id and active) then
    return matched.household_id;
  end if;

  update cook_assignment set active = false
  where household_id = matched.household_id and active;

  insert into cook_assignment (cook_id, household_id)
  values (the_cook_id, matched.household_id);

  update invite set last_used_at = now() where id = matched.id;

  return matched.household_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- 8. The admin sets the active cook's arrival time(s) (#021, #074, #055).
--    Several per day are allowed (e.g. lunch prep + dinner prep). An empty
--    list means "not set", and the household's meal times take over.
--    Times are stored sorted with duplicates removed.
-- ---------------------------------------------------------------------------
create or replace function set_cook_arrival_times(arrival_times time[])
returns void language plpgsql security definer set search_path = public
as $$
declare
  me person%rowtype;
  cleaned time[];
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

  select coalesce(array_agg(distinct t order by t), '{}')
  into cleaned
  from unnest(coalesce(arrival_times, '{}')) as t
  where t is not null;

  if cardinality(cleaned) > 4 then
    raise exception 'At most 4 arrival times per day.';
  end if;

  update cook_assignment set arrival_times = cleaned
  where household_id = me.household_id and active;
  if not found then
    raise exception 'Your household has no cook yet. Share the cook code first.';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 9. Who may call what: logged-in users only, never anon.
-- ---------------------------------------------------------------------------
revoke execute on function create_household(text) from public, anon;
revoke execute on function redeem_invite(text) from public, anon;
revoke execute on function get_cook_invite_code() from public, anon;
revoke execute on function reset_invite_code(text) from public, anon;
revoke execute on function join_as_cook(text, text) from public, anon;
revoke execute on function set_cook_arrival_times(time[]) from public, anon;
revoke execute on function my_cook_households() from public, anon;
grant execute on function my_cook_households() to authenticated;
grant execute on function create_household(text) to authenticated;
grant execute on function redeem_invite(text) to authenticated;
grant execute on function get_cook_invite_code() to authenticated;
grant execute on function reset_invite_code(text) to authenticated;
grant execute on function join_as_cook(text, text) to authenticated;
grant execute on function set_cook_arrival_times(time[]) to authenticated;
