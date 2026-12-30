-- Optional development catalogue only. Install on the disposable Operations Hub business database.
create table ops.stock (
    id bigint primary key check (id > 0),
    region text not null check (region in ('EU', 'UK')),
    product bigint not null references ops.product,
    partition_id text generated always as (region || '/P' || product::text) stored,
    warehouse varchar(80) not null,
    version bigint not null default 1 check (version > 0),
    reserved bigint not null check (reserved >= 0),
    available bigint not null check (available >= 0),
    on_hand bigint generated always as (reserved + available) stored,
    reorder_at bigint not null check (reorder_at >= 0),
    updated_by text not null default 'seed',
    updated_at timestamptz not null default now(),
    deleted_at timestamptz,
    unique (region, product, warehouse)
);

insert into ops.stock(id,region,product,warehouse,reserved,available,reorder_at) values
    (71,'EU',1,'Central depot',7,39,12),
    (72,'EU',1,'South depot',12,8,10),
    (73,'EU',2,'Central depot',2,60,20),
    (74,'UK',1,'Western depot',8,12,9);

alter table ops.stock enable row level security;
create policy editor on ops.stock to eu_editor using (region='EU') with check (region='EU');
grant select, update(available, version, updated_by, updated_at) on ops.stock to eu_editor;
create view ops.inventory_view with (security_barrier = true) as
    select id,region,product,warehouse,version,reserved,available,on_hand,reorder_at,
        case when available <= reorder_at then 'Reorder' else 'Healthy' end as status
    from ops.stock where deleted_at is null and region = case
        when session_user in ('eu_editor','eu_reader') then 'EU' when session_user='uk_reader' then 'UK' end;
grant select on ops.inventory_view to eu_editor, eu_reader, uk_reader;
