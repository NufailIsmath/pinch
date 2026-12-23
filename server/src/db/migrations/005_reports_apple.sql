-- "Report this deal", and what a moderator decided about it.
create table offer_reports (
  offer_id   text not null,
  voter      text not null,
  reason     text not null,
  note       text,
  net        text,
  created_at timestamptz not null default now(),
  primary key (offer_id, voter)
);
create table offer_moderation (
  offer_id  text primary key,
  hidden    boolean not null,
  decided_at timestamptz not null default now()
);

-- Sealed (encrypted) Apple refresh token, so deleting an account can revoke Apple's access.
alter table users add column apple_refresh text;
