-- v2: confirmar avisos ("Ya está ocupado" / "Lo he cogido").
-- Ejecutar en Supabase > SQL Editor después de supabase.sql y supabase-hardening.sql. Idempotente.

alter table public.reports add column if not exists closed_at timestamptz;
alter table public.reports add column if not exists closed_kind text;
alter table public.reports drop constraint if exists reports_closed_kind_chk;
alter table public.reports add constraint reports_closed_kind_chk
  check (closed_kind is null or closed_kind in ('ocupado', 'cogido'));

-- Solo se leen avisos recientes y no cerrados.
drop policy if exists "leer avisos recientes" on public.reports;
create policy "leer avisos recientes" on public.reports
  for select to anon using (created_at > now() - interval '15 minutes' and closed_at is null);

-- Cerrar un aviso. La app no tiene permiso UPDATE: solo puede llamar a esta función,
-- que únicamente marca como cerrado un aviso reciente y abierto.
create or replace function public.close_report(p_id bigint, p_kind text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_kind not in ('ocupado', 'cogido') then
    raise exception 'tipo no válido' using errcode = 'P0001';
  end if;
  update reports set closed_at = now(), closed_kind = p_kind
  where id = p_id and closed_at is null and created_at > now() - interval '15 minutes';
end;
$$;
revoke all on function public.close_report(bigint, text) from public;
grant execute on function public.close_report(bigint, text) to anon;

-- El filtro de duplicados ignora avisos ya cerrados (un sitio cogido puede volver a quedar libre).
create or replace function public.reports_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (select count(*) from reports where created_at > now() - interval '1 minute') >= 60 then
    raise exception 'spam: demasiados avisos' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from reports
    where created_at > now() - interval '3 minutes'
      and closed_at is null
      and abs(lat - new.lat) < 0.000225
      and abs(lng - new.lng) < 0.00029
  ) then
    raise exception 'spam: aviso repetido' using errcode = 'P0001';
  end if;
  delete from reports where created_at < now() - interval '1 day';
  new.created_at := now();
  new.closed_at := null;
  new.closed_kind := null;
  return new;
end;
$$;
