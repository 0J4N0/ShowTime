-- The Edge Functions (push, remind, calendar) use the server role. New projects don't grant it table rights by default.
grant usage on schema public to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;
alter default privileges in schema public grant select, insert, update, delete on tables to service_role;
