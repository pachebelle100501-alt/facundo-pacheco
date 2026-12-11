-- Suscripciones push de Alertas cripto. Una fila por navegador/celular.
create table if not exists public.cripto_subs (
  endpoint   text primary key,
  keys       jsonb not null,          -- {p256dh, auth}
  coins      jsonb not null default '[]', -- [{t,g,b}]
  alerts     jsonb not null default '[]', -- [{id,c,p,n,on,v}]
  dirs       jsonb not null default '{}', -- "id:v" -> 'abajo'|'arriba'
  fired      jsonb not null default '{}', -- "id" -> v ya avisada
  updated_at timestamptz not null default now()
);
alter table public.cripto_subs enable row level security; -- solo la función (service role) accede

-- Cron cada minuto que llama a la función. Reemplazar <REF> y <CRON_SECRET>.
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.schedule('cripto-check', '* * * * *', $$
  select net.http_post(
    url := 'https://<REF>.supabase.co/functions/v1/alertas',
    headers := '{"Content-Type":"application/json","x-cron":"<CRON_SECRET>"}'::jsonb,
    body := '{"action":"check"}'::jsonb)
$$);
