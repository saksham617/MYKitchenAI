-- Restrict every public-schema RLS policy to logged-in users.
-- Anonymous requests then match no policy and get zero rows,
-- instead of erroring on the my_household_id()/my_person_id() helpers.
do $$
declare p record;
begin
  for p in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname = 'public' and roles = '{public}'
  loop
    execute format('alter policy %I on %I.%I to authenticated',
                   p.policyname, p.schemaname, p.tablename);
  end loop;
end $$;
