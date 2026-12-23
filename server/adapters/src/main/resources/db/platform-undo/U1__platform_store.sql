-- Takes the platform database back from version 1 to empty. Stop the web server and the workers first, then run this as
-- the owner of the tables:
--
--   psql --single-transaction --set ON_ERROR_STOP=1 --file U1__platform_store.sql
--
-- Version 1 is the first version, so there is no older layout that could keep the data. The script therefore refuses to
-- run if there is any.
do $$
begin
    if exists (select from publication) then
        raise exception 'The platform database holds data. Back it up, then drop the whole database instead.';
    end if;
end $$;

drop table worker, job, operation, release_event, definition_state, definition_version, publication;
drop function reject_rewrite();
delete from flyway_schema_history where version = '1';
