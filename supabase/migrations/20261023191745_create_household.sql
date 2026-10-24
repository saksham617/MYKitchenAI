-- Phase 5 step 2: creating a household.

-- One admin per household (#055). Whoever creates the household is admin;
-- everyone who joins later via an invite is not.
alter table person add column is_admin boolean not null default false;

-- One login = one person row = one household (#053). Dependents with no login
-- (#054) have a null user_id, and unique allows any number of nulls.
alter table person add constraint person_user_id_key unique (user_id);

-- Households and logged-in person rows are now only created through functions
-- (create_household now, redeem_invite later), never by direct inserts from the app.
-- Without this, any logged-in user could insert a person row into any household.
drop policy person_insert on person;
drop policy household_insert on household;

-- A person may still edit their own personal fields, but not the columns that
-- decide who they are or what power they have (is_admin, household_id, user_id).
revoke update on person from authenticated;
grant update (name, photo_url, diet_type, spice_level, auto_decide_for_me, push_token)
  on person to authenticated;

-- Creates the household and the caller's own admin person row together, in one
-- transaction: either both rows exist afterwards or neither does.
-- security definer = runs with the function owner's rights, so it can insert
-- even though the app itself no longer has insert policies on these tables.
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

  return new_household_id;
end;
$$;

revoke execute on function create_household(text) from public;
grant execute on function create_household(text) to authenticated;
