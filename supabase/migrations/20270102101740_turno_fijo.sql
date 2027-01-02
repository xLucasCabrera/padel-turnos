-- Etapa 3 · Turno fijo real. Uno o varios días por semana, a nombre de una persona.
-- Cada fecha es una compra como las del turno único: se paga, se mueve, se cancela y entra a la caja con las mismas funciones.
-- La primera se paga al reservar; mientras tanto ya quedan guardadas las otras del mes. Las demás se pagan de a una.
-- No cambia la firma ni quita datos de ninguna función que ya usa el turno único.

/* ───────────── Reglas que se pueden cambiar sin tocar código ───────────── */
alter table club.ajustes
  add column fijo_semanas int not null default 4 check (fijo_semanas between 1 and 8),      -- cuántas fechas de cada día quedan guardadas
  add column fijo_horas int not null default 24 check (fijo_horas between 1 and 72),        -- hasta cuándo se paga o se cambia una fecha
  add column fijo_faltas int not null default 2 check (fijo_faltas between 1 and 10),       -- con cuántas, en el mismo mes, se pierde ese día
  add column fijo_impaga_es_falta boolean not null default true,                            -- propuesta nuestra, falta confirmarla
  add column fijo_renueva boolean not null default true;                                    -- propuesta nuestra: sigue solo, semana a semana

/* ───────────── Tablas ───────────── */
create table club.fijos (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique,       -- con este y el celular se vuelve a entrar desde otro aparato
  titular text not null,
  telefono text not null,
  estado text not null default 'pagando' check (estado in ('pagando', 'activo', 'liberado', 'baja')), -- liberado: nunca se pagó la primera fecha
  creado_por uuid references club.personal,
  cliente text,
  creado_at timestamptz not null default now(),
  activo_at timestamptz,
  baja_at timestamptz,
  baja_motivo text
);
create index fijos_telefono on club.fijos (telefono);
create index fijos_estado on club.fijos (estado) where estado in ('pagando', 'activo');
create table club.fijo_llaves (
  llave_hash text primary key check (llave_hash ~ '^[0-9a-f]{64}$'),
  fijo_id uuid not null references club.fijos,
  creada_at timestamptz not null default now()
);
create index fijo_llaves_fijo on club.fijo_llaves (fijo_id);
create table club.fijo_dias (
  id bigint generated always as identity primary key,
  fijo_id uuid not null references club.fijos,
  dia int not null check (dia between 0 and 6), -- 0 = domingo
  hora time not null,
  lugar int not null,                -- su lugar en el sorteo: con la semana, dice qué cancha le toca
  baja_at timestamptz,
  baja_motivo text
);
create index fijo_dias_fijo on club.fijo_dias (fijo_id);
-- Tantos fijos por horario como canchas, y nunca dos en el mismo lugar.
create unique index fijo_dias_lugar on club.fijo_dias (dia, hora, lugar) where baja_at is null;

alter table club.compras
  add column fijo_id uuid references club.fijos,
  add column fijo_dia_id bigint references club.fijo_dias,
  add column fecha_fija date,        -- la fecha que le tocaba; no cambia aunque el turno se pase a otro día
  add column pagar_hasta timestamptz,
  add column falta text check (falta in ('no_vino', 'no_pago')),
  add constraint compras_fijo_entero check ((fijo_id is null) = (fijo_dia_id is null) and (fijo_id is null) = (fecha_fija is null) and (fijo_id is null) = (pagar_hasta is null)),
  drop constraint compras_estado_check,
  -- agendada: fecha de un turno fijo que ocupa la cancha y todavía no se pagó
  add constraint compras_estado_check check (estado in ('agendada', 'pagando', 'verificando', 'confirmada', 'por_aceptar', 'a_resolver', 'liberada', 'cancelada'));
create unique index compras_fecha_fija on club.compras (fijo_dia_id, fecha_fija);
create index compras_fijo on club.compras (fijo_id, inicia_at) where fijo_id is not null;
create index compras_agendadas on club.compras (pagar_hasta) where estado = 'agendada';
alter table club.pendientes
  drop constraint pendientes_tipo_check,
  add constraint pendientes_tipo_check check (tipo in ('verificar_pago', 'pago_a_resolver', 'aprobar_devolucion', 'devolucion_fallida',
    'devolver_en_terminal', 'devuelto_afuera', 'contracargo', 'diferencia_caja', 'faltas_fijo'));

/* ───────────── Piezas internas ───────────── */

create function club.codigo_nuevo() returns text language plpgsql set search_path = '' as $$
declare cod text;
begin
  loop
    select string_agg(substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', 1 + get_byte(b, i) % 31, 1), '') into cod
      from (select uuid_send(gen_random_uuid()) b) x, unnest(array[0, 1, 2, 3, 4, 5]) i;
    exit when not exists (select 1 from club.compras where codigo = cod) and not exists (select 1 from club.fijos where codigo = cod);
  end loop;
  return cod;
end $$;

/** Las próximas `p_n` fechas de un día y horario que todavía no empezaron. */
create function club.proximas(p_dia int, p_hora time, p_n int) returns setof date language sql stable set search_path = '' as $$
  select f from (select club.dia_de(now()) + i f from generate_series(0, 7 * p_n + 6) i) x
  where extract(dow from f) = p_dia and club.momento(f, p_hora) > now() order by f limit p_n $$;

create function club.cancha_libre(p_cancha text, p_ini timestamptz, p_fin timestamptz) returns boolean language sql stable set search_path = '' as $$
  select not exists (select 1 from club.ocupaciones where soltada_at is null and cancha_id = p_cancha and durante && tstzrange(p_ini, p_fin)) $$;

/** En fila por cancha y día, igual que club.ocupar: lo que se ve libre después de esto sigue libre hasta terminar. */
create function club.fila(p_fecha date) returns void language sql set search_path = '' as $$
  select pg_advisory_xact_lock(hashtextextended('cancha:' || id || p_fecha, 0)) from (select id from club.canchas where activa order by id) k $$;

/** Guarda una fecha del fijo en la cancha que le toca. Cada semana es la siguiente: pasa por todas antes de repetir. Si esa está
    tomada, va la que hace más que no le toca. null: no queda ninguna. */
create function club.fijo_agendar(f club.fijos, d club.fijo_dias, p_fecha date) returns uuid language plpgsql set search_path = '' as $$
declare a club.ajustes; n club.negocios; c club.compras; k text; ini timestamptz := club.momento(p_fecha, d.hora); fin timestamptz; hasta timestamptz;
begin
  select * into a from club.ajustes;
  select * into n from club.negocios where id = 'canchas';
  fin := ini + a.duracion;
  perform club.fila(p_fecha);
  select x.id into k from (select id, row_number() over (order by orden, id) - 1 i, count(*) over () n from club.canchas where activa) x
    where club.cancha_libre(x.id, ini, fin)
    order by (x.i = (d.lugar + (p_fecha - date '2024-01-01') / 7) % x.n) desc,
      (select max(fecha_fija) from club.compras where fijo_dia_id = d.id and cancha_id = x.id) nulls first, random() limit 1;
  if k is null then return null; end if;
  -- Una fecha muy cercana igual tiene un rato para pagarse
  hasta := greatest(ini - make_interval(hours => a.fijo_horas), least(now() + interval '2 hours', ini));
  insert into club.compras (codigo, llave_hash, negocio, vendedor_id, cancha_id, inicia_at, termina_at, titular, telefono, importe, origen, creada_por, cliente,
    estado, vence_at, fijo_id, fijo_dia_id, fecha_fija, pagar_hasta)
  values (club.codigo_nuevo(), encode(sha256(uuid_send(gen_random_uuid()) || uuid_send(gen_random_uuid())), 'hex'), n.id, n.vendedor_id, k, ini, fin, f.titular, f.telefono,
    club.precio('cancha', p_fecha), case when f.creado_por is null then 'web' else 'recepcion' end, f.creado_por, f.cliente,
    'agendada', hasta, f.id, d.id, p_fecha, hasta) returning * into c;
  if not club.ocupar(c) then perform club.error('ocupado'); end if;
  perform club.anotar(null, 'agendada', c.id, jsonb_build_object('fijo', f.id, 'cancha', k));
  return c.id;
end $$;

/** Ese día deja de ser del titular. Lo pagado se respeta; lo que no se pagó queda libre. Sin días, termina el turno fijo. */
create function club.fijo_bajar_dia(p_dia bigint, p_motivo text, p_actor uuid default null) returns void language plpgsql set search_path = '' as $$
declare d club.fijo_dias; x uuid;
begin
  update club.fijo_dias set baja_at = now(), baja_motivo = p_motivo where id = p_dia and baja_at is null returning * into d;
  if not found then return; end if;
  perform club.listo('faltas_fijo', t.clave, p_motivo, p_actor) from club.pendientes t where t.tipo = 'faltas_fijo' and t.cerrado_at is null and t.clave like d.id || ':%';
  for x in update club.compras set estado = 'liberada' where fijo_dia_id = d.id and estado = 'agendada' returning id loop
    perform club.soltar(x);
    perform club.anotar(p_actor, 'liberada', x, jsonb_build_object('por', p_motivo));
  end loop;
  if not exists (select 1 from club.fijo_dias where fijo_id = d.fijo_id and baja_at is null) then
    update club.fijos set estado = case when estado = 'pagando' then 'liberado' else 'baja' end, baja_at = now(), baja_motivo = p_motivo where id = d.fijo_id and estado in ('pagando', 'activo');
  end if;
  perform club.anotar(p_actor, 'fijo_dia_de_baja', null, jsonb_build_object('fijo', d.fijo_id, 'dia', d.dia, 'hora', d.hora, 'motivo', p_motivo));
end $$;

/** Las faltas se cuentan por día de la semana y por mes. */
create function club.faltas(p_dia bigint, p_fecha date) returns int language sql stable set search_path = '' as $$
  select count(*)::int from club.compras where fijo_dia_id = p_dia and falta is not null and date_trunc('month', fecha_fija) = date_trunc('month', p_fecha) $$;
/** La falta que llega al límite no libera sola: recepción la confirma en Pendientes, por si una se cargó mal. */
create function club.fijo_contar_faltas(p_dia bigint, p_fecha date, p_compra uuid) returns void language plpgsql set search_path = '' as $$
declare n int := club.faltas(p_dia, p_fecha); clave text := p_dia || ':' || to_char(p_fecha, 'YYYY-MM'); d club.fijo_dias;
begin
  select * into d from club.fijo_dias where id = p_dia;
  if d.baja_at is null and n >= (select fijo_faltas from club.ajustes) then
    perform club.avisar('faltas_fijo', clave, 'Confirmar si pierde el turno fijo de los '
      || (array['domingos', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábados'])[d.dia + 1] || ' a las ' || to_char(d.hora, 'HH24:MI') || ': ' || n || ' faltas en el mes', 'recepcion', p_compra);
  else perform club.listo('faltas_fijo', clave, 'ya no llega al límite de faltas'); end if;
end $$;

/** La primera fecha decide si el turno fijo arranca o se suelta entero, venga el cambio de donde venga. */
create function club.compra_de_fijo() returns trigger language plpgsql set search_path = '' as $$
declare x bigint;
begin
  if new.estado = 'confirmada' then
    if new.falta = 'no_pago' then
      update club.compras set falta = null where id = new.id;
      perform club.fijo_contar_faltas(new.fijo_dia_id, new.fecha_fija, new.id);
    end if;
    update club.fijos set estado = 'activo', activo_at = now() where id = new.fijo_id and estado = 'pagando';
    if found then -- si el primer pago tardó en confirmarse, las otras fechas no se pierden por eso
      update club.compras set pagar_hasta = greatest(pagar_hasta, least(now() + interval '2 hours', inicia_at)) where fijo_id = new.fijo_id and estado = 'agendada';
      perform club.anotar(null, 'fijo_activo', new.id, jsonb_build_object('fijo', new.fijo_id));
    end if;
  elsif new.estado = 'liberada' and exists (select 1 from club.fijos where id = new.fijo_id and estado = 'pagando') then
    for x in select id from club.fijo_dias where fijo_id = new.fijo_id and baja_at is null order by id loop
      perform club.fijo_bajar_dia(x, 'no se completó el primer pago');
    end loop;
  end if;
  return null;
end $$;
create trigger compras_de_fijo after update of estado on club.compras for each row
  when (new.fijo_id is not null and old.estado is distinct from new.estado and old.estado <> 'agendada') execute function club.compra_de_fijo();

/** Igual que antes para el turno único. Una fecha de un fijo que todavía está a tiempo no se pierde porque falló un intento de pago. */
create or replace function club.liberar(p_compra uuid, p_actor uuid, p_por text) returns void language plpgsql set search_path = '' as $$
declare c club.compras; sigue boolean;
begin
  select * into c from club.compras where id = p_compra;
  sigue := exists (select 1 from club.fijos f join club.fijo_dias d on d.fijo_id = f.id where f.id = c.fijo_id and f.estado = 'activo' and d.id = c.fijo_dia_id and d.baja_at is null);
  perform club.listo('verificar_pago', p_compra::text, p_por, p_actor);
  if sigue and c.estado in ('pagando', 'verificando', 'a_resolver') and c.pagar_hasta > now() then
    update club.compras set estado = 'agendada', vence_at = pagar_hasta where id = p_compra;
    perform club.anotar(p_actor, 'sigue_sin_pagar', p_compra, jsonb_build_object('por', p_por));
    return;
  end if;
  -- Es falta solo si tuvo el plazo completo para pagarla
  sigue := sigue and c.estado in ('agendada', 'pagando', 'verificando')
    and (select fijo_impaga_es_falta and c.pagar_hasta <= c.inicia_at - make_interval(hours => fijo_horas) from club.ajustes);
  update club.compras set estado = 'liberada', falta = case when sigue then 'no_pago' end where id = p_compra;
  perform club.soltar(p_compra);
  perform club.anotar(p_actor, 'liberada', p_compra, jsonb_build_object('por', p_por));
  if sigue then perform club.fijo_contar_faltas(c.fijo_dia_id, c.fecha_fija, c.id); end if;
end $$;

/** Igual que antes, con dos casos del turno fijo: un pago que entra con la fecha "agendada" la confirma (lo demoró Mercado Pago), y
    si el turno fijo ya se soltó entero, se devuelve en vez de recuperar una fecha suelta. */
create or replace function club.recibir_pago(c club.compras, g club.pagos, p_problema text) returns text language plpgsql set search_path = '' as $$
declare final text; sin_fijo boolean := exists (select 1 from club.fijos where id = c.fijo_id and estado in ('liberado', 'baja'));
begin
  if c.estado in ('agendada', 'pagando', 'verificando') then
    -- Un importe que no coincide o un turno ya empezado nunca se confirman solos.
    final := case when p_problema is not null or c.inicia_at <= now() then 'a_resolver' else 'confirmada' end;
  elsif c.estado = 'liberada' and not sin_fijo and p_problema is null and c.inicia_at > now() and club.ocupar(c) then
    final := case when c.avisada_at is null then 'confirmada' else 'por_aceptar' end;
  else
    perform club.devolver(g.id, case
      when c.estado in ('confirmada', 'por_aceptar', 'a_resolver') then 'se pagó dos veces'
      when c.estado = 'cancelada' then 'el pago entró con el turno cancelado'
      when c.inicia_at <= now() then 'el pago entró con el turno ya empezado'
      when p_problema is not null then p_problema
      when sin_fijo then 'el pago entró tarde y el turno fijo ya se había liberado'
      else 'el pago entró tarde y el turno ya era de otro' end, null, true);
    return c.estado;
  end if;

  update club.compras set estado = final,
    confirmada_at = case when final = 'confirmada' then now() end,
    aceptar_hasta = case when final = 'por_aceptar'
      then least(now() + make_interval(mins => (select minutos_aceptar from club.ajustes)), c.inicia_at) end
  where id = c.id;
  perform club.listo('verificar_pago', c.id::text, 'llegó el pago');
  if final = 'a_resolver' then
    if p_problema is not null then update club.pagos set estado = 'observado' where id = g.id; end if;
    perform club.avisar('pago_a_resolver', c.id::text,
      'Decidir un pago: ' || coalesce(p_problema, 'entró con el turno ya empezado'), 'recepcion', c.id, g.importe);
  end if;
  perform club.anotar(g.cargado_por, 'pago_' || final, c.id, jsonb_build_object('pago', g.id, 'medio', g.medio, 'importe', g.importe, 'problema', p_problema));
  return final;
end $$;

/** Igual que antes, con tres datos más: de qué turno fijo es, hasta cuándo se paga y si fue falta. */
create or replace function club.compra_json(c club.compras) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', c.id, 'codigo', c.codigo, 'estado', c.estado, 'cancha', k.nombre, 'cancha_id', c.cancha_id,
    'dia', club.dia_de(c.inicia_at), 'hora', club.hora_de(c.inicia_at), 'hasta', club.hora_de(c.termina_at), 'inicia_at', c.inicia_at,
    'titular', c.titular, 'importe', c.importe, 'vence_at', c.vence_at, 'aceptar_hasta', c.aceptar_hasta, 'cancelo', c.cancelo,
    'devolucion', (select d.estado from club.devoluciones d join club.pagos g on g.id = d.pago_id
      where g.compra_id = c.id and d.estado <> 'rechazada' order by d.creada_at desc limit 1),
    'fijo', c.fijo_id, 'pagar_hasta', c.pagar_hasta, 'falta', c.falta)
  from club.canchas k where k.id = c.cancha_id $$;

create function club.fijo_json(f club.fijos) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', f.id, 'codigo', f.codigo, 'estado', f.estado, 'titular', f.titular, 'baja_motivo', f.baja_motivo,
    'primera', (select id from club.compras where fijo_id = f.id order by fecha_fija limit 1),
    'horas', a.fijo_horas, 'max_faltas', a.fijo_faltas, 'impaga_es_falta', a.fijo_impaga_es_falta, 'renueva', a.fijo_renueva,
    'dias', (select jsonb_agg(jsonb_build_object('dia', d.dia, 'hora', to_char(d.hora, 'HH24:MI'), 'baja', d.baja_motivo, 'faltas', club.faltas(d.id, club.dia_de(now())))
      order by (d.dia + 6) % 7) from club.fijo_dias d where d.fijo_id = f.id),
    'fechas', (select coalesce(jsonb_agg(club.compra_json(c) || jsonb_build_object('se_puede_cambiar',
        c.estado = 'confirmada' and c.inicia_at >= now() + make_interval(hours => a.fijo_horas)) order by c.inicia_at), '[]')
      from club.compras c where c.fijo_id = f.id and c.termina_at > now() - interval '7 days'))
  from club.ajustes a $$;

create function club.fijo_de(p_llave_hash text) returns club.fijos language plpgsql stable set search_path = '' as $$
declare f club.fijos;
begin
  select x.* into f from club.fijo_llaves l join club.fijos x on x.id = l.fijo_id where l.llave_hash = p_llave_hash;
  if not found then perform club.error('no_existe'); end if;
  return f;
end $$;

/* ───────────── Lo que usa la web ───────────── */

/** Para cada día y horario: si queda lugar para un fijo y en qué fechas de este mes hay cancha. */
create function public.fijo_disponibles() returns jsonb language plpgsql stable set search_path = '' as $$
declare a club.ajustes; hoy date := club.dia_de(now()); n int;
begin
  select * into a from club.ajustes;
  select count(*) into n from club.canchas where activa;
  return jsonb_build_object('hoy', hoy, 'precio', club.precio('cancha', hoy), 'minutos', extract(epoch from a.duracion)::int / 60, 'reserva', a.minutos_reserva,
    'horas', a.fijo_horas, 'max_faltas', a.fijo_faltas, 'impaga_es_falta', a.fijo_impaga_es_falta, 'renueva', a.fijo_renueva,
    'prueba', (select v.ficticio from club.negocios x join club.vendedores v on v.id = x.vendedor_id where x.id = 'canchas'),
    'dias', (select jsonb_agg(jsonb_build_object('dia', w, 'horas', (
        select jsonb_agg(jsonb_build_object('hora', to_char(h, 'HH24:MI'), 'fechas', case
          when (select count(*) from club.fijo_dias where dia = w and hora = h and baja_at is null) >= n then '[]'::jsonb
          else (select coalesce(jsonb_agg(jsonb_build_object('dia', f, 'precio', club.precio('cancha', f)) order by f), '[]') from club.proximas(w, h, a.fijo_semanas) f
            where exists (select 1 from club.canchas k where k.activa and club.cancha_libre(k.id, club.momento(f, h), club.momento(f, h) + a.duracion))) end) order by h)
        from unnest(a.horarios) h)) order by w) from generate_series(0, 6) w));
end $$;

create function public.fijo_ver(p_llave_hash text) returns jsonb language plpgsql set search_path = '' as $$
declare f club.fijos;
begin
  f := club.fijo_de(p_llave_hash);
  update club.compras set avisada_at = now() where fijo_id = f.id and estado = 'liberada' and avisada_at is null;
  return club.fijo_json(f);
end $$;

/**
 * Guarda el horario y todas las fechas del mes, y deja la primera 10 minutos para pagar.
 * p_dias: [{ "dia": 1, "hora": "20:00" }]. p_primera: la primera fecha que vio la persona; si cambió, se le avisa antes de cobrarle.
 */
create function public.fijo_crear(p_dias jsonb, p_primera date, p_titular text, p_telefono text, p_importe numeric, p_llave_hash text,
  p_cliente text default null, p_personal uuid default null) returns jsonb language plpgsql set search_path = '' as $$
declare a club.ajustes; f club.fijos; d club.fijo_dias; c club.compras; x record; lug int; n int; dia_f date; alguna boolean;
begin
  select * into a from club.ajustes;
  if p_personal is not null then
    perform club.exigir(p_personal, 'duena', 'recepcion');
    if not a.venta_en_recepcion then perform club.error('sin_venta_en_recepcion'); end if;
  end if;
  if length(btrim(coalesce(p_titular, ''))) not between 2 and 60 or coalesce(p_telefono, '') !~ '^\+?\d{8,15}$' or coalesce(p_llave_hash, '') !~ '^[0-9a-f]{64}$'
    or jsonb_typeof(p_dias) is distinct from 'array' or jsonb_array_length(p_dias) not between 1 and 7 then perform club.error('datos_invalidos'); end if;
  perform pg_advisory_xact_lock(hashtextextended('persona:' || p_telefono, 0));
  perform pg_advisory_xact_lock(hashtextextended('fijos', 0)); -- de a uno: así los lugares y las canchas del mes salen juntos

  select y.* into f from club.fijo_llaves l join club.fijos y on y.id = l.fijo_id where l.llave_hash = p_llave_hash;
  if found then
    if (select jsonb_agg(jsonb_build_object('dia', dia, 'hora', to_char(hora, 'HH24:MI')) order by dia) from club.fijo_dias where fijo_id = f.id)
      = (select jsonb_agg(jsonb_build_object('dia', (e->>'dia')::int, 'hora', e->>'hora') order by (e->>'dia')::int) from jsonb_array_elements(p_dias) e) then return club.fijo_json(f); end if;
    perform club.error('llave_usada');
  end if;
  if exists (select 1 from jsonb_array_elements(p_dias) e where coalesce(e->>'dia', '') !~ '^[0-6]$' or not exists (select 1 from unnest(a.horarios) h where to_char(h, 'HH24:MI') = e->>'hora'))
    or (select count(distinct e->>'dia') from jsonb_array_elements(p_dias) e) <> jsonb_array_length(p_dias) then perform club.error('horario_invalido'); end if;
  if p_personal is null and ((select count(*) from club.compras where estado = 'pagando' and telefono = p_telefono) >= 2
    or (select count(*) from club.fijos where estado = 'pagando' and cliente = p_cliente) >= 2) then perform club.error('demasiadas_reservas'); end if;

  insert into club.fijos (codigo, titular, telefono, creado_por, cliente) values (club.codigo_nuevo(), btrim(p_titular), p_telefono, p_personal, p_cliente) returning * into f;
  insert into club.fijo_llaves (llave_hash, fijo_id) values (p_llave_hash, f.id);
  select count(*) into n from club.canchas where activa;
  for x in select (e->>'dia')::int dia, (e->>'hora')::time hora from jsonb_array_elements(p_dias) e order by 1 loop
    select i into lug from generate_series(0, n - 1) i where not exists (
      select 1 from club.fijo_dias where dia = x.dia and hora = x.hora and lugar = i and baja_at is null) order by random() limit 1;
    if lug is null then perform club.error('ocupado', jsonb_build_object('dia', x.dia)); end if;
    insert into club.fijo_dias (fijo_id, dia, hora, lugar) values (f.id, x.dia, x.hora, lug) returning * into d;
    alguna := false;
    for dia_f in select * from club.proximas(x.dia, x.hora, a.fijo_semanas) loop
      alguna := club.fijo_agendar(f, d, dia_f) is not null or alguna;
    end loop;
    if not alguna then perform club.error('ocupado', jsonb_build_object('dia', x.dia)); end if;
  end loop;

  select * into c from club.compras where fijo_id = f.id order by inicia_at, id limit 1;
  if c.fecha_fija is distinct from p_primera then perform club.error('cambio_la_fecha', jsonb_build_object('primera', c.fecha_fija)); end if;
  if c.importe is distinct from p_importe then perform club.error('cambio_el_precio', jsonb_build_object('precio', c.importe)); end if;
  update club.compras set estado = 'pagando', vence_at = now() + make_interval(mins => a.minutos_reserva) where id = c.id;
  perform club.anotar(p_personal, 'fijo_reservado', c.id, jsonb_build_object('fijo', f.id, 'dias', p_dias));
  return club.fijo_json(f);
end $$;

/** Volver a entrar desde otro aparato, con el código y el celular. Agrega una llave; las anteriores siguen sirviendo. */
create function public.fijo_entrar(p_codigo text, p_telefono text, p_llave_hash text) returns jsonb language plpgsql set search_path = '' as $$
declare f club.fijos;
begin
  select * into f from club.fijos where codigo = upper(btrim(p_codigo)) and telefono = p_telefono and estado <> 'liberado';
  if not found then perform club.error('no_existe'); end if;
  insert into club.fijo_llaves (llave_hash, fijo_id) values (p_llave_hash, f.id);
  return club.fijo_json(f);
end $$;

/** La llave de una de sus fechas: con ella el servidor usa las mismas funciones del turno único. Nunca sale a la pantalla. */
create function public.fijo_fecha(p_llave_hash text, p_compra uuid) returns text language plpgsql stable set search_path = '' as $$
declare f club.fijos; h text;
begin
  f := club.fijo_de(p_llave_hash);
  select llave_hash into h from club.compras where id = p_compra and fijo_id = f.id;
  if h is null then perform club.error('no_existe'); end if;
  return h;
end $$;

/** De "agendada" a 10 minutos para pagar. Los cobros viejos de esa fecha quedan reemplazados: no se manda a nadie a un link vencido. */
create function club.fijo_a_pagar(c club.compras, p_origen text) returns void language plpgsql set search_path = '' as $$
begin
  if c.pagar_hasta <= now() or c.inicia_at <= now() or not exists (select 1 from club.fijos where id = c.fijo_id and estado = 'activo') then perform club.error('paso_el_plazo'); end if;
  update club.cobros_mp set reemplazado_at = now() where compra_id = c.id and cerrado_at is null and reemplazado_at is null;
  update club.compras set estado = 'pagando', origen = p_origen, vence_at = now() + make_interval(mins => (select minutos_reserva from club.ajustes)) where id = c.id;
end $$;
create function public.fijo_pagar(p_llave_hash text, p_compra uuid) returns text language plpgsql set search_path = '' as $$
declare h text := public.fijo_fecha(p_llave_hash, p_compra); c club.compras;
begin
  select * into c from club.compras where id = p_compra for update;
  if c.estado = 'agendada' then perform club.fijo_a_pagar(c, 'web'); end if;
  return h; -- en cualquier otro estado, abrir el cobro decide
end $$;

/** Una fecha pagada pasa a otro día y horario, con aviso previo. El pago no se toca y la cancha la sortea el club. */
create function public.fijo_cambiar(p_llave_hash text, p_compra uuid, p_dia date, p_hora text) returns jsonb language plpgsql set search_path = '' as $$
declare a club.ajustes; antes club.compras; c club.compras; k text; ini timestamptz; hoy date := club.dia_de(now());
begin
  perform public.fijo_fecha(p_llave_hash, p_compra);
  select * into a from club.ajustes;
  select * into antes from club.compras where id = p_compra for update;
  if p_dia is null or p_dia < hoy or p_dia > hoy + a.dias_adelante then perform club.error('fuera_de_fecha'); end if;
  if not exists (select 1 from unnest(a.horarios) h where to_char(h, 'HH24:MI') = p_hora) then perform club.error('horario_invalido'); end if;
  ini := club.momento(p_dia, p_hora::time);
  if antes.inicia_at = ini then return club.compra_json(antes); end if; -- doble toque
  if antes.estado <> 'confirmada' or not exists (select 1 from club.pagos where compra_id = antes.id and estado = 'valido') then perform club.error('no_se_puede_mover'); end if;
  if antes.inicia_at < now() + make_interval(hours => a.fijo_horas) then perform club.error('tarde_para_cambiar', jsonb_build_object('horas', a.fijo_horas)); end if;
  if ini <= now() then perform club.error('ya_empezo'); end if;
  perform club.fila(p_dia);
  select id into k from club.canchas where activa and club.cancha_libre(id, ini, ini + a.duracion) order by random() limit 1;
  if k is null then perform club.error('ocupado'); end if;
  perform club.soltar(antes.id);
  update club.compras set cancha_id = k, inicia_at = ini, termina_at = ini + a.duracion where id = antes.id returning * into c;
  if not club.ocupar(c) then perform club.error('ocupado'); end if;
  perform club.anotar(null, 'cambiada_de_dia', c.id, jsonb_build_object('motivo', 'la cambió la persona',
    'antes', jsonb_build_object('cancha', antes.cancha_id, 'inicia_at', antes.inicia_at), 'ahora', jsonb_build_object('cancha', k, 'inicia_at', ini)));
  return club.compra_json(c);
end $$;

/** La persona no sigue: sus fechas pagas quedan, las demás se sueltan. */
create function club.fijo_terminar(p_fijo uuid, p_motivo text, p_actor uuid) returns void language plpgsql set search_path = '' as $$
declare x bigint;
begin
  for x in select id from club.fijo_dias where fijo_id = p_fijo and baja_at is null order by id loop perform club.fijo_bajar_dia(x, p_motivo, p_actor); end loop;
end $$;
create function public.fijo_dejar(p_llave_hash text) returns jsonb language plpgsql set search_path = '' as $$
declare f club.fijos := club.fijo_de(p_llave_hash);
begin
  if f.estado = 'pagando' then perform club.error('no_corresponde'); end if;
  perform club.fijo_terminar(f.id, 'lo dejó la persona', null);
  return club.fijo_json(club.fijo_de(p_llave_hash));
end $$;

/** Una vez por minuto: suelta las fechas que no se pagaron a tiempo y suma las que siguen, para que siempre haya un mes guardado. */
create function public.fijos_barrido() returns jsonb language plpgsql set search_path = '' as $$
declare a club.ajustes; x uuid; r record; f club.fijos; d club.fijo_dias; sueltas int := 0; nuevas int := 0;
begin
  select * into a from club.ajustes;
  perform pg_advisory_xact_lock(hashtextextended('fijos', 0));
  for x in select c.id from club.compras c join club.fijos y on y.id = c.fijo_id where c.estado = 'agendada' and y.estado = 'activo' and c.pagar_hasta <= now()
      order by c.pagar_hasta limit 200 for update of c skip locked loop
    perform club.liberar(x, null, 'no se pagó a tiempo'); sueltas := sueltas + 1;
  end loop;
  if a.fijo_renueva then
    for r in select e.id dia_id, e.fijo_id, p.fecha from club.fijo_dias e join club.fijos y on y.id = e.fijo_id and y.estado = 'activo'
        cross join lateral club.proximas(e.dia, e.hora, a.fijo_semanas) p(fecha)
        where e.baja_at is null and club.momento(p.fecha, e.hora) > now() + make_interval(hours => a.fijo_horas)
          and not exists (select 1 from club.compras where fijo_dia_id = e.id and fecha_fija = p.fecha)
        order by p.fecha, e.id limit 200 loop
      select * into f from club.fijos where id = r.fijo_id; select * into d from club.fijo_dias where id = r.dia_id;
      if club.fijo_agendar(f, d, r.fecha) is not null then nuevas := nuevas + 1; end if;
    end loop;
  else
    for x in select id from club.fijos y where estado = 'activo' and not exists (select 1 from club.compras where fijo_id = y.id and termina_at > now() and estado not in ('liberada', 'cancelada')) loop
      perform club.fijo_terminar(x, 'terminó el mes', null);
    end loop;
  end if;
  return jsonb_build_object('sueltas', sueltas, 'nuevas', nuevas);
end $$;

/* ───────────── Panel ───────────── */

create function public.fijos_ver(p_personal uuid) returns jsonb language plpgsql stable set search_path = '' as $$
begin
  perform club.exigir(p_personal, 'duena', 'recepcion');
  return (select coalesce(jsonb_agg(club.fijo_json(f) || jsonb_build_object('telefono', f.telefono) order by lower(f.titular), f.creado_at), '[]') from club.fijos f
    where f.estado in ('pagando', 'activo') or f.estado = 'baja' and f.baja_at > now() - interval '30 days');
end $$;

/** Recepción va a cobrar una fecha en el local: queda 10 minutos para pasar la tarjeta y anotar el cupón con posnet_cobrar. */
create function public.fijo_cobrar(p_personal uuid, p_compra uuid) returns jsonb language plpgsql set search_path = '' as $$
declare c club.compras;
begin
  perform club.exigir(p_personal, 'duena', 'recepcion');
  select * into c from club.compras where id = p_compra and fijo_id is not null for update;
  if not found then perform club.error('no_existe'); end if;
  if c.estado = 'agendada' then perform club.fijo_a_pagar(c, 'recepcion');
  elsif c.estado <> 'pagando' or c.origen <> 'recepcion' then perform club.error('no_corresponde'); end if;
  select * into c from club.compras where id = p_compra;
  return club.compra_json(c);
end $$;

/** "No vinieron": pierden esa fecha. Se puede sacar mientras el día siga siendo suyo. */
create function public.fijo_falta(p_personal uuid, p_compra uuid, p_falto boolean) returns jsonb language plpgsql set search_path = '' as $$
declare c club.compras; f club.fijos;
begin
  perform club.exigir(p_personal, 'duena', 'recepcion');
  select * into c from club.compras where id = p_compra and fijo_id is not null for update;
  if not found then perform club.error('no_existe'); end if;
  if c.estado <> 'confirmada' or c.inicia_at > now() or exists (select 1 from club.fijo_dias where id = c.fijo_dia_id and baja_at is not null) then perform club.error('no_corresponde'); end if;
  if (c.falta is not null) is distinct from p_falto then
    update club.compras set falta = case when p_falto then 'no_vino' end where id = c.id;
    perform club.anotar(p_personal, case when p_falto then 'falta' else 'falta_sacada' end, c.id);
    perform club.fijo_contar_faltas(c.fijo_dia_id, c.fecha_fija, c.id);
  end if;
  select * into f from club.fijos where id = c.fijo_id;
  return club.fijo_json(f);
end $$;

/** Recepción decide qué pasa con las faltas del mes: se libera ese día o lo conserva. Otra falta en el mismo mes lo vuelve a preguntar. */
create function public.fijo_faltas_decidir(p_personal uuid, p_id bigint, p_libera boolean, p_motivo text) returns void language plpgsql set search_path = '' as $$
declare t club.pendientes;
begin
  perform club.exigir(p_personal, 'duena', 'recepcion');
  if length(btrim(coalesce(p_motivo, ''))) < 3 then perform club.error('falta_el_motivo'); end if;
  select * into t from club.pendientes where id = p_id and tipo = 'faltas_fijo' and cerrado_at is null for update;
  if not found then perform club.error('ya_no_esta'); end if;
  if p_libera then perform club.fijo_bajar_dia(split_part(t.clave, ':', 1)::bigint, 'por faltas en el mes: ' || btrim(p_motivo), p_personal);
  else
    perform club.listo(t.tipo, t.clave, btrim(p_motivo), p_personal);
    perform club.anotar(p_personal, 'fijo_conserva_el_dia', t.compra_id, jsonb_build_object('motivo', btrim(p_motivo)));
  end if;
end $$;

create function public.fijo_baja(p_personal uuid, p_fijo uuid, p_motivo text) returns void language plpgsql set search_path = '' as $$
begin
  perform club.exigir(p_personal, 'duena', 'recepcion');
  if length(btrim(coalesce(p_motivo, ''))) < 3 then perform club.error('falta_el_motivo'); end if;
  if not exists (select 1 from club.fijos where id = p_fijo and estado = 'activo') then perform club.error('no_corresponde'); end if;
  perform club.fijo_terminar(p_fijo, btrim(p_motivo), p_personal);
end $$;

/** La misma de antes, y además una fecha de turno fijo sin pagar se puede pasar a otra cancha en el mismo horario (falló la suya). */
create or replace function public.compra_mover(p_personal uuid, p_compra uuid, p_cancha text, p_dia date, p_hora text, p_motivo text)
returns jsonb language plpgsql set search_path = '' as $$
declare a club.ajustes; c club.compras; antes club.compras; hoy date := club.dia_de(now()); ini timestamptz;
begin
  perform club.exigir(p_personal, 'duena', 'recepcion');
  if length(btrim(coalesce(p_motivo, ''))) < 3 then perform club.error('falta_el_motivo'); end if;
  select * into a from club.ajustes;
  select * into antes from club.compras where id = p_compra for update;
  if not found then perform club.error('no_existe'); end if;
  if p_hora is null or p_hora !~ '^([01]\d|2[0-3]):[0-5]\d$' then perform club.error('horario_invalido'); end if;
  ini := club.momento(p_dia, p_hora::time);
  if not (antes.estado = 'agendada' and antes.inicia_at is not distinct from ini)
    and (antes.estado <> 'confirmada' or not exists (select 1 from club.pagos where compra_id = antes.id and estado = 'valido')) then perform club.error('no_se_puede_mover'); end if;
  -- Un turno fijo tiene fechas más allá de lo que se vende: en su mismo horario se puede cambiar de cancha igual
  if p_dia is null or p_dia < hoy or (p_dia > hoy + a.dias_adelante and antes.inicia_at <> ini) then perform club.error('fuera_de_fecha'); end if;
  if not exists (select 1 from unnest(a.horarios) h where to_char(h, 'HH24:MI') = p_hora) then perform club.error('horario_invalido'); end if;
  if not exists (select 1 from club.canchas where id = p_cancha and activa) then perform club.error('cancha_invalida'); end if;
  -- Repetir el mismo pedido (doble toque, conexión cortada) no cambia nada
  if antes.cancha_id = p_cancha and antes.inicia_at = ini then return club.compra_json(antes); end if;
  if (case when antes.inicia_at = ini then antes.termina_at <= now() else antes.inicia_at <= now() or ini <= now() end) then perform club.error('ya_empezo'); end if;

  perform club.soltar(antes.id);
  update club.compras set cancha_id = p_cancha, inicia_at = ini, termina_at = ini + (antes.termina_at - antes.inicia_at) where id = antes.id returning * into c;
  if not club.ocupar(c) then perform club.error('ocupado'); end if; -- el error deshace todo lo anterior
  perform club.anotar(p_personal, case when antes.inicia_at = ini then 'cambiada_de_cancha' else 'cambiada_de_dia' end, c.id, jsonb_build_object('motivo', btrim(p_motivo),
    'antes', jsonb_build_object('cancha', antes.cancha_id, 'inicia_at', antes.inicia_at), 'ahora', jsonb_build_object('cancha', c.cancha_id, 'inicia_at', c.inicia_at)));
  return club.compra_json(c);
end $$;

/* ───────────── Permisos: los mismos que el resto ───────────── */
do $$ declare t text; f text; begin
  foreach t in array array['fijos', 'fijo_llaves', 'fijo_dias'] loop
    execute format('alter table club.%I enable row level security', t);
    execute format('revoke all on club.%I from public, anon, authenticated, service_role', t);
    execute format('grant select, insert on club.%I to service_role', t);
  end loop;
  for f in select p.oid::regprocedure::text from pg_proc p where p.pronamespace = 'club'::regnamespace
      or (p.pronamespace = 'public'::regnamespace and p.proname in ('fijo_disponibles', 'fijo_ver', 'fijo_crear', 'fijo_entrar', 'fijo_fecha', 'fijo_pagar',
        'fijo_cambiar', 'fijo_dejar', 'fijos_barrido', 'fijos_ver', 'fijo_cobrar', 'fijo_falta', 'fijo_faltas_decidir', 'fijo_baja')) loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
grant update on club.fijos, club.fijo_dias to service_role;
