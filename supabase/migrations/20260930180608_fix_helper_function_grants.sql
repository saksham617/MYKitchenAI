-- `create function` grants EXECUTE to PUBLIC by default, and `revoke ... from anon`
-- in 20260930102926_rls_policies.sql does not strip that PUBLIC grant, so anon could
-- still execute both helpers. Revoke from PUBLIC and grant only to authenticated.

revoke execute on function my_person_id() from public;
revoke execute on function my_household_id() from public;

grant execute on function my_person_id() to authenticated;
grant execute on function my_household_id() to authenticated;
