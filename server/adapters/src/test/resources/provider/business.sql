-- Disposable provider fixture only. D-010 has not selected an Operations Hub schema.
create table sample (
    id bigint generated always as identity primary key,
    partition_id text not null,
    version bigint not null check (version > 0),
    updated_by text not null,
    updated_at timestamptz not null,
    deleted_at timestamptz,
    label text default 'untitled',
    quantity bigint,
    amount numeric(19,4) check (amount >= 0),
    enabled boolean,
    business_date date,
    local_time time,
    event_time timestamptz,
    payload bytea
);

-- Deliberately broken uniqueness to prove that a multi-row match cannot succeed.
create table ambiguous as select * from sample with no data;
insert into ambiguous (id, partition_id, version, updated_at, updated_by, label)
select 1, 'east', 1, now(), 'setup', 'unchanged' from generate_series(1,2);

grant usage on schema annper_evidence to app_writer;
grant insert, select on all tables in schema annper_evidence to app_writer;
grant insert, select, update on sample, ambiguous to app_writer;
