-- The network a "still on?" answer came from, as a keyed hash (never the raw address).
-- Answers from signed-out phones on the same network count once, so one person
-- can't hide a live deal by reinstalling the app or making up device ids.
alter table offer_votes add column net text;
