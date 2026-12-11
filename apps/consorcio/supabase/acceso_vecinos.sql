-- Acceso de vecinos con WhatsApp + código (pendiente de aplicar).
-- Agrega la opción "exigir ingreso": apagada = todo sigue público como hoy;
-- encendida = solo administración y vecinos con acceso activo ven los datos.
alter table config add column if not exists acceso_privado boolean not null default false;

create or replace function lectura_ok() returns boolean
language sql stable security definer set search_path = public as $$
  select not coalesce((select acceso_privado from config where id = 1), false) or puede_ver()
$$;
grant execute on function lectura_ok() to anon, authenticated;

drop policy if exists "lectura publica" on comprobantes;
drop policy if exists "lectura publica" on meses;
drop policy if exists "lectura publica" on movimientos;
drop policy if exists "lectura publica" on servicios;
create policy "lectura vecinos" on comprobantes for select to anon, authenticated using (lectura_ok());
create policy "lectura vecinos" on meses for select to anon, authenticated using (lectura_ok());
create policy "lectura vecinos" on movimientos for select to anon, authenticated using (lectura_ok());
create policy "lectura vecinos" on servicios for select to anon, authenticated using (lectura_ok());

-- La vista de saldos no respeta RLS (security definer): se filtra acá.
create or replace view saldos with (security_invoker = off) as
 select u.id as unidad, u.orden, u.cuota_expensas, u.cuota_cochera, u.activa,
    coalesce(sum(case m.tipo when 'cargo' then m.monto else -m.monto end) filter (where m.rubro = 'expensas'), 0) as expensas,
    coalesce(sum(case m.tipo when 'cargo' then m.monto else -m.monto end) filter (where m.rubro = 'cochera'), 0) as cochera,
    coalesce(sum(case m.tipo when 'cargo' then m.monto else -m.monto end) filter (where m.rubro = 'extraord'), 0) as extraord,
    coalesce(sum(case m.tipo when 'cargo' then m.monto else -m.monto end) filter (where m.rubro = 'recargo'), 0) as recargo,
    coalesce(sum(case m.tipo when 'cargo' then m.monto else -m.monto end), 0) as total
   from unidades u left join movimientos m on m.unidad = u.id
  where lectura_ok()
  group by u.id;
