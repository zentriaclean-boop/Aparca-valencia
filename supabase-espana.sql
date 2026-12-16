-- Ampliar a toda España: los avisos y las suscripciones dejan de estar limitados a València.
-- Rectángulo que cubre península, Baleares, Canarias, Ceuta y Melilla. Idempotente.

alter table public.reports   drop constraint if exists reports_lat_check;
alter table public.reports   drop constraint if exists reports_lng_check;
alter table public.reports   drop constraint if exists reports_espana_chk;
alter table public.reports   add  constraint reports_espana_chk
  check (lat between 27.4 and 44.0 and lng between -18.4 and 4.6);

alter table public.push_watch drop constraint if exists push_watch_lat_check;
alter table public.push_watch drop constraint if exists push_watch_lng_check;
alter table public.push_watch drop constraint if exists push_watch_espana_chk;
alter table public.push_watch add  constraint push_watch_espana_chk
  check (lat between 27.4 and 44.0 and lng between -18.4 and 4.6);
