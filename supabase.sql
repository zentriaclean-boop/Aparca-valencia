-- Ejecutar en Supabase > SQL Editor. Crea la tabla de avisos "dejo sitio".
create table if not exists public.reports (
  id bigint generated always as identity primary key,
  lat double precision not null check (lat between 39.27 and 39.53),
  lng double precision not null check (lng between -0.44 and -0.27),
  created_at timestamptz not null default now()
);
create index if not exists reports_created_idx on public.reports (created_at desc);

alter table public.reports enable row level security;

-- Cualquiera puede leer avisos de los últimos 15 minutos.
create policy "leer avisos recientes" on public.reports
  for select to anon using (created_at > now() - interval '15 minutes');

-- Cualquiera puede crear un aviso (sin poder fijar la fecha).
create policy "crear avisos" on public.reports
  for insert to anon with check (created_at > now() - interval '1 minute');
