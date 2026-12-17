-- "Still on?" answers from shoppers. One per voter (user or device) per offer.
create table offer_votes (
  offer_id  text not null,
  voter     text not null,
  vote      text not null check (vote in ('valid', 'ended')),
  voted_at  timestamptz not null default now(),
  primary key (offer_id, voter)
);

-- Copies of shared offers, so a link sent on WhatsApp keeps working after the offer leaves the cache.
create table shared_offers (
  offer_id  text primary key,
  data      jsonb not null,
  shared_at timestamptz not null default now()
);
