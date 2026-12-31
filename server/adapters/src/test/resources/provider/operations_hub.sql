-- Disposable D-010 binding for ops-b3.1. Only the fixture installer owns objects.
create schema ops;
grant usage on schema ops to eu_editor, eu_reader, uk_reader;
grant usage on schema annper_evidence to eu_editor, ops_worker;
grant select on annper_evidence.receipt, annper_evidence.changed_row to eu_editor, ops_worker;
grant insert on annper_evidence.receipt, annper_evidence.changed_row to eu_editor;

create table ops.product (id bigint primary key, name text not null);
create table ops.employee (id bigint primary key, name text not null);
create view ops.products_view as select id, name from ops.product;
create view ops.employees_view as select id, name from ops.employee;

create table ops.customer (
    id bigint generated always as identity (start with 100) primary key,
    partition_id text not null check (partition_id in ('EU', 'UK')),
    version bigint not null check (version > 0),
    updated_by text not null,
    updated_at timestamptz not null,
    deleted_at timestamptz,
    name varchar(80) not null,
    segment text not null check (segment in ('Retail', 'Wholesale')),
    email text not null,
    phone text,
    credit_limit numeric(19,2) not null check (credit_limit >= 0),
    active boolean not null default true,
    account_manager bigint not null references ops.employee,
    notes varchar(400),
    live boolean generated always as (deleted_at is null) stored,
    unique (id, partition_id, live)
);

create table ops.orders (
    id bigint generated always as identity (start with 100) primary key,
    partition_id text not null check (partition_id in ('EU', 'UK')),
    version bigint not null check (version > 0),
    updated_by text not null,
    updated_at timestamptz not null,
    deleted_at timestamptz,
    customer bigint not null,
    product bigint not null references ops.product,
    order_date date not null,
    amount numeric(19,2) not null check (amount >= 0),
    status text not null default 'Draft' check (status in ('Draft', 'Confirmed', 'Cancelled')),
    owner text not null,
    -- Only live orders prevent a logical customer deletion.
    needs_customer boolean generated always as (case when deleted_at is null then true end) stored,
    foreign key (customer, partition_id, needs_customer) references ops.customer(id, partition_id, live)
);

insert into ops.product values (1, 'Slate tile'), (2, 'Copper sheet');
insert into ops.employee values (1, 'Sam Vale'), (2, 'Lee Cove');
insert into ops.customer (id, partition_id, version, updated_by, updated_at, name, segment, email,
                          phone, credit_limit, active, account_manager, notes) overriding system value values
    (41,'EU',4,'seed',now(),'Harbour Mill','Wholesale','mill@example.test','0101',6000.00,true,1,null),
    (42,'UK',2,'seed',now(),'Birch Works','Retail','birch@example.test',null,0.00,true,2,'Call first'),
    (43,'EU',1,'seed',now(),'Archive Mill','Retail','archive@example.test',null,0.00,false,1,null);
insert into ops.orders (id, partition_id, version, updated_by, updated_at, deleted_at, customer, product,
                        order_date, amount, status, owner) overriding system value values
    (51,'EU',3,'seed','2026-11-04T12:00Z',null,41,1,'2026-11-04',1420.05,'Draft','Receiving'),
    (52,'EU',1,'seed','2026-11-06T08:00Z',null,43,2,'2026-11-06',0.00,'Confirmed','Dispatch'),
    (53,'UK',2,'seed','2026-11-07T14:15Z',null,42,1,'2026-11-07',87.30,'Confirmed','Stores'),
    (54,'EU',2,'seed','2026-11-08T18:00Z','2026-11-09T00:00Z',41,2,'2026-11-08',11.00,'Cancelled','Dispatch');

-- Roles stand in for trusted database connections. A client-supplied region cannot widen scope.
alter table ops.customer enable row level security;
alter table ops.orders enable row level security;
create policy editor on ops.customer to eu_editor using (partition_id = 'EU') with check (partition_id = 'EU');
create policy editor on ops.orders to eu_editor using (partition_id = 'EU') with check (partition_id = 'EU');
grant select, insert(partition_id,version,updated_by,updated_at,name,segment,email,phone,credit_limit,active,account_manager,notes),
    update(version,updated_by,updated_at,deleted_at,name,segment,email,phone,credit_limit,active,account_manager,notes)
    on ops.customer to eu_editor;
grant select, insert(partition_id,version,updated_by,updated_at,customer,product,order_date,amount,status,owner),
    update(version,updated_by,updated_at,deleted_at,customer,product,order_date,amount,status,owner)
    on ops.orders to eu_editor;

create view ops.orders_view with (security_barrier = true) as
    select id, partition_id as region, version, updated_at, customer, product, order_date, amount, status, owner
    from ops.orders where deleted_at is null and partition_id = case
        when session_user in ('eu_reader', 'eu_editor') then 'EU' when session_user = 'uk_reader' then 'UK' end;
grant select on ops.orders_view, ops.products_view, ops.employees_view to eu_editor, eu_reader, uk_reader;

-- Omit credit completely for readers. Keep exact numbers as strings in the JSON projection.
create function ops.customers_query() returns setof jsonb
language sql stable security definer set search_path = pg_catalog as $$
    select jsonb_build_object('id', id::text, 'region', partition_id, 'version', version::text,
            'name', name, 'segment', segment, 'email', email, 'phone', phone, 'active', active,
            'account_manager', account_manager::text, 'notes', notes)
        || case when session_user = 'eu_editor' then jsonb_build_object('credit_limit', credit_limit::text)
                else '{}'::jsonb end
    from ops.customer where deleted_at is null and partition_id = case
        when session_user in ('eu_reader', 'eu_editor') then 'EU' when session_user = 'uk_reader' then 'UK' end
$$;
revoke execute on function ops.customers_query() from public;
grant execute on function ops.customers_query() to eu_editor, eu_reader, uk_reader;

create function ops.check_customer() returns trigger language plpgsql as $$
begin
    if tg_op = 'UPDATE' and new.customer = old.customer then return new; end if;
    perform 1 from ops.customer where id = new.customer and partition_id = new.partition_id
        and active and deleted_at is null for share;
    if not found then raise exception 'Customer unavailable' using errcode = '23514'; end if;
    return new;
end $$;
create trigger check_customer before insert or update of customer on ops.orders
    for each row execute function ops.check_customer();
