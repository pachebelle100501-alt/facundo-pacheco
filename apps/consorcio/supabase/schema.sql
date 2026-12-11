-- Consorcio al Día · esquema Supabase
-- Deuda = suma de cargos − suma de pagos (libro de movimientos por unidad).
-- Cada mes se generan solos los cargos de cuota fija (pg_cron, día 1).

create extension if not exists pg_cron;

-- ---------- Tablas ----------
create table config (
  id int primary key default 1 check (id = 1),
  edificio text default 'Consorcio',
  alias text default '', titular text default '', cbu text default '',
  whatsapp text default '',
  dia int default 15 check (dia between 1 and 28),
  recargo numeric default 10 check (recargo between 0 and 100),
  mail_auto boolean default false
);
insert into config (id) values (1);

create table unidades (
  id text primary key,
  orden int default 0,
  cuota_expensas numeric default 0 check (cuota_expensas >= 0),
  cuota_cochera numeric default 0 check (cuota_cochera >= 0),
  activa boolean default true,
  propietario text default ''
);

-- Datos de contacto: solo administración
create table unidades_privado (
  unidad text primary key references unidades(id) on update cascade on delete cascade,
  tel text default '', email text default '',
  ultimo_aviso jsonb
);

create table movimientos (
  id bigint generated always as identity primary key,
  unidad text not null references unidades(id) on update cascade on delete cascade,
  fecha date not null default current_date,
  mes text not null check (mes ~ '^\d{4}-\d{2}$'),
  tipo text not null check (tipo in ('cargo','pago')),
  rubro text not null check (rubro in ('expensas','cochera','extraord','recargo')),
  monto numeric not null check (monto >= 0),
  nota text default '',
  auto boolean default false,
  creado timestamptz default now()
);
create unique index movimientos_auto_uq on movimientos(unidad, mes, rubro) where auto;
create index movimientos_unidad_idx on movimientos(unidad, fecha);

create table meses (id text primary key check (id ~ '^\d{4}-\d{2}$'), titulo text not null);

create table servicios (
  mes text not null references meses(id) on delete cascade,
  id text not null,
  orden int default 0,
  concepto text not null default '',
  monto numeric default 0,
  alias text default '',
  pagado boolean default false,
  fecha date,
  primary key (mes, id)
);

create table comprobantes (
  id text primary key,
  mes text not null, servicio text not null,
  nombre text default '', tipo text default '',
  path text not null,               -- 'legacy/<id>' (archivo estático) o ruta en Storage
  creado timestamptz default now(),
  foreign key (mes, servicio) references servicios(mes, id) on update cascade on delete cascade
);

create table ingresos (
  mes text primary key check (mes ~ '^\d{4}-\d{2}$'),
  items jsonb not null default '[]',
  saldo_anterior numeric
);

create table avisos (
  id bigint generated always as identity primary key,
  unidad text references unidades(id) on update cascade on delete cascade,
  nivel int, monto numeric, canal text default 'whatsapp',
  fecha timestamptz default now()
);

create table admins (user_id uuid primary key references auth.users(id) on delete cascade);

-- ---------- Vista de saldos ----------
create view saldos with (security_invoker = on) as
select u.id as unidad, u.orden, u.cuota_expensas, u.cuota_cochera, u.activa,
  coalesce(sum(case m.tipo when 'cargo' then m.monto else -m.monto end) filter (where m.rubro='expensas'),0) as expensas,
  coalesce(sum(case m.tipo when 'cargo' then m.monto else -m.monto end) filter (where m.rubro='cochera'),0)  as cochera,
  coalesce(sum(case m.tipo when 'cargo' then m.monto else -m.monto end) filter (where m.rubro='extraord'),0) as extraord,
  coalesce(sum(case m.tipo when 'cargo' then m.monto else -m.monto end) filter (where m.rubro='recargo'),0)  as recargo,
  coalesce(sum(case m.tipo when 'cargo' then m.monto else -m.monto end),0) as total
from unidades u left join movimientos m on m.unidad = u.id
group by u.id;

-- ---------- Funciones ----------
create or replace function is_admin() returns boolean
language sql stable security definer set search_path = public as
$$ select exists(select 1 from admins where user_id = auth.uid()) $$;

-- Código de un solo uso para activar la cuenta de administración.
-- Cargar con: insert into codigo_admin values (1, encode(extensions.digest('<CODIGO>','sha256'),'hex'));
create extension if not exists pgcrypto with schema extensions;
create table codigo_admin (id int primary key default 1 check (id=1), hash text not null);
alter table codigo_admin enable row level security; -- sin políticas: nadie lo lee por la API

create or replace function claim_admin(p_codigo text default null) returns boolean
language plpgsql security definer set search_path = public, extensions as $$
begin
  if auth.uid() is null then return false; end if;
  if is_admin() then return true; end if;
  if p_codigo is null then return false; end if;
  if not exists (select 1 from codigo_admin where hash = encode(digest(upper(trim(p_codigo)),'sha256'),'hex')) then return false; end if;
  insert into admins values (auth.uid()) on conflict do nothing;
  delete from codigo_admin where id = 1; -- el código sirve una sola vez
  return true;
end $$;
revoke execute on function claim_admin(text) from public, anon;
grant execute on function claim_admin(text) to authenticated;

-- Genera los cargos fijos del mes (no duplica si ya existen).
create or replace function generar_cargos(p_mes text) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if auth.uid() is not null and not is_admin() then
    raise exception 'Solo administración';
  end if;
  if p_mes !~ '^\d{4}-\d{2}$' then raise exception 'Mes inválido'; end if;
  insert into movimientos (unidad, mes, fecha, tipo, rubro, monto, nota, auto)
  select id, p_mes, (p_mes||'-01')::date, 'cargo', r.rubro, r.monto, r.nota||' '||p_mes, true
  from unidades u
  cross join lateral (values ('expensas', u.cuota_expensas, 'Expensas'),
                             ('cochera',  u.cuota_cochera,  'Cochera')) r(rubro, monto, nota)
  where u.activa and r.monto > 0
  on conflict (unidad, mes, rubro) where auto do nothing;
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function generar_cargos(text) from public, anon;
grant execute on function generar_cargos(text) to authenticated;

-- ---------- Seguridad (RLS) ----------
alter table config enable row level security;
alter table unidades enable row level security;
alter table unidades_privado enable row level security;
alter table movimientos enable row level security;
alter table meses enable row level security;
alter table servicios enable row level security;
alter table comprobantes enable row level security;
alter table ingresos enable row level security;
alter table avisos enable row level security;
alter table admins enable row level security;

do $$ declare t text; begin
  foreach t in array array['config','unidades','movimientos','meses','servicios','comprobantes','ingresos'] loop
    execute format('create policy "lectura publica" on %I for select to anon, authenticated using (true)', t);
  end loop;
  foreach t in array array['config','unidades','unidades_privado','movimientos','meses','servicios','comprobantes','ingresos','avisos'] loop
    execute format('create policy "admin escribe" on %I for all to authenticated using (is_admin()) with check (is_admin())', t);
  end loop;
end $$;
create policy "ve su rol" on admins for select to authenticated using (user_id = auth.uid());

-- ---------- Storage: comprobantes ----------
insert into storage.buckets (id, name, public) values ('comprobantes','comprobantes', true)
on conflict (id) do nothing;
create policy "admin sube comprobantes" on storage.objects for insert to authenticated
  with check (bucket_id = 'comprobantes' and public.is_admin());
create policy "admin borra comprobantes" on storage.objects for delete to authenticated
  using (bucket_id = 'comprobantes' and public.is_admin());

-- ---------- Cargos automáticos: día 1 de cada mes, 03:05 hora Argentina ----------
select cron.schedule('cargos-mensuales', '5 6 1 * *',
  $$select public.generar_cargos(to_char(now() at time zone 'America/Argentina/Buenos_Aires','YYYY-MM'))$$);

-- Tiempo real (la app se actualiza sola cuando cambian los datos)
alter publication supabase_realtime add table config, unidades, movimientos, meses, servicios, comprobantes, ingresos;
