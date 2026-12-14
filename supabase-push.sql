-- Notificaciones push: quién está buscando sitio y dónde (destino), y disparo al crear un aviso.
-- Ejecutar en Supabase > SQL Editor después de los SQL anteriores. Idempotente.
-- Requiere además: un secreto de Vault llamado 'push_hook_secret' (mismo valor que el secreto
-- PUSH_HOOK_SECRET de la Edge Function notify-spot).

create table if not exists public.push_watch (
  endpoint   text primary key,
  p256dh     text not null,
  auth       text not null,
  lat        double precision not null check (lat between 39.27 and 39.53),
  lng        double precision not null check (lng between -0.44 and -0.27),
  until      timestamptz not null,
  updated_at timestamptz not null default now()
);
alter table public.push_watch enable row level security;   -- sin políticas: la app no lee ni escribe directo
revoke all on public.push_watch from anon, authenticated;
create index if not exists push_watch_until_idx on public.push_watch (until);

-- La app solo puede registrar/quitar SU suscripción, a través de estas funciones.
create or replace function public.watch_area(
  p_endpoint text, p_p256dh text, p_auth text,
  p_lat double precision, p_lng double precision, p_minutes int default 120)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_endpoint !~ '^https://' or length(p_endpoint) > 1000
     or length(p_p256dh) > 200 or length(p_auth) > 100 then
    raise exception 'suscripción no válida' using errcode = 'P0001';
  end if;
  if (select count(*) from push_watch where updated_at > now() - interval '1 minute') > 300 then
    raise exception 'spam' using errcode = 'P0001';
  end if;
  insert into push_watch (endpoint, p256dh, auth, lat, lng, until, updated_at)
  values (p_endpoint, p_p256dh, p_auth, p_lat, p_lng,
          now() + make_interval(mins => least(greatest(p_minutes, 5), 240)), now())
  on conflict (endpoint) do update
    set p256dh = excluded.p256dh, auth = excluded.auth, lat = excluded.lat, lng = excluded.lng,
        until = excluded.until, updated_at = now();
  delete from push_watch where until < now() - interval '1 hour';
end;
$$;

create or replace function public.unwatch_area(p_endpoint text)
returns void
language sql
security definer
set search_path = public
as $$ delete from push_watch where endpoint = p_endpoint $$;

revoke all on function public.watch_area(text, text, text, double precision, double precision, int) from public;
revoke all on function public.unwatch_area(text) from public;
grant execute on function public.watch_area(text, text, text, double precision, double precision, int) to anon;
grant execute on function public.unwatch_area(text) to anon;

-- Al crear un aviso, llamar a la Edge Function que envía las notificaciones.
create extension if not exists pg_net with schema extensions;

create or replace function public.notify_new_report()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
declare s text;
begin
  select decrypted_secret into s from vault.decrypted_secrets where name = 'push_hook_secret' limit 1;
  if s is null then return new; end if;
  perform net.http_post(
    url     := 'https://pnvrzljxssdrhorvheyk.supabase.co/functions/v1/notify-spot',
    body    := jsonb_build_object('id', new.id, 'lat', new.lat, 'lng', new.lng),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-hook-secret', s)
  );
  return new;
end;
$$;

drop trigger if exists reports_notify on public.reports;
create trigger reports_notify
  after insert on public.reports
  for each row execute function public.notify_new_report();
