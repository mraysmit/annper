-- The platform's own data: compiled versions, their publication state, submitted operations, jobs and workers.
-- Applications keep their business data in other databases.
do $$
begin
    if current_setting('server_version_num')::integer / 10000 <> 19 then
        raise exception 'annper requires PostgreSQL 19';
    end if;
end $$;

-- One row for each application. A release locks it, and so does the check that a version admits work.
create table publication (
    application varchar(64) primary key,
    revision bigint not null default 0,
    latest_version integer not null default 0
);

-- One preference scope for the first slice: Daily / Orders, no subkey.
create table daily_order_filter (
    subject varchar(255) not null,
    application varchar(64) not null references publication,
    revision bigint not null check (revision > 0),
    digest char(64) not null,
    content text check (octet_length(content) <= 4096),
    primary key (subject, application)
);

create table workspace_notice (
    id uuid primary key default gen_random_uuid(),
    application varchar(64) not null references publication,
    recipient varchar(255),
    kind text not null check (kind in ('notification','dialogNotice')),
    body text not null check (btrim(body) <> '' and length(body) <= 1000),
    priority integer not null default 0,
    starts_at timestamptz not null default now(),
    expires_at timestamptz not null check (expires_at > starts_at)
);
create index notice_window on workspace_notice(application, expires_at);
create table notice_ack (
    notice uuid not null references workspace_notice,
    subject varchar(255) not null,
    acknowledged_at timestamptz not null default now(),
    primary key (notice, subject)
);

create table definition_version (
    application varchar(64) not null references publication,
    version integer not null check (version > 0),
    digest char(64) not null,
    content text not null,
    created_by varchar(255) not null,
    correlation_id uuid not null,
    created_at timestamptz not null default clock_timestamp(),
    primary key (application, version)
);

create table definition_state (
    application varchar(64) not null,
    version integer not null,
    state text not null default 'APPROVED'
        check (state in ('APPROVED', 'PUBLISHED', 'SUPERSEDED', 'WITHDRAWN', 'RETIRED')),
    primary key (application, version),
    foreign key (application, version) references definition_version
);
create unique index one_published_version on definition_state (application) where state = 'PUBLISHED';

create table release_event (
    application varchar(64) not null,
    revision bigint not null,
    version integer not null,
    state text not null,
    reason text not null check (btrim(reason) <> ''),
    changed_by varchar(255) not null,
    correlation_id uuid not null,
    changed_at timestamptz not null default clock_timestamp(),
    primary key (application, revision, version),
    foreign key (application, version) references definition_version
);

create function reject_rewrite() returns trigger language plpgsql as $$
begin
    raise exception 'Immutable record';
end $$;
create trigger protect_versions before update or delete on definition_version
    for each row execute function reject_rewrite();
create trigger protect_events before update or delete on release_event
    for each row execute function reject_rewrite();

create table operation (
    id uuid primary key default gen_random_uuid(),
    subject varchar(255) not null,
    application varchar(64) not null,
    version integer not null,
    publication_revision bigint not null,
    scope varchar(200) not null,
    key uuid not null,
    input_digest char(64) not null,
    expected_rows integer check (expected_rows > 0),
    check_after timestamptz not null default now(),
    check_attempts integer not null default 0,
    correlation_id uuid not null,
    outcome text not null default 'IN_PROGRESS'
        check (outcome in ('IN_PROGRESS', 'COMMITTED', 'REJECTED', 'CONFLICT', 'FAILED', 'UNKNOWN')),
    accepted_at timestamptz not null default clock_timestamp(),
    settled_at timestamptz,
    unique (subject, application, scope, key),
    foreign key (application, version) references definition_version,
    check ((outcome = 'IN_PROGRESS') = (settled_at is null))
);

create index hub_work_due on operation(check_after, accepted_at)
    where application='ops' and scope in ('customers','orders')
        and outcome in ('IN_PROGRESS','UNKNOWN','COMMITTED') and check_attempts < 8;

create table hub_change_event (
    operation_id uuid primary key references operation,
    delivered_at timestamptz not null default clock_timestamp()
);
create table hub_generation (
    dataset text primary key,
    generation bigint not null
);

create table job (
    id uuid primary key default gen_random_uuid(),
    type varchar(100) not null,
    owner varchar(255) not null,
    application varchar(64) not null,
    version integer not null,
    key uuid not null,
    input text not null,
    correlation_id uuid not null,
    state text not null default 'QUEUED'
        check (state in ('QUEUED', 'RUNNING', 'CANCELLATION_REQUESTED', 'SUCCEEDED', 'FAILED', 'CANCELLED', 'OUTCOME_UNKNOWN')),
    attempts integer not null default 0,
    max_attempts integer not null check (max_attempts > 0),
    progress integer not null default 0 check (progress between 0 and 100),
    issue varchar(100),
    worker uuid,
    claim uuid,
    lease_until timestamptz,
    queued_at timestamptz not null default clock_timestamp(),
    started_at timestamptz,
    ended_at timestamptz,
    unique (owner, application, key),
    foreign key (application, version) references definition_version,
    check (attempts <= max_attempts),
    -- Exactly the running jobs have a lease.
    check ((state in ('RUNNING', 'CANCELLATION_REQUESTED')) = (claim is not null and lease_until is not null and worker is not null)),
    check ((claim is null) = (lease_until is null) and (claim is null) = (worker is null))
);
create index job_queue on job (queued_at, id) where state = 'QUEUED';
create index job_leases on job (lease_until) where claim is not null;

create table worker (
    id uuid primary key,
    started_at timestamptz not null default clock_timestamp(),
    last_seen_at timestamptz not null default clock_timestamp()
);

-- Short-lived host state. Never restore live browser sessions from a backup.
create table web_session (
    handle_digest varchar(64) primary key check (handle_digest ~ '^[0-9a-f]{64}$'),
    subject_digest varchar(64),
    encrypted_state text not null check (length(encrypted_state) > 0),
    idle_ms bigint not null check (idle_ms > 0),
    expires_at timestamptz not null,
    absolute_expiry timestamptz not null,
    check (expires_at <= absolute_expiry)
);
create index web_session_expiry on web_session (expires_at);
create index session_subject on web_session(subject_digest);

create table studio_grant (
    subject varchar(255) not null,
    authority text not null,
    proposed_by varchar(255) not null,
    approved_by varchar(255),
    primary key(subject, authority),
    check (subject <> proposed_by and subject <> approved_by and proposed_by <> approved_by)
);
create table studio_draft (
    application varchar(64) primary key,
    generation bigint not null,
    base_revision bigint not null,
    content text not null,
    digest char(64) not null,
    contributors text[] not null,
    areas text[] not null
);
create table studio_review (
    application varchar(64) not null references studio_draft on delete cascade,
    generation bigint not null,
    digest char(64) not null,
    area text not null,
    reviewer varchar(255) not null,
    reason text not null,
    primary key(application, area),
    unique(application, reviewer)
);
create sequence studio_generation;
create table studio_event (
    id bigint generated always as identity primary key,
    happened_at timestamptz not null default clock_timestamp(),
    actor varchar(255) not null,
    correlation_id uuid not null,
    action text not null,
    detail text not null,
    reason text not null
);
create trigger protect_studio_event before update or delete on studio_event
    for each row execute function reject_rewrite();

-- The draft and reviews remain live until the exact scheduled candidate activates.
create table studio_schedule (
    application varchar(64) primary key references studio_draft on delete cascade,
    generation bigint not null,
    base_revision bigint not null,
    digest char(64) not null,
    publisher varchar(255) not null,
    correlation_id uuid not null,
    reason text not null,
    due_at timestamptz not null,
    compiler text not null
);
