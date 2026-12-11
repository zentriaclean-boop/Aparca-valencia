-- Endurecimiento contra avisos falsos o en masa. Ejecutar en Supabase > SQL Editor
-- (después de supabase.sql). Es idempotente: se puede ejecutar más de una vez.

create or replace function public.reports_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- 1) Freno global: más de 60 avisos en el último minuto = abuso.
  if (select count(*) from reports where created_at > now() - interval '1 minute') >= 60 then
    raise exception 'spam: demasiados avisos' using errcode = 'P0001';
  end if;

  -- 2) Duplicados: ya hay un aviso a menos de ~25 m en los últimos 3 minutos.
  if exists (
    select 1 from reports
    where created_at > now() - interval '3 minutes'
      and abs(lat - new.lat) < 0.000225   -- ~25 m
      and abs(lng - new.lng) < 0.00029    -- ~25 m a la latitud de València
  ) then
    raise exception 'spam: aviso repetido' using errcode = 'P0001';
  end if;

  -- 3) Limpieza: borra avisos de más de 1 día.
  delete from reports where created_at < now() - interval '1 day';

  new.created_at := now();   -- la fecha la pone siempre el servidor
  return new;
end;
$$;

drop trigger if exists reports_guard on public.reports;
create trigger reports_guard
  before insert on public.reports
  for each row execute function public.reports_guard();

-- La app solo puede leer y crear; nunca modificar ni borrar.
revoke update, delete, truncate on public.reports from anon, authenticated;
