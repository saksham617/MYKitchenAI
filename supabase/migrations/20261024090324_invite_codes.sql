-- Phase 5 step 3: invite codes and joining a household (#056, #053, #055).

-- Codes are 6 characters from this alphabet only: capital letters and digits,
-- minus the look-alikes 0/O and 1/I/L, so a code read out over the phone or
-- copied off a screen can't be mistyped. Always stored uppercase; lookups
-- uppercase what was typed, which makes codes case-insensitive.
alter table invite add constraint invite_code_format
  check (code ~ '^[A-HJKMNP-Z2-9]{6}$');

-- At most one active code per household per type: one member code now, and
-- one cook code later (#056) once the cook flow is built.
create unique index invite_one_active_per_type
  on invite (household_id, type) where status = 'active';

-- Makes a random code that no invite (active or revoked) has ever used, so an
-- old code can never start pointing at a different household.
-- Only called from the functions below, never directly by the app.
create or replace function new_invite_code()
returns text language plpgsql set search_path = public
as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  random_bytes bytea;
  candidate text;
begin
  loop
    random_bytes := extensions.gen_random_bytes(6);
    candidate := '';
    for i in 0..5 loop
      candidate := candidate
        || substr(alphabet, 1 + get_byte(random_bytes, i) % length(alphabet), 1);
    end loop;
    exit when not exists (select 1 from invite where code = candidate);
  end loop;
  return candidate;
end;
$$;

revoke execute on function new_invite_code() from public, anon, authenticated;

-- Invites are now only created or changed through functions (create_household,
-- reset_invite_code), so a non-admin member can't revoke or swap the code.
-- Members can still read their own household's invites (invite_select stays).
drop policy invite_insert on invite;
drop policy invite_update on invite;

-- Give every existing household a member code.
insert into invite (household_id, code, type, created_by)
select h.id, new_invite_code(), 'member', h.created_by
from household h
where not exists (
  select 1 from invite i
  where i.household_id = h.id and i.type = 'member' and i.status = 'active'
);

-- Same as step 2's version, plus: every new household gets its member code
-- straight away.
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

-- Joins the caller to the household whose member code they typed, as a normal
-- (non-admin) member. Returns that household's id.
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
    raise exception 'This is a cook invite code. Joining as a cook is coming soon.';
  end if;

  select '+' || phone into login_phone from auth.users where id = auth.uid();

  insert into person (user_id, household_id, phone, is_admin)
  values (auth.uid(), matched.household_id, login_phone, false);

  update invite set last_used_at = now() where id = matched.id;

  return matched.household_id;
end;
$$;

-- Admin only: revokes the household's current member code and issues a new
-- one, which it returns. The old code stops working immediately.
create or replace function reset_invite_code()
returns text language plpgsql security definer set search_path = public
as $$
declare
  me person%rowtype;
  fresh_code text;
begin
  if auth.uid() is null then
    raise exception 'You need to be logged in to reset the invite code.';
  end if;
  select * into me from person where user_id = auth.uid();
  if me.id is null then
    raise exception 'You don''t belong to a household yet.';
  end if;
  if not me.is_admin then
    raise exception 'Only the household admin can reset the invite code.';
  end if;

  -- Two resets at the same moment wait for each other instead of clashing.
  perform 1 from household where id = me.household_id for update;

  update invite set status = 'revoked'
  where household_id = me.household_id and type = 'member' and status = 'active';

  fresh_code := new_invite_code();
  insert into invite (household_id, code, type, created_by)
  values (me.household_id, fresh_code, 'member', me.id);

  return fresh_code;
end;
$$;

revoke execute on function create_household(text) from public, anon;
revoke execute on function redeem_invite(text) from public, anon;
revoke execute on function reset_invite_code() from public, anon;
grant execute on function create_household(text) to authenticated;
grant execute on function redeem_invite(text) to authenticated;
grant execute on function reset_invite_code() to authenticated;
