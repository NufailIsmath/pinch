-- What shoppers did with a deal, for the business dashboard. `actor` is a hash that changes
-- every day, kept only so one phone counts once per deal per day.
create table offer_events (
  offer_id text not null,
  kind text not null,
  actor text not null,
  day date not null,
  store text not null,
  title text not null,
  primary key (offer_id, kind, actor, day)
);
create index offer_events_store on offer_events (store, day);
