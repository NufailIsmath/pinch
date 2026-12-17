-- Pinch schema. PostGIS powers "offers near me" lookups.
create extension if not exists postgis;

create table users (
  id          uuid primary key default gen_random_uuid(),
  apple_sub   text unique,
  google_sub  text unique,
  email       text,
  name        text,
  watchlist   jsonb not null default '[]',
  saved       jsonb not null default '[]',
  used        jsonb not null default '[]',
  prefs       jsonb,
  changed_at  jsonb not null default '{}',
  created_at  timestamptz not null default now()
);

create table sessions (
  token_hash   text primary key,
  user_id      uuid not null references users(id) on delete cascade,
  created_at   timestamptz not null default now(),
  expires_at   timestamptz not null
);
create index sessions_user_idx on sessions(user_id);

create table devices (
  id                 text primary key,
  user_id            uuid references users(id) on delete set null,
  push_token         text,
  location           jsonb,
  radius_km          real not null default 5,
  interests          text[] not null default '{}',
  watchlist          jsonb not null default '[]',
  alerts             jsonb not null default '[]',
  notified_offer_ids text[] not null default '{}',
  updated_at         timestamptz not null default now()
);
create index devices_user_idx on devices(user_id);

create table social_accounts (
  id             text primary key,
  data           jsonb not null,
  status         text not null,
  last_polled_at bigint
);

-- When each ~5 km cell + category was last searched on the web.
create table area_scans (
  cell       text not null,
  category   text not null,
  fetched_at timestamptz not null,
  primary key (cell, category)
);

-- Every offer Pinch knows about. scope is 'web:<cell>|<category>' or 'social:<account id>'.
create table offers (
  pk          bigserial primary key,
  id          text not null,
  scope       text not null,
  account_id  text references social_accounts(id) on delete cascade,
  position    int not null,
  category    text not null,
  valid_until text,
  lat         double precision,
  lng         double precision,
  location    geography(Point, 4326) generated always as (
                case when lat is not null and lng is not null
                  then st_setsrid(st_makepoint(lng, lat), 4326)::geography end
              ) stored,
  data        jsonb not null,
  found_at    timestamptz not null default now()
);
create index offers_id_idx on offers(id);
create index offers_scope_idx on offers(scope, position);
create index offers_location_idx on offers using gist(location);
create index offers_social_cat_idx on offers(category) where account_id is not null;
