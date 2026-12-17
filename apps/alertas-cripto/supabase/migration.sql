-- Alertas cripto: suscripciones push, RSI y configuración privada (solo accede la función con service role).
create table if not exists public.cripto_subs (
  endpoint text primary key, keys jsonb not null,
  coins jsonb not null default '[]', alerts jsonb not null default '[]',
  dirs jsonb not null default '{}', fired jsonb not null default '{}',
  rsi boolean not null default false, updated_at timestamptz not null default now());
create table if not exists public.cripto_rsi (
  sym text primary key, name text, rank int, rsi real, price double precision, zone text, updated_at timestamptz);
create table if not exists public.cripto_config (k text primary key, v text not null);
alter table public.cripto_subs enable row level security;
alter table public.cripto_rsi enable row level security;
alter table public.cripto_config enable row level security;
insert into public.cripto_config (k, v) values ('cron_secret', encode(gen_random_bytes(24), 'hex')) on conflict do nothing;

create extension if not exists pg_cron;
create extension if not exists pg_net;
-- Cada minuto llama a la función (que revisa cada 15 s). dfselxjnkhcgaaoyosrt = id del proyecto.
select cron.schedule('cripto-check', '* * * * *', $$
  select net.http_post(
    url := 'https://dfselxjnkhcgaaoyosrt.supabase.co/functions/v1/alertas',
    headers := jsonb_build_object('Content-Type','application/json','x-cron',(select v from public.cripto_config where k='cron_secret')),
    body := '{"action":"check"}'::jsonb, timeout_milliseconds := 90000)
$$);
