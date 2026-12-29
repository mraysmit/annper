-- Takes the platform database back from version 1 to empty. Stop the web server and the workers first, then run this as
-- the owner of the tables:
--
--   psql --single-transaction --set ON_ERROR_STOP=1 --file U1__platform_store.sql
--
-- Use only on an empty development database. Prevent writes between the check and removal.
lock table publication, worker, web_session, studio_grant, studio_draft, studio_event, hub_generation
    in access exclusive mode;
do $$
begin
    -- All other tables depend on these rows through foreign keys.
    if exists (select from publication) or exists (select from worker)
        or exists (select from web_session) or exists (select from studio_grant)
        or exists (select from studio_draft) or exists (select from studio_event)
        or exists (select from hub_generation) then
        raise exception 'Cannot remove a populated platform database.';
    end if;
end $$;

drop table notice_ack, workspace_notice, daily_order_filter;
drop table studio_schedule, studio_review, studio_draft, studio_grant, studio_event, web_session;
drop sequence studio_generation;
drop table hub_generation, hub_change_event, worker, job, operation, release_event,
    definition_state, definition_version, publication;
drop function reject_rewrite();
delete from flyway_schema_history where version = '1';
