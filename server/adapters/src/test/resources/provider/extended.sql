-- Disposable business data for ops-extended.1, installed after operations_hub.sql and inventory.sql.
create view ops.current_region as
    select case when session_user in ('eu_editor','eu_reader') then 'EU'
                when session_user='uk_reader' then 'UK' end as region;

create table ops.region_node (
    id bigint primary key check (id>0), region text not null, parent_id bigint,
    name text not null, kind text not null, owner_name text not null,
    status text not null default 'Active', version bigint not null default 1,
    unique (region,id), foreign key(region,parent_id) references ops.region_node(region,id),
    check (parent_id < id)
);
insert into ops.region_node(id,region,parent_id,name,kind,owner_name) values
    (1,'EU',null,'European operations','Region','Sam Vale'),
    (2,'EU',1,'Distribution','Division','Lee Cove'),
    (3,'EU',2,'Rhine depot','Site','Dana Berg'),
    (4,'EU',1,'Procurement','Division','Ari Cole'),
    (5,'UK',null,'UK operations','Region','Rae North'),
    (6,'UK',5,'Midlands depot','Site','Kim West');

create view ops.regions_view with (security_barrier=true) as
    select n.id,n.version,n.region,n.name,n.kind,n.owner_name,n.status,
           coalesce('R'||n.parent_id,'') as parent_id,coalesce(p.name,'—') as parent,
           (select count(*) from ops.region_node c where c.parent_id=n.id and c.region=n.region) as child_count
    from ops.region_node n join ops.current_region using(region)
    left join ops.region_node p on p.id=n.parent_id and p.region=n.region;

create table ops.monthly_sales (
    id bigint primary key, region text not null, month date not null,
    actual numeric(14,2) not null check (actual>=0), target numeric(14,2) not null check (target>=0),
    version bigint not null default 1, unique(region,month)
);
insert into ops.monthly_sales(id,region,month,actual,target)
    select i,'EU',make_date(2026,i,1),1000.25*i,800+900*i from generate_series(1,9) i;
insert into ops.monthly_sales(id,region,month,actual,target) values (10,'UK','2026-09-01',700.50,750);
create view ops.sales_view with (security_barrier=true) as
    select id,version,region,to_char(month,'YYYY-MM') as month,actual,target
    from ops.monthly_sales join ops.current_region using(region);

-- Each customer/product pair has a stable version even when currently unassigned.
create table ops.customer_product (
    customer bigint not null references ops.customer, id bigint not null references ops.product,
    region text not null, linked boolean not null default false, version bigint not null default 1,
    partition_id text generated always as (region||'/C'||customer::text) stored,
    updated_at timestamptz not null default now(), updated_by text not null default 'seed',
    deleted_at timestamptz, primary key(customer,id)
);
insert into ops.customer_product(customer,id,region,linked)
    select c.id,p.id,c.partition_id,p.id=1 from ops.customer c cross join ops.product p;
create function ops.new_customer_products() returns trigger language plpgsql security definer
    set search_path=pg_catalog as $$
begin
    insert into ops.customer_product(customer,id,region) select new.id,id,new.partition_id from ops.product;
    return new;
end
$$;
create trigger customer_products after insert on ops.customer
    for each row execute function ops.new_customer_products();

alter table ops.customer_product enable row level security;
create policy link_editor on ops.customer_product to eu_editor using (
    region='EU' and exists (select from ops.customer c where c.id=customer and c.partition_id='EU'
        and c.deleted_at is null and c.active)
);
grant select,update(linked,version,updated_at,updated_by) on ops.customer_product to eu_editor;
create view ops.associations_view with (security_barrier=true) as
    select l.id,l.version,l.region,l.customer,l.id as product,l.linked
    from ops.customer_product l join ops.current_region r on r.region=l.region
    join ops.customer c on c.id=l.customer and c.partition_id=l.region and c.deleted_at is null and c.active;
grant select on ops.regions_view,ops.sales_view,ops.associations_view to eu_editor,eu_reader,uk_reader;
