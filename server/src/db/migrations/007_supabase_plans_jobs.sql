-- Sign-in moved to Supabase Auth. The old apple_sub / google_sub columns and sessions table are left unused.
alter table users
  add column auth_id text unique,
  add column providers text[] not null default '{}',
  add column pro_until timestamptz,
  add column billing_event_at bigint not null default 0;

-- Accounts that were deleted: a still-valid token must not bring them back.
create table deleted_accounts (
  auth_id text primary key,
  at      timestamptz not null default now()
);

-- Rate limits and daily quotas, shared by every API copy.
create table counters (
  key        text primary key,
  n          int not null,
  expires_at timestamptz not null
);

-- Short-lived values one request leaves for another.
create table temp_values (
  key        text primary key,
  value      jsonb not null,
  expires_at timestamptz not null
);

-- Slow work, queued by the API and done by the worker.
create table jobs (
  key          text primary key,
  kind         text not null,
  payload      jsonb not null,
  grp          text,                     -- jobs in one group run one at a time, oldest first
  run_after    timestamptz not null default now(),
  locked_until timestamptz,
  again        boolean not null default false,
  attempts     int not null default 0,
  created_at   timestamptz not null default clock_timestamp()
);
create index jobs_due on jobs (created_at);
