-- Apply in the business database only. The runtime role needs USAGE on this
-- schema and SELECT and INSERT on both tables. Keep receipts through recovery.
create schema annper_evidence;

create table annper_evidence.receipt (
    operation_id uuid primary key,
    application varchar(64) not null,
    definition_version integer not null,
    subject varchar(255) not null,
    scope varchar(200) not null,
    request_key uuid not null,
    input_digest char(64) not null,
    row_count integer not null check (row_count > 0),
    unique (subject, application, scope, request_key)
);

create table annper_evidence.changed_row (
    operation_id uuid not null references annper_evidence.receipt,
    ordinal integer not null check (ordinal >= 0),
    row_id bigint not null,
    row_version bigint not null,
    primary key (operation_id, ordinal),
    unique (operation_id, row_id)
);
