-- Etapa 2 · Un turno único de punta a punta.
-- La base decide si queda lugar y si algo está pagado. Las tablas viven en `club`, un esquema que la API de Supabase no
-- expone; el servidor (Cloudflare) solo puede llamar a las funciones de `public`, con la clave secreta (service_role).
-- Todas las horas se guardan con zona; el día del club es el de Buenos Aires.

create schema if not exists extensions;
create extension if not exists btree_gist with schema extensions;
create schema club;

/* ───────────── Tablas ───────────── */

create table club.vendedores (
  id text primary key,
  nombre text not null,
  cuenta_mp text, -- user_id de Mercado Pago: sin esto no se puede cobrar en línea
  ficticio boolean not null default true
);
create table club.negocios (
  id text primary key,
  nombre text not null,
  vendedor_id text not null references club.vendedores
);
create table club.canchas (
  id text primary key,
  nombre text not null,
  tipo text not null,
  orden int not null,
  activa boolean not null default true
);
create table club.precios (
  servicio text not null,
  desde date not null,
  importe numeric(12,2) not null check (importe > 0),
  primary key (servicio, desde)
);
create table club.ajustes (
  unico boolean primary key default true check (unico),
  horarios time[] not null,
  duracion interval not null default '90 minutes',
  minutos_reserva int not null default 10 check (minutos_reserva between 1 and 60),
  dias_adelante int not null default 14 check (dias_adelante between 1 and 60),
  minutos_aceptar int not null default 30,
  venta_en_recepcion boolean not null default true
);
create table club.personal (
  usuario uuid primary key references auth.users,
  nombre text not null check (length(btrim(nombre)) between 2 and 60),
  rol text not null check (rol in ('duena', 'recepcion', 'barra', 'profe')),
  activo boolean not null default true,
  puede_devolver boolean not null default false,
  tope_devolucion numeric(12,2),
  creado_at timestamptz not null default now()
);

create table club.compras (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique,       -- lo ve la persona y viaja a Mercado Pago como referencia
  llave_hash text not null unique,   -- el link privado; acá solo su huella
  negocio text not null references club.negocios,
  vendedor_id text not null references club.vendedores,
  cancha_id text not null references club.canchas,
  inicia_at timestamptz not null,
  termina_at timestamptz not null check (termina_at > inicia_at),
  titular text not null,
  telefono text not null,
  importe numeric(12,2) not null check (importe > 0),
  origen text not null check (origen in ('web', 'recepcion')),
  creada_por uuid references club.personal,
  cliente text,                      -- huella de la conexión, para frenar abusos
  estado text not null default 'pagando' check (estado in
    ('pagando', 'verificando', 'confirmada', 'por_aceptar', 'a_resolver', 'liberada', 'cancelada')),
  vence_at timestamptz not null,
  avisada_at timestamptz,            -- la persona ya vio que perdió el horario
  aceptar_hasta timestamptz,
  confirmada_at timestamptz,
  cancelada_at timestamptz,
  cancelo text check (cancelo in ('club', 'cliente')),
  motivo text,
  creada_at timestamptz not null default now()
);
create index compras_vencen on club.compras (vence_at) where estado = 'pagando';
create index compras_telefono on club.compras (telefono) where estado = 'pagando';
create index compras_cliente on club.compras (cliente) where estado = 'pagando';
create index compras_en_duda on club.compras (inicia_at) where estado in ('verificando', 'por_aceptar', 'a_resolver');

-- El único calendario por cancha: turnos, clases y cierres se anotan acá y la base rechaza cualquier cruce.
create table club.ocupaciones (
  id bigint generated always as identity primary key,
  cancha_id text not null references club.canchas,
  durante tstzrange not null check (not isempty(durante) and not lower_inf(durante) and not upper_inf(durante)),
  tipo text not null check (tipo in ('turno', 'clase', 'cierre')),
  compra_id uuid references club.compras,
  motivo text,
  soltada_at timestamptz,
  check ((tipo = 'turno') = (compra_id is not null)),
  constraint sin_cruces exclude using gist (cancha_id with =, durante with &&) where (soltada_at is null)
);
create unique index ocupaciones_compra on club.ocupaciones (compra_id) where soltada_at is null;

-- Cada intento de cobro en Mercado Pago. Su id es la clave de idempotencia: repetir el pedido no crea otra orden.
create table club.cobros_mp (
  id uuid primary key default gen_random_uuid(),
  compra_id uuid not null references club.compras,
  orden_mp text unique,
  url text,
  estado text not null default 'nuevo', -- el estado tal cual lo informa Mercado Pago
  detalle text,
  consultas int not null default 0,
  sin_respuesta boolean not null default false,
  proxima_consulta_at timestamptz not null,
  reemplazado_at timestamptz, -- se abrió otro intento; este se sigue vigilando
  cerrado_at timestamptz,     -- ya no puede cambiar solo
  creado_at timestamptz not null default now()
);
create unique index cobros_mp_uno_vivo on club.cobros_mp (compra_id) where cerrado_at is null and reemplazado_at is null;
create index cobros_mp_compra on club.cobros_mp (compra_id);
create index cobros_mp_revisar on club.cobros_mp (proxima_consulta_at) where cerrado_at is null and orden_mp is not null;

create table club.pagos (
  id uuid primary key default gen_random_uuid(),
  compra_id uuid not null references club.compras,
  negocio text not null references club.negocios,
  vendedor_id text not null references club.vendedores,
  medio text not null check (medio in ('mercadopago', 'posnet')),
  cuenta text,                 -- cuenta de Mercado Pago que recibió la plata
  orden_mp text unique,
  terminal text, lote text, cupon text, fecha_cupon date,
  importe numeric(12,2) not null check (importe > 0),
  pagado_at timestamptz not null,
  se_juega date not null,
  acredita_at timestamptz,     -- cuándo llega al banco: Mercado Pago no lo informa en la orden, se completa al conciliar
  dia_caja date not null,
  estado text not null check (estado in ('valido', 'observado', 'a_devolver', 'devuelto')),
  cargado_por uuid references club.personal,
  creado_at timestamptz not null default now(),
  check (case medio when 'mercadopago' then orden_mp is not null and cuenta is not null
         else terminal is not null and lote is not null and cupon is not null and fecha_cupon is not null and cargado_por is not null end),
  -- Dos terminales pueden repetir número de cupón; la misma terminal, lote, cupón y fecha es el mismo cobro.
  constraint cupon_unico unique (terminal, lote, cupon, fecha_cupon)
);
create index pagos_compra on club.pagos (compra_id);
create index pagos_caja on club.pagos (negocio, dia_caja);

create table club.devoluciones (
  id uuid primary key default gen_random_uuid(),
  pago_id uuid not null references club.pagos,
  importe numeric(12,2) not null check (importe > 0),
  motivo text not null,
  estado text not null check (estado in ('pedida', 'aprobada', 'hecha', 'fallida', 'rechazada')),
  pedida_por uuid references club.personal,   -- null = la pidió el sistema
  decidida_por uuid references club.personal,
  ronda int not null default 1,               -- cambia solo cuando una persona reintenta tras un rechazo
  intentos int not null default 0,
  proximo_intento_at timestamptz not null default now(),
  error text,
  comprobante text,
  hecha_at timestamptz,
  dia_caja date,
  creada_at timestamptz not null default now(),
  check ((estado = 'hecha') = (hecha_at is not null and dia_caja is not null))
);
create unique index devoluciones_una_por_pago on club.devoluciones (pago_id) where estado <> 'rechazada';
create index devoluciones_enviar on club.devoluciones (proximo_intento_at) where estado = 'aprobada';
create index devoluciones_caja on club.devoluciones (dia_caja) where estado = 'hecha';

create table club.cierres (
  id bigint generated always as identity primary key,
  negocio text not null references club.negocios,
  dia date not null,
  cerrado_por uuid not null references club.personal,
  cerrado_at timestamptz not null default now(),
  nota text,
  unique (negocio, dia)
);
create table club.cierre_renglones (
  id bigint generated always as identity primary key,
  cierre_id bigint not null references club.cierres,
  medio text not null check (medio in ('mercadopago', 'posnet')),
  esperado numeric(12,2) not null,
  contado numeric(12,2) not null,
  diferencia numeric(12,2) generated always as (contado - esperado) stored,
  unique (cierre_id, medio)
);

create table club.pendientes (
  id bigint generated always as identity primary key,
  tipo text not null check (tipo in ('verificar_pago', 'pago_a_resolver', 'aprobar_devolucion', 'devolucion_fallida',
    'devolver_en_terminal', 'devuelto_afuera', 'contracargo', 'diferencia_caja')),
  clave text not null,
  titulo text not null,
  importe numeric(12,2),
  compra_id uuid references club.compras,
  devolucion_id uuid references club.devoluciones,
  renglon_id bigint references club.cierre_renglones,
  para_rol text not null check (para_rol in ('recepcion', 'duena')),
  responsable uuid references club.personal,
  vence_at timestamptz,
  creado_at timestamptz not null default now(),
  cerrado_at timestamptz,
  cerrado_por uuid references club.personal,
  resolucion text
);
create unique index pendientes_uno_abierto on club.pendientes (tipo, clave) where cerrado_at is null;
create index pendientes_compra on club.pendientes (compra_id);

-- Quién hizo qué. Solo se agrega.
create table club.historial (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor uuid references club.personal, -- null = el sistema o el cliente
  accion text not null,
  compra_id uuid references club.compras,
  datos jsonb not null default '{}'
);
create index historial_compra on club.historial (compra_id);
create function club.no_se_toca() returns trigger language plpgsql set search_path = '' as $$
begin raise exception 'Este registro no se modifica ni se borra'; end $$;
create trigger historial_fijo before update or delete or truncate on club.historial for each statement execute function club.no_se_toca();
create trigger pagos_fijos before delete or truncate on club.pagos for each statement execute function club.no_se_toca();
create trigger cierres_fijos before update or delete or truncate on club.cierres for each statement execute function club.no_se_toca();
create trigger renglones_fijos before update or delete or truncate on club.cierre_renglones for each statement execute function club.no_se_toca();

/* ───────────── Piezas internas ───────────── */

create function club.error(p_codigo text, p_datos jsonb default '{}') returns void language plpgsql set search_path = '' as $$
begin raise exception using errcode = 'NX001', message = p_codigo, detail = p_datos::text; end $$;

create function club.dia_de(p timestamptz) returns date language sql stable set search_path = '' as
$$ select (p at time zone 'America/Argentina/Buenos_Aires')::date $$;
create function club.hora_de(p timestamptz) returns text language sql stable set search_path = '' as
$$ select to_char(p at time zone 'America/Argentina/Buenos_Aires', 'HH24:MI') $$;
create function club.momento(p_dia date, p_hora time) returns timestamptz language sql stable set search_path = '' as
$$ select (p_dia + p_hora) at time zone 'America/Argentina/Buenos_Aires' $$;
create function club.precio(p_servicio text, p_dia date) returns numeric language sql stable set search_path = '' as
$$ select importe from club.precios where servicio = p_servicio and desde <= p_dia order by desde desc limit 1 $$;

create function club.anotar(p_actor uuid, p_accion text, p_compra uuid, p_datos jsonb default '{}') returns void
language sql set search_path = '' as
$$ insert into club.historial (actor, accion, compra_id, datos) values (p_actor, p_accion, p_compra, coalesce(p_datos, '{}')) $$;

/** El acceso se mira en cada pedido: quitarlo vale en el momento. */
create function club.exigir(p_personal uuid, variadic p_roles text[]) returns club.personal
language plpgsql stable set search_path = '' as $$
declare p club.personal;
begin
  select * into p from club.personal where usuario = p_personal and activo;
  if not found then perform club.error('sin_acceso'); end if;
  if p.rol <> all (p_roles) then perform club.error('sin_permiso'); end if;
  return p;
end $$;
create function club.puede_devolver(p club.personal, p_importe numeric) returns boolean language sql immutable set search_path = '' as
$$ select p.rol = 'duena' or (p.puede_devolver and p_importe <= coalesce(p.tope_devolucion, 0)) $$;

/** En qué caja entra algo que pasó en ese momento. Una caja cerrada no se reabre: va a la de hoy, o a la siguiente abierta. */
create function club.caja_para(p_negocio text, p_at timestamptz) returns date language plpgsql set search_path = '' as $$
declare d date := least(club.dia_de(p_at), club.dia_de(now()));
begin
  perform pg_advisory_xact_lock(hashtextextended('caja:' || p_negocio, 0));
  if exists (select 1 from club.cierres where negocio = p_negocio and dia = d) then d := club.dia_de(now()); end if;
  while exists (select 1 from club.cierres where negocio = p_negocio and dia = d) loop d := d + 1; end loop;
  return d;
end $$;

/** Toma la cancha para una compra. false = ya es de otro. */
create function club.ocupar(p_compra club.compras) returns boolean language plpgsql set search_path = '' as $$
begin
  -- En fila por cancha y día: sin esto, dos altas a la vez podrían esperarse mutuamente.
  perform pg_advisory_xact_lock(hashtextextended('cancha:' || p_compra.cancha_id || club.dia_de(p_compra.inicia_at), 0));
  insert into club.ocupaciones (cancha_id, durante, tipo, compra_id)
  values (p_compra.cancha_id, tstzrange(p_compra.inicia_at, p_compra.termina_at), 'turno', p_compra.id);
  return true;
exception when exclusion_violation then return false;
end $$;
create function club.soltar(p_compra uuid) returns void language sql set search_path = '' as
$$ update club.ocupaciones set soltada_at = now() where compra_id = p_compra and soltada_at is null $$;

create function club.avisar(p_tipo text, p_clave text, p_titulo text, p_rol text, p_compra uuid default null,
  p_importe numeric default null, p_devolucion uuid default null, p_renglon bigint default null,
  p_vence timestamptz default null, p_responsable uuid default null) returns void language sql set search_path = '' as $$
  insert into club.pendientes (tipo, clave, titulo, para_rol, compra_id, importe, devolucion_id, renglon_id, vence_at, responsable)
  values (p_tipo, p_clave, p_titulo, p_rol, p_compra, p_importe, p_devolucion, p_renglon, p_vence, p_responsable)
  on conflict (tipo, clave) where cerrado_at is null do nothing $$;
create function club.listo(p_tipo text, p_clave text, p_resolucion text, p_actor uuid default null) returns void language sql set search_path = '' as $$
  update club.pendientes set cerrado_at = now(), cerrado_por = p_actor, resolucion = p_resolucion
  where tipo = p_tipo and clave = p_clave and cerrado_at is null $$;

create function club.liberar(p_compra uuid, p_actor uuid, p_por text) returns void language plpgsql set search_path = '' as $$
begin
  update club.compras set estado = 'liberada' where id = p_compra;
  perform club.soltar(p_compra);
  perform club.listo('verificar_pago', p_compra::text, p_por, p_actor);
  perform club.anotar(p_actor, 'liberada', p_compra, jsonb_build_object('por', p_por));
end $$;

/** Una sola devolución por pago, aunque se pida dos veces. `p_directa`: ya está autorizada (el sistema, o alguien con permiso). */
create function club.devolver(p_pago uuid, p_motivo text, p_actor uuid, p_directa boolean) returns void language plpgsql set search_path = '' as $$
declare g club.pagos; d uuid;
begin
  update club.pagos set estado = 'a_devolver' where id = p_pago and estado <> 'devuelto' returning * into g;
  if not found then return; end if;
  insert into club.devoluciones (pago_id, importe, motivo, estado, pedida_por, decidida_por)
  values (g.id, g.importe, p_motivo, case when p_directa then 'aprobada' else 'pedida' end, p_actor, case when p_directa then p_actor end)
  on conflict (pago_id) where estado <> 'rechazada' do nothing returning id into d;
  if d is null then return; end if;
  if not p_directa then
    perform club.avisar('aprobar_devolucion', d::text, 'Aprobar una devolución: ' || p_motivo, 'duena', g.compra_id, g.importe, d);
  elsif g.medio = 'posnet' then
    perform club.avisar('devolver_en_terminal', d::text, 'Devolver en la terminal: ' || p_motivo, 'recepcion', g.compra_id, g.importe, d);
  end if;
  perform club.anotar(p_actor, 'devolucion_' || case when p_directa then 'aprobada' else 'pedida' end, g.compra_id,
    jsonb_build_object('devolucion', d, 'importe', g.importe, 'motivo', p_motivo));
end $$;

/**
 * La única puerta por la que un pago toca un turno, venga de Mercado Pago o del posnet.
 * `c` llega bloqueada (for update) y el pago ya está guardado.
 */
create function club.recibir_pago(c club.compras, g club.pagos, p_problema text) returns text language plpgsql set search_path = '' as $$
declare final text;
begin
  if c.estado in ('pagando', 'verificando') then
    -- Un importe que no coincide o un turno ya empezado nunca se confirman solos.
    final := case when p_problema is not null or c.inicia_at <= now() then 'a_resolver' else 'confirmada' end;
  elsif c.estado = 'liberada' and p_problema is null and c.inicia_at > now() and club.ocupar(c) then
    final := case when c.avisada_at is null then 'confirmada' else 'por_aceptar' end;
  else
    perform club.devolver(g.id, case
      when c.estado in ('confirmada', 'por_aceptar', 'a_resolver') then 'se pagó dos veces'
      when c.estado = 'cancelada' then 'el pago entró con el turno cancelado'
      when c.inicia_at <= now() then 'el pago entró con el turno ya empezado'
      when p_problema is not null then p_problema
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

create function club.compra_json(c club.compras) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', c.id, 'codigo', c.codigo, 'estado', c.estado, 'cancha', k.nombre, 'cancha_id', c.cancha_id,
    'dia', club.dia_de(c.inicia_at), 'hora', club.hora_de(c.inicia_at), 'hasta', club.hora_de(c.termina_at), 'inicia_at', c.inicia_at,
    'titular', c.titular, 'importe', c.importe, 'vence_at', c.vence_at, 'aceptar_hasta', c.aceptar_hasta, 'cancelo', c.cancelo,
    'devolucion', (select d.estado from club.devoluciones d join club.pagos g on g.id = d.pago_id
      where g.compra_id = c.id and d.estado <> 'rechazada' order by d.creada_at desc limit 1))
  from club.canchas k where k.id = c.cancha_id $$;

/* ───────────── Lo que usa la web ───────────── */

create function public.turno_disponibles(p_dia date) returns jsonb language plpgsql stable set search_path = '' as $$
declare a club.ajustes; hoy date := club.dia_de(now());
begin
  select * into a from club.ajustes;
  if p_dia is null or p_dia < hoy or p_dia > hoy + a.dias_adelante then perform club.error('fuera_de_fecha'); end if;
  return jsonb_build_object('dia', p_dia, 'hoy', hoy, 'hasta', hoy + a.dias_adelante, 'precio', club.precio('cancha', p_dia),
    'minutos', extract(epoch from a.duracion)::int / 60, 'reserva', a.minutos_reserva,
    'prueba', (select v.ficticio from club.negocios n join club.vendedores v on v.id = n.vendedor_id where n.id = 'canchas'),
    'canchas', (select jsonb_agg(jsonb_build_object('id', id, 'nombre', nombre, 'tipo', tipo) order by orden) from club.canchas where activa),
    'horarios', (select jsonb_agg(jsonb_build_object('hora', to_char(h, 'HH24:MI'), 'libres', (
        select coalesce(jsonb_agg(k.id order by k.orden), '[]') from club.canchas k
        where k.activa and club.momento(p_dia, h) > now() and not exists (
          select 1 from club.ocupaciones o where o.soltada_at is null and o.cancha_id = k.id
            and o.durante && tstzrange(club.momento(p_dia, h), club.momento(p_dia, h) + a.duracion)))) order by h)
      from unnest(a.horarios) h));
end $$;

/**
 * Guarda el horario 10 minutos, antes de abrir el pago. La llave la genera el celular: si la respuesta se pierde y vuelve
 * a pedir con la misma llave, recibe la misma compra.
 */
create function public.turno_crear(p_cancha text, p_dia date, p_hora text, p_titular text, p_telefono text, p_importe numeric,
  p_llave_hash text, p_cliente text default null, p_personal uuid default null) returns jsonb language plpgsql set search_path = '' as $$
declare a club.ajustes; c club.compras; n club.negocios; ini timestamptz; hoy date := club.dia_de(now()); cod text; otra club.compras;
begin
  select * into a from club.ajustes;
  if p_personal is not null then
    perform club.exigir(p_personal, 'duena', 'recepcion');
    if not a.venta_en_recepcion then perform club.error('sin_venta_en_recepcion'); end if;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('persona:' || p_telefono, 0));

  select * into c from club.compras where llave_hash = p_llave_hash;
  if found then
    if c.cancha_id = p_cancha and club.dia_de(c.inicia_at) = p_dia and club.hora_de(c.inicia_at) = p_hora then return club.compra_json(c); end if;
    perform club.error('llave_usada');
  end if;

  if p_dia is null or p_dia < hoy or p_dia > hoy + a.dias_adelante then perform club.error('fuera_de_fecha'); end if;
  if not exists (select 1 from unnest(a.horarios) h where to_char(h, 'HH24:MI') = p_hora) then perform club.error('horario_invalido'); end if;
  if not exists (select 1 from club.canchas where id = p_cancha and activa) then perform club.error('cancha_invalida'); end if;
  if length(btrim(coalesce(p_titular, ''))) not between 2 and 60 or coalesce(p_telefono, '') !~ '^\+?\d{8,15}$' or coalesce(p_llave_hash, '') !~ '^[0-9a-f]{64}$'
    then perform club.error('datos_invalidos'); end if;
  ini := club.momento(p_dia, p_hora::time);
  if ini <= now() then perform club.error('ya_empezo'); end if;
  if p_importe is distinct from club.precio('cancha', p_dia) then
    perform club.error('cambio_el_precio', jsonb_build_object('precio', club.precio('cancha', p_dia))); end if;
  if p_personal is null and ((select count(*) from club.compras where estado = 'pagando' and telefono = p_telefono) >= 2
    or (select count(*) from club.compras where estado = 'pagando' and cliente = p_cliente) >= 5) then perform club.error('demasiadas_reservas'); end if;

  select * into n from club.negocios where id = 'canchas';
  loop
    select string_agg(substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', 1 + get_byte(b, i) % 31, 1), '') into cod
      from (select uuid_send(gen_random_uuid()) b) x, unnest(array[0, 1, 2, 3, 4, 5]) i;
    exit when not exists (select 1 from club.compras where codigo = cod);
  end loop;
  insert into club.compras (codigo, llave_hash, negocio, vendedor_id, cancha_id, inicia_at, termina_at, titular, telefono, importe, origen, creada_por, cliente, vence_at)
  values (cod, p_llave_hash, n.id, n.vendedor_id, p_cancha, ini, ini + a.duracion, btrim(p_titular), p_telefono, p_importe,
    case when p_personal is null then 'web' else 'recepcion' end, p_personal, p_cliente, now() + make_interval(mins => a.minutos_reserva))
  returning * into c;
  if not club.ocupar(c) then
    -- `vencida`: al que lo tenía se le pasaron los 10 minutos. El servidor lo consulta y vuelve a probar.
    select x.* into otra from club.ocupaciones o join club.compras x on x.id = o.compra_id
      where o.soltada_at is null and o.cancha_id = p_cancha and o.durante && tstzrange(c.inicia_at, c.termina_at);
    perform club.error('ocupado', jsonb_build_object('vencida', coalesce(otra.estado = 'pagando' and otra.vence_at <= now(), false),
      'cobro', (select id from club.cobros_mp where compra_id = otra.id and cerrado_at is null and reemplazado_at is null and orden_mp is not null)));
  end if;
  perform club.anotar(p_personal, 'reservada', c.id, jsonb_build_object('vence_at', c.vence_at));
  return club.compra_json(c);
end $$;

/** La compra vista desde su link privado. Verla liberada cuenta como aviso de que perdió el horario. */
create function public.compra_ver(p_llave_hash text) returns jsonb language plpgsql set search_path = '' as $$
declare c club.compras;
begin
  select * into c from club.compras where llave_hash = p_llave_hash for update;
  if not found then perform club.error('no_existe'); end if;
  if c.estado = 'liberada' and c.avisada_at is null then update club.compras set avisada_at = now() where id = c.id; end if;
  return club.compra_json(c) || jsonb_build_object('cobro', (select id from club.cobros_mp
    where compra_id = c.id and cerrado_at is null and reemplazado_at is null and orden_mp is not null));
end $$;

/** La persona no quiere seguir: se vencen sus 10 minutos. Lo suelta la revisión, después de consultar a Mercado Pago. */
create function public.compra_soltar(p_llave_hash text) returns jsonb language plpgsql set search_path = '' as $$
begin
  update club.compras set vence_at = now() where llave_hash = p_llave_hash and estado = 'pagando' and vence_at > now();
  return public.compra_ver(p_llave_hash);
end $$;

/** El pago llegó tarde y ya se le había avisado que lo perdió: decide si lo quiere igual. */
create function public.compra_aceptar(p_llave_hash text, p_acepta boolean) returns jsonb language plpgsql set search_path = '' as $$
declare c club.compras;
begin
  select * into c from club.compras where llave_hash = p_llave_hash for update;
  if not found then perform club.error('no_existe'); end if;
  if c.estado <> 'por_aceptar' or c.aceptar_hasta <= now() then perform club.error('ya_no_se_puede'); end if;
  if p_acepta then
    update club.compras set estado = 'confirmada', confirmada_at = now() where id = c.id;
    perform club.anotar(null, 'aceptada', c.id);
  else
    perform club.devolver((select id from club.pagos where compra_id = c.id and estado = 'valido'), 'no quiso el turno recuperado', null, true);
    perform club.liberar(c.id, null, 'no lo aceptó');
  end if;
  return public.compra_ver(p_llave_hash);
end $$;

/* ───────────── Cobros en Mercado Pago ───────────── */

/** Devuelve el cobro abierto de la compra, o anota uno nuevo si el anterior fue rechazado. */
create function public.cobro_abrir(p_llave_hash text) returns jsonb language plpgsql set search_path = '' as $$
declare c club.compras; m club.cobros_mp; v club.vendedores;
begin
  select * into c from club.compras where llave_hash = p_llave_hash for update;
  if not found then perform club.error('no_existe'); end if;
  if c.origen <> 'web' then perform club.error('se_paga_en_recepcion'); end if;
  if c.estado <> 'pagando' or c.vence_at < now() + interval '30 seconds' then perform club.error('vencida'); end if;
  select * into v from club.vendedores where id = c.vendedor_id;
  if v.cuenta_mp is null then perform club.error('sin_cuenta_de_cobro'); end if;
  update club.cobros_mp set reemplazado_at = now()
    where compra_id = c.id and cerrado_at is null and reemplazado_at is null and estado = 'failed';
  select * into m from club.cobros_mp where compra_id = c.id and cerrado_at is null and reemplazado_at is null;
  if not found then
    insert into club.cobros_mp (compra_id, proxima_consulta_at) values (c.id, c.vence_at) returning * into m;
    perform club.anotar(null, 'cobro_abierto', c.id, jsonb_build_object('cobro', m.id));
  end if;
  return club.compra_json(c) || jsonb_build_object('cobro', m.id, 'orden_mp', m.orden_mp, 'url', m.url);
end $$;

create function public.cobro_guardar(p_cobro uuid, p_orden text, p_url text) returns jsonb language plpgsql set search_path = '' as $$
declare c club.compras;
begin
  select * into c from club.compras where id = (select compra_id from club.cobros_mp where id = p_cobro) for update;
  update club.cobros_mp set orden_mp = p_orden, url = p_url, estado = 'created' where id = p_cobro and orden_mp is null;
  return jsonb_build_object('estado', c.estado); -- si ya no es "pagando", el servidor la cancela en vez de mandar a pagar
end $$;

create function public.cobro_por_orden(p_orden text) returns uuid language sql stable set search_path = '' as
$$ select id from club.cobros_mp where orden_mp = p_orden $$;

/** Cobros que toca consultar. Los reserva un minuto, para que dos revisiones a la vez no tomen los mismos. */
create function public.cobros_para_revisar(p_limite int default 20) returns jsonb language sql set search_path = '' as $$
  with t as (
    select id from club.cobros_mp where cerrado_at is null and orden_mp is not null and proxima_consulta_at <= now()
    order by proxima_consulta_at limit p_limite for update skip locked
  ), u as (
    update club.cobros_mp m set proxima_consulta_at = now() + interval '1 minute' from t where m.id = t.id returning m.id
  ) select coalesce(jsonb_agg(id), '[]') from u $$;
create function public.cobro_orden(p_cobro uuid) returns text language sql stable set search_path = '' as
$$ select orden_mp from club.cobros_mp where id = p_cobro $$;

/** Ya pasaron los 10 minutos y no hay certeza: no se libera ni se vende. Pasa a recepción. */
create function club.dudar(c club.compras) returns void language plpgsql set search_path = '' as $$
begin
  if c.estado <> 'pagando' or c.vence_at > now() then return; end if;
  update club.compras set estado = 'verificando' where id = c.id;
  perform club.avisar('verificar_pago', c.id::text, 'Verificar si entró un pago', 'recepcion', c.id, c.importe, null, null, c.inicia_at - interval '1 hour');
  perform club.anotar(null, 'verificando', c.id);
end $$;

create function public.cobro_sin_respuesta(p_cobro uuid) returns void language plpgsql set search_path = '' as $$
declare c club.compras;
begin
  select * into c from club.compras where id = (select compra_id from club.cobros_mp where id = p_cobro) for update;
  update club.cobros_mp set sin_respuesta = true, consultas = consultas + 1,
    proxima_consulta_at = now() + least(consultas + 1, 10) * interval '1 minute' where id = p_cobro;
  perform club.dudar(c);
end $$;

/**
 * Aplica lo que Mercado Pago respondió al consultarle una orden. Se puede repetir sin efecto.
 * p: { estado, detalle, pagado, moneda, cuenta, referencia, fecha, no_cancelo }
 * Devuelve { estado, hacer }: hacer = 'cancelar' pide anular la orden y volver a aplicar lo que responda.
 */
create function public.cobro_aplicar(p_cobro uuid, p jsonb) returns jsonb language plpgsql set search_path = '' as $$
declare
  c club.compras; m club.cobros_mp; g club.pagos; v club.vendedores; est text := p->>'estado'; det text := p->>'detalle';
  vencida boolean; problema text; pagado numeric := (p->>'pagado')::numeric; hacer text; pagado_at timestamptz;
begin
  select * into c from club.compras where id = (select compra_id from club.cobros_mp where id = p_cobro) for update;
  if not found then perform club.error('no_existe'); end if;
  update club.cobros_mp set estado = est, detalle = det, consultas = consultas + 1, sin_respuesta = false,
    proxima_consulta_at = case when creado_at > now() - interval '1 day' then now() + interval '5 minutes' else now() + interval '1 hour' end,
    cerrado_at = case when cerrado_at is null and creado_at < now() - interval '7 days' and est not in ('processing', 'action_required') then now() else cerrado_at end
  where id = p_cobro returning * into m;
  if c.estado = 'pagando' and c.vence_at > now() and m.cerrado_at is null then
    update club.cobros_mp set proxima_consulta_at = c.vence_at where id = m.id;
  end if;
  vencida := c.estado = 'verificando' or (c.estado = 'pagando' and c.vence_at <= now());

  if est = 'processed' then
    update club.cobros_mp set cerrado_at = coalesce(cerrado_at, now()) where id = m.id;
    if exists (select 1 from club.pagos where orden_mp = m.orden_mp) then return jsonb_build_object('estado', c.estado); end if;
    select * into v from club.vendedores where id = c.vendedor_id;
    problema := case
      when p->>'cuenta' is distinct from v.cuenta_mp then 'entró en otra cuenta de Mercado Pago'
      when p->>'referencia' is distinct from c.codigo then 'el código no coincide'
      when coalesce(p->>'moneda', 'ARS') <> 'ARS' then 'está en otra moneda'
      when pagado is distinct from c.importe then 'el importe no coincide' end;
    if coalesce(pagado, 0) <= 0 then -- aprobado pero sin importe: no se inventa, lo mira una persona
      perform club.dudar(c);
      update club.cobros_mp set cerrado_at = null where id = m.id;
      return jsonb_build_object('estado', (select estado from club.compras where id = c.id));
    end if;
    pagado_at := least(coalesce((p->>'fecha')::timestamptz, now()), now());
    insert into club.pagos (compra_id, negocio, vendedor_id, medio, cuenta, orden_mp, importe, pagado_at, se_juega, dia_caja, estado)
    values (c.id, c.negocio, c.vendedor_id, 'mercadopago', coalesce(p->>'cuenta', '?'), m.orden_mp, pagado, pagado_at,
      club.dia_de(c.inicia_at), club.caja_para(c.negocio, pagado_at), 'valido') returning * into g;
    perform club.recibir_pago(c, g, problema);

  elsif est in ('canceled', 'expired') then
    update club.cobros_mp set cerrado_at = coalesce(cerrado_at, now()) where id = m.id;
    if vencida then perform club.liberar(c.id, null, 'venció sin pago'); end if;

  elsif est = 'refunded' then
    update club.cobros_mp set cerrado_at = coalesce(cerrado_at, now()) where id = m.id;
    select * into g from club.pagos where orden_mp = m.orden_mp;
    if not found then
      if vencida then perform club.liberar(c.id, null, 'el pago ya estaba devuelto'); end if;
    elsif not exists (select 1 from club.devoluciones where pago_id = g.id and estado <> 'rechazada') then
      -- Alguien devolvió desde la cuenta de Mercado Pago, por fuera del Panel.
      insert into club.devoluciones (pago_id, importe, motivo, estado, hecha_at, dia_caja)
      values (g.id, g.importe, 'devuelto desde la cuenta de Mercado Pago', 'hecha', now(), club.caja_para(g.negocio, now()));
      update club.pagos set estado = 'devuelto' where id = g.id;
      if c.estado in ('confirmada', 'por_aceptar', 'a_resolver') then
        perform club.avisar('devuelto_afuera', g.id::text, 'Se devolvió un turno desde Mercado Pago y sigue en la agenda', 'duena', c.id, g.importe);
      end if;
      perform club.anotar(null, 'devuelto_afuera', c.id, jsonb_build_object('pago', g.id));
    end if;

  elsif est = 'charged_back' then
    update club.cobros_mp set cerrado_at = coalesce(cerrado_at, now()) where id = m.id;
    perform club.avisar('contracargo', m.id::text, 'Desconocieron un pago en Mercado Pago', 'duena', c.id, c.importe);

  elsif est = 'failed' then
    -- Rechazado. Mientras le quede tiempo puede probar de nuevo; después se suelta y se sigue vigilando por si entra tarde.
    if vencida then perform club.liberar(c.id, null, 'venció con el pago rechazado'); end if;

  elsif est = 'created' or (est = 'action_required' and det = 'waiting_payment') then
    if vencida or c.estado in ('liberada', 'cancelada') or m.reemplazado_at is not null then
      if coalesce((p->>'no_cancelo')::boolean, false) then perform club.dudar(c);
      else
        hacer := 'cancelar';
        update club.cobros_mp set proxima_consulta_at = now() + interval '1 minute' where id = m.id;
      end if;
    end if;

  else -- processing, action_required o un estado que no conocemos: puede terminar en pago
    perform club.dudar(c);
  end if;
  return jsonb_build_object('estado', (select estado from club.compras where id = c.id), 'hacer', hacer);
end $$;

/** Una vez por minuto: vencimientos que no dependen de Mercado Pago y avisos que suben a la dueña. */
create function public.barrido() returns jsonb language plpgsql set search_path = '' as $$
declare c club.compras; n int := 0;
begin
  for c in select * from club.compras x where estado = 'pagando' and vence_at <= now() and not exists (
      select 1 from club.cobros_mp where compra_id = x.id and cerrado_at is null and reemplazado_at is null and orden_mp is not null)
      order by vence_at limit 100 for update skip locked loop
    perform club.liberar(c.id, null, 'venció sin pago'); n := n + 1;
  end loop;
  for c in select * from club.compras where estado = 'por_aceptar' and aceptar_hasta <= now() limit 100 for update skip locked loop
    perform club.devolver((select id from club.pagos where compra_id = c.id and estado = 'valido'), 'no respondió si quería el turno recuperado', null, true);
    perform club.liberar(c.id, null, 'no lo aceptó a tiempo'); n := n + 1;
  end loop;
  update club.pendientes p set para_rol = 'duena' from club.compras x
    where p.compra_id = x.id and p.tipo = 'verificar_pago' and p.cerrado_at is null and p.para_rol = 'recepcion' and x.inicia_at <= now() + interval '1 hour';
  return jsonb_build_object('liberadas', n);
end $$;

/* ───────────── Devoluciones ───────────── */

create function public.devoluciones_para_enviar(p_limite int default 10) returns jsonb language sql set search_path = '' as $$
  with t as (
    select d.id from club.devoluciones d join club.pagos g on g.id = d.pago_id
    where d.estado = 'aprobada' and g.medio = 'mercadopago' and d.proximo_intento_at <= now()
    order by d.proximo_intento_at limit p_limite for update of d skip locked
  ), u as (
    update club.devoluciones d set intentos = intentos + 1, proximo_intento_at = now() + least(intentos + 1, 30) * interval '2 minutes'
    from t, club.pagos g where d.id = t.id and g.id = d.pago_id returning d.id, d.ronda, g.orden_mp
  ) select coalesce(jsonb_agg(jsonb_build_object('id', id, 'clave', id || '-' || ronda, 'orden_mp', orden_mp)), '[]') from u $$;

create function club.devolucion_hecha(p_id uuid, p_actor uuid, p_comprobante text) returns void language plpgsql set search_path = '' as $$
declare d club.devoluciones; g club.pagos;
begin
  select * into d from club.devoluciones where id = p_id for update; -- siempre primero la devolución y después el pago
  select * into g from club.pagos where id = d.pago_id for update;
  update club.devoluciones set estado = 'hecha', hecha_at = now(), dia_caja = club.caja_para(g.negocio, now()), comprobante = p_comprobante, error = null
    where id = p_id and estado in ('aprobada', 'fallida') returning * into d;
  if not found then return; end if;
  update club.pagos set estado = 'devuelto' where id = g.id;
  perform club.listo(t, p_id::text, 'devuelto', p_actor) from unnest(array['devolucion_fallida', 'devolver_en_terminal']) t;
  perform club.anotar(p_actor, 'devolucion_hecha', g.compra_id, jsonb_build_object('devolucion', p_id, 'importe', d.importe, 'comprobante', p_comprobante));
end $$;

/** p_resultado: hecha | reintentar (no se sabe o hubo un corte) | fallida (Mercado Pago la rechazó, por ejemplo sin saldo). */
create function public.devolucion_resultado(p_id uuid, p_resultado text, p_error text default null) returns void language plpgsql set search_path = '' as $$
declare d club.devoluciones; g club.pagos;
begin
  if p_resultado = 'hecha' then perform club.devolucion_hecha(p_id, null, null); return; end if;
  update club.devoluciones set error = p_error, estado = case when p_resultado = 'fallida' then 'fallida' else estado end
    where id = p_id and estado = 'aprobada' returning * into d;
  if not found then return; end if;
  -- Un corte largo tampoco queda en silencio: al sexto intento la ve la dueña, y se sigue probando.
  if p_resultado = 'fallida' or d.intentos >= 6 then
    select * into g from club.pagos where id = d.pago_id;
    perform club.avisar('devolucion_fallida', d.id::text, 'No salió una devolución: ' || d.motivo, 'duena', g.compra_id, d.importe, d.id);
    perform club.anotar(null, 'devolucion_' || p_resultado, g.compra_id, jsonb_build_object('devolucion', d.id, 'error', p_error));
  end if;
end $$;

/* ───────────── Panel ───────────── */

create function public.personal_ver(p_personal uuid) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('usuario', usuario, 'nombre', nombre, 'rol', rol, 'puede_devolver', rol = 'duena' or puede_devolver)
  from club.personal where usuario = p_personal and activo $$;

create function public.personal_lista(p_personal uuid) returns jsonb language plpgsql stable set search_path = '' as $$
begin
  perform club.exigir(p_personal, 'duena');
  return (select coalesce(jsonb_agg(to_jsonb(x) order by x.nombre), '[]') from (select usuario, nombre, rol, activo, puede_devolver, tope_devolucion from club.personal) x);
end $$;

create function public.personal_guardar(p_personal uuid, p_usuario uuid, p_nombre text, p_rol text, p_activo boolean,
  p_puede_devolver boolean default false, p_tope numeric default null) returns void language plpgsql set search_path = '' as $$
begin
  perform club.exigir(p_personal, 'duena');
  if p_usuario = p_personal and (p_rol <> 'duena' or not p_activo) then perform club.error('no_te_podes_sacar'); end if;
  if length(btrim(coalesce(p_nombre, ''))) not between 2 and 60 or p_rol not in ('duena', 'recepcion', 'barra', 'profe') then perform club.error('datos_invalidos'); end if;
  insert into club.personal (usuario, nombre, rol, activo, puede_devolver, tope_devolucion)
  values (p_usuario, btrim(p_nombre), p_rol, p_activo, p_puede_devolver, p_tope)
  on conflict (usuario) do update set nombre = excluded.nombre, rol = excluded.rol, activo = excluded.activo,
    puede_devolver = excluded.puede_devolver, tope_devolucion = excluded.tope_devolucion;
  perform club.anotar(p_personal, 'acceso', null, jsonb_build_object('usuario', p_usuario, 'rol', p_rol, 'activo', p_activo, 'puede_devolver', p_puede_devolver, 'tope', p_tope));
end $$;

create function public.agenda(p_personal uuid, p_dia date) returns jsonb language plpgsql stable set search_path = '' as $$
declare a club.ajustes;
begin
  perform club.exigir(p_personal, 'duena', 'recepcion');
  select * into a from club.ajustes;
  return jsonb_build_object('dia', p_dia, 'hoy', club.dia_de(now()), 'precio', club.precio('cancha', p_dia),
    'horarios', (select jsonb_agg(to_char(h, 'HH24:MI') order by h) from unnest(a.horarios) h),
    'canchas', (select jsonb_agg(jsonb_build_object('id', id, 'nombre', nombre) order by orden) from club.canchas where activa),
    'ocupado', (select coalesce(jsonb_agg(jsonb_build_object('cancha_id', o.cancha_id, 'hora', club.hora_de(lower(o.durante)), 'tipo', o.tipo, 'motivo', o.motivo,
        'compra', case when c.id is not null then club.compra_json(c) || jsonb_build_object('telefono', c.telefono, 'origen', c.origen,
          'medio', (select medio from club.pagos where compra_id = c.id and estado in ('valido', 'observado') limit 1)) end) order by lower(o.durante)), '[]')
      from club.ocupaciones o left join club.compras c on c.id = o.compra_id
      where o.soltada_at is null and o.durante && tstzrange(club.momento(p_dia, '00:00'), club.momento(p_dia + 1, '00:00'))));
end $$;

/** Recepción anota el cupón y ahí se registra el turno. */
create function public.posnet_cobrar(p_personal uuid, p_compra uuid, p_terminal text, p_lote text, p_cupon text, p_fecha date, p_importe numeric)
returns jsonb language plpgsql set search_path = '' as $$
declare c club.compras; g club.pagos; t text; l text; n text;
begin
  perform club.exigir(p_personal, 'duena', 'recepcion');
  -- "00123" y "123" son el mismo cupón
  t := ltrim(upper(btrim(coalesce(p_terminal, ''))), '0'); l := ltrim(upper(btrim(coalesce(p_lote, ''))), '0'); n := ltrim(upper(btrim(coalesce(p_cupon, ''))), '0');
  if t = '' or l = '' or n = '' or p_fecha is null or p_fecha > club.dia_de(now()) or p_fecha < club.dia_de(now()) - 7 then perform club.error('cupon_invalido'); end if;
  select * into c from club.compras where id = p_compra for update;
  if not found then perform club.error('no_existe'); end if;
  if c.origen <> 'recepcion' then perform club.error('se_paga_en_linea'); end if;
  if p_importe is distinct from c.importe then perform club.error('importe_distinto', jsonb_build_object('importe', c.importe)); end if;
  insert into club.pagos (compra_id, negocio, vendedor_id, medio, terminal, lote, cupon, fecha_cupon, importe, pagado_at, se_juega, dia_caja, estado, cargado_por)
  values (c.id, c.negocio, c.vendedor_id, 'posnet', t, l, n, p_fecha, p_importe, now(), club.dia_de(c.inicia_at), club.caja_para(c.negocio, now()), 'valido', p_personal)
  on conflict on constraint cupon_unico do nothing returning * into g;
  if g.id is null then
    select * into g from club.pagos where terminal = t and lote = l and cupon = n and fecha_cupon = p_fecha;
    if g.compra_id = c.id then return club.compra_json(c); end if; -- tocó dos veces "Guardar"
    perform club.error('cupon_repetido', jsonb_build_object('codigo', (select codigo from club.compras where id = g.compra_id)));
  end if;
  perform club.recibir_pago(c, g, null);
  select * into c from club.compras where id = c.id;
  return club.compra_json(c);
end $$;

/** Cancela el club: se devuelve. Cancela la persona: no se devuelve (tabla "Faltas y devoluciones"). */
create function public.compra_cancelar(p_personal uuid, p_compra uuid, p_quien text, p_motivo text) returns jsonb language plpgsql set search_path = '' as $$
declare c club.compras; q club.personal; g club.pagos;
begin
  q := club.exigir(p_personal, 'duena', 'recepcion');
  if p_quien not in ('club', 'cliente') or length(btrim(coalesce(p_motivo, ''))) < 3 then perform club.error('falta_el_motivo'); end if;
  select * into c from club.compras where id = p_compra for update;
  if not found then perform club.error('no_existe'); end if;
  if c.estado = 'cancelada' then return club.compra_json(c); end if;
  if c.estado <> 'confirmada' then perform club.error('no_se_puede_cancelar'); end if;
  if p_quien = 'cliente' and c.inicia_at <= now() then perform club.error('ya_empezo'); end if;
  update club.compras set estado = 'cancelada', cancelada_at = now(), cancelo = p_quien, motivo = btrim(p_motivo) where id = c.id returning * into c;
  perform club.soltar(c.id);
  perform club.listo('devuelto_afuera', x.id::text, 'se canceló el turno', p_personal) from club.pagos x where x.compra_id = c.id;
  perform club.anotar(p_personal, 'cancelada', c.id, jsonb_build_object('quien', p_quien, 'motivo', c.motivo));
  if p_quien = 'club' then
    select * into g from club.pagos where compra_id = c.id and estado = 'valido';
    if found then perform club.devolver(g.id, 'canceló el club (' || c.motivo || ')', p_personal, club.puede_devolver(q, g.importe)); end if;
  end if;
  return club.compra_json(c);
end $$;

/** Lo que el sistema no decide solo. a_resolver: confirmar | devolver. verificando: liberar (solo la dueña, después de mirar la cuenta). */
create function public.compra_resolver(p_personal uuid, p_compra uuid, p_accion text, p_motivo text) returns jsonb language plpgsql set search_path = '' as $$
declare c club.compras; q club.personal; g club.pagos;
begin
  q := club.exigir(p_personal, 'duena', 'recepcion');
  if length(btrim(coalesce(p_motivo, ''))) < 3 then perform club.error('falta_el_motivo'); end if;
  select * into c from club.compras where id = p_compra for update;
  if not found then perform club.error('no_existe'); end if;
  if c.estado = 'a_resolver' and p_accion in ('confirmar', 'devolver') then
    select * into g from club.pagos where compra_id = c.id and estado in ('valido', 'observado') limit 1;
    if p_accion = 'confirmar' then
      -- Aceptar un importe que no coincide es decidir sobre la plata
      if g.id is null or g.estado = 'observado' and q.rol <> 'duena' then perform club.error('sin_permiso'); end if;
      update club.pagos set estado = 'valido' where id = g.id;
      update club.compras set estado = 'confirmada', confirmada_at = now() where id = c.id;
    else
      if g.id is not null then perform club.devolver(g.id, btrim(p_motivo), p_personal, club.puede_devolver(q, g.importe)); end if;
      perform club.liberar(c.id, p_personal, 'se devolvió el pago');
    end if;
    perform club.listo('pago_a_resolver', c.id::text, btrim(p_motivo), p_personal);
  elsif c.estado = 'verificando' and p_accion = 'liberar' then
    if q.rol <> 'duena' then perform club.error('sin_permiso'); end if;
    perform club.liberar(c.id, p_personal, btrim(p_motivo));
  else perform club.error('no_corresponde'); end if;
  perform club.anotar(p_personal, 'resuelta', c.id, jsonb_build_object('accion', p_accion, 'motivo', p_motivo));
  select * into c from club.compras where id = c.id;
  return club.compra_json(c);
end $$;

/** El cobro que hay que volver a consultar cuando recepción toca "Consultar de nuevo". */
create function public.compra_cobro(p_personal uuid, p_compra uuid) returns uuid language plpgsql stable set search_path = '' as $$
begin
  perform club.exigir(p_personal, 'duena', 'recepcion');
  return (select id from club.cobros_mp where compra_id = p_compra and orden_mp is not null order by creado_at desc limit 1);
end $$;

create function public.devolucion_decidir(p_personal uuid, p_devolucion uuid, p_aprueba boolean, p_motivo text default null) returns void language plpgsql set search_path = '' as $$
declare q club.personal; d club.devoluciones; g club.pagos;
begin
  q := club.exigir(p_personal, 'duena', 'recepcion');
  select * into d from club.devoluciones where id = p_devolucion for update;
  if not found then perform club.error('no_existe'); end if;
  if not club.puede_devolver(q, d.importe) then perform club.error('sin_permiso'); end if;
  if d.estado not in ('pedida', 'fallida') or (d.estado = 'fallida' and not p_aprueba) then perform club.error('ya_se_decidio'); end if;
  if not p_aprueba and length(btrim(coalesce(p_motivo, ''))) < 3 then perform club.error('falta_el_motivo'); end if;
  select * into g from club.pagos where id = d.pago_id;
  -- Aprobar una fallida es volver a intentarla: ronda nueva, clave nueva
  update club.devoluciones set estado = case when p_aprueba then 'aprobada' else 'rechazada' end, decidida_por = p_personal, error = null,
    ronda = ronda + (d.estado = 'fallida')::int, intentos = 0, proximo_intento_at = now() where id = d.id;
  if not p_aprueba then update club.pagos set estado = 'valido' where id = g.id;
  elsif g.medio = 'posnet' then
    perform club.avisar('devolver_en_terminal', d.id::text, 'Devolver en la terminal: ' || d.motivo, 'recepcion', g.compra_id, d.importe, d.id);
  end if;
  perform club.listo(t, d.id::text, case when p_aprueba then 'aprobada' else 'rechazada: ' || p_motivo end, p_personal) from unnest(array['aprobar_devolucion', 'devolucion_fallida']) t;
  perform club.anotar(p_personal, 'devolucion_' || case when p_aprueba then 'aprobada' else 'rechazada' end, g.compra_id, jsonb_build_object('devolucion', d.id, 'motivo', p_motivo));
end $$;

/** Ya se devolvió por fuera del servidor: en la terminal, o a mano una que Mercado Pago rechazó. */
create function public.devolucion_a_mano(p_personal uuid, p_devolucion uuid, p_comprobante text) returns void language plpgsql set search_path = '' as $$
declare q club.personal; d club.devoluciones; m text;
begin
  q := club.exigir(p_personal, 'duena', 'recepcion');
  if length(btrim(coalesce(p_comprobante, ''))) < 3 then perform club.error('falta_el_comprobante'); end if;
  select * into d from club.devoluciones where id = p_devolucion for update;
  if not found then perform club.error('no_existe'); end if;
  if d.estado = 'hecha' then return; end if;
  select medio into m from club.pagos where id = d.pago_id;
  if d.estado = 'aprobada' and m = 'posnet' then null;
  elsif d.estado = 'fallida' then if not club.puede_devolver(q, d.importe) then perform club.error('sin_permiso'); end if;
  else perform club.error('no_corresponde'); end if;
  perform club.devolucion_hecha(d.id, p_personal, btrim(p_comprobante));
end $$;

create function club.esperado(p_negocio text, p_dia date, p_medio text) returns numeric language sql stable set search_path = '' as $$
  select coalesce((select sum(importe) from club.pagos where negocio = p_negocio and dia_caja = p_dia and medio = p_medio), 0)
       - coalesce((select sum(d.importe) from club.devoluciones d join club.pagos g on g.id = d.pago_id
           where d.estado = 'hecha' and g.negocio = p_negocio and d.dia_caja = p_dia and g.medio = p_medio), 0) $$;

create function public.cierre_ver(p_personal uuid, p_dia date) returns jsonb language plpgsql stable set search_path = '' as $$
begin
  perform club.exigir(p_personal, 'duena', 'recepcion');
  return jsonb_build_object('dia', p_dia, 'hoy', club.dia_de(now()),
    'medios', (select jsonb_agg(jsonb_build_object('medio', m, 'esperado', club.esperado('canchas', p_dia, m))) from unnest(array['mercadopago', 'posnet']) m),
    'movimientos', (select coalesce(jsonb_agg(to_jsonb(x) order by x.at), '[]') from (
      select g.id, g.pagado_at at, 'cobro' tipo, g.medio, g.importe, c.codigo, c.titular, club.dia_de(c.inicia_at) se_juega, g.estado,
        concat_ws(' · ', 'terminal ' || g.terminal, 'lote ' || g.lote, 'cupón ' || g.cupon) comprobante
        from club.pagos g join club.compras c on c.id = g.compra_id where g.negocio = 'canchas' and g.dia_caja = p_dia
      union all
      select d.id, d.hecha_at, 'devolucion', g.medio, -d.importe, c.codigo, c.titular, club.dia_de(c.inicia_at), d.estado, coalesce(d.comprobante, d.motivo)
        from club.devoluciones d join club.pagos g on g.id = d.pago_id join club.compras c on c.id = g.compra_id
        where d.estado = 'hecha' and g.negocio = 'canchas' and d.dia_caja = p_dia) x),
    'cierre', (select jsonb_build_object('por', p.nombre, 'at', k.cerrado_at, 'nota', k.nota, 'renglones', (
        select jsonb_agg(jsonb_build_object('medio', r.medio, 'esperado', r.esperado, 'contado', r.contado, 'diferencia', r.diferencia) order by r.medio)
        from club.cierre_renglones r where r.cierre_id = k.id))
      from club.cierres k join club.personal p on p.usuario = k.cerrado_por where k.negocio = 'canchas' and k.dia = p_dia));
end $$;

create function public.cierre_hacer(p_personal uuid, p_dia date, p_mercadopago numeric, p_posnet numeric, p_nota text default null) returns jsonb language plpgsql set search_path = '' as $$
declare k bigint; r club.cierre_renglones;
begin
  perform club.exigir(p_personal, 'duena', 'recepcion');
  if p_dia is null or p_dia > club.dia_de(now()) or p_mercadopago is null or p_posnet is null then perform club.error('datos_invalidos'); end if;
  perform pg_advisory_xact_lock(hashtextextended('caja:canchas', 0)); -- ningún pago entra a esta caja mientras se cierra
  insert into club.cierres (negocio, dia, cerrado_por, nota) values ('canchas', p_dia, p_personal, nullif(btrim(p_nota), ''))
    on conflict (negocio, dia) do nothing returning id into k;
  if k is null then perform club.error('ya_estaba_cerrada'); end if;
  for r in insert into club.cierre_renglones (cierre_id, medio, esperado, contado)
      values (k, 'mercadopago', club.esperado('canchas', p_dia, 'mercadopago'), p_mercadopago), (k, 'posnet', club.esperado('canchas', p_dia, 'posnet'), p_posnet)
      returning * loop
    if r.diferencia <> 0 then
      perform club.avisar('diferencia_caja', r.id::text, 'Explicar la diferencia de caja del ' || to_char(p_dia, 'DD/MM') || ', '
        || case r.medio when 'posnet' then 'posnet' else 'Mercado Pago' end, 'duena', null, r.diferencia, null, r.id, now() + interval '2 days', p_personal);
    end if;
  end loop;
  perform club.anotar(p_personal, 'caja_cerrada', null, jsonb_build_object('dia', p_dia, 'mercadopago', p_mercadopago, 'posnet', p_posnet));
  return public.cierre_ver(p_personal, p_dia);
end $$;

create function public.pendientes_ver(p_personal uuid) returns jsonb language plpgsql stable set search_path = '' as $$
begin
  perform club.exigir(p_personal, 'duena', 'recepcion');
  return (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'tipo', p.tipo, 'titulo', p.titulo, 'importe', p.importe, 'para', p.para_rol,
      'responsable', r.nombre, 'responsable_id', p.responsable, 'vence_at', p.vence_at, 'creado_at', p.creado_at, 'devolucion_id', p.devolucion_id,
      'error', d.error, 'compra', case when c.id is not null then club.compra_json(c) || jsonb_build_object('telefono', c.telefono) end)
      order by coalesce(p.vence_at, 'infinity'), p.creado_at), '[]')
    from club.pendientes p left join club.personal r on r.usuario = p.responsable left join club.compras c on c.id = p.compra_id
      left join club.devoluciones d on d.id = p.devolucion_id
    where p.cerrado_at is null);
end $$;

create function public.pendiente_tomar(p_personal uuid, p_id bigint) returns void language plpgsql set search_path = '' as $$
begin
  perform club.exigir(p_personal, 'duena', 'recepcion');
  update club.pendientes set responsable = p_personal where id = p_id and cerrado_at is null;
  if not found then perform club.error('ya_no_esta'); end if;
end $$;

/** Solo se cierran a mano las que terminan en una explicación. Las demás se cierran cuando pasa lo que piden. */
create function public.pendiente_explicar(p_personal uuid, p_id bigint, p_texto text) returns void language plpgsql set search_path = '' as $$
declare t club.pendientes;
begin
  perform club.exigir(p_personal, 'duena', 'recepcion');
  if length(btrim(coalesce(p_texto, ''))) < 5 then perform club.error('falta_la_explicacion'); end if;
  update club.pendientes set cerrado_at = now(), cerrado_por = p_personal, resolucion = btrim(p_texto)
    where id = p_id and cerrado_at is null and tipo in ('diferencia_caja', 'contracargo', 'devuelto_afuera') returning * into t;
  if not found then perform club.error('no_corresponde'); end if;
  perform club.anotar(p_personal, 'pendiente_explicado', t.compra_id, jsonb_build_object('pendiente', t.id, 'tipo', t.tipo, 'importe', t.importe, 'texto', t.resolucion));
end $$;

/* ───────────── Permisos ───────────── */

-- La web y el celular no tocan la base: solo el servidor, y solo lo que estas funciones necesitan. Nadie puede borrar.
do $$ declare t text; f text; begin
  for t in select tablename from pg_tables where schemaname = 'club' loop execute format('alter table club.%I enable row level security', t); end loop;
  for f in select p.oid::regprocedure::text from pg_proc p where p.pronamespace = 'club'::regnamespace
      or (p.pronamespace = 'public'::regnamespace and p.proname in ('turno_disponibles', 'turno_crear', 'compra_ver', 'compra_soltar', 'compra_aceptar',
        'cobro_abrir', 'cobro_guardar', 'cobro_por_orden', 'cobros_para_revisar', 'cobro_orden', 'cobro_sin_respuesta', 'cobro_aplicar', 'barrido',
        'devoluciones_para_enviar', 'devolucion_resultado', 'personal_ver', 'personal_lista', 'personal_guardar', 'agenda', 'posnet_cobrar',
        'compra_cancelar', 'compra_resolver', 'compra_cobro', 'devolucion_decidir', 'devolucion_a_mano', 'cierre_ver', 'cierre_hacer',
        'pendientes_ver', 'pendiente_tomar', 'pendiente_explicar')) loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
revoke all on schema club from public, anon, authenticated;
revoke all on all tables in schema club from public, anon, authenticated, service_role;
grant usage on schema club to service_role;
grant select on all tables in schema club to service_role;
grant insert on club.compras, club.ocupaciones, club.cobros_mp, club.pagos, club.devoluciones, club.cierres, club.cierre_renglones,
  club.pendientes, club.historial, club.personal to service_role;
grant update on club.compras, club.cobros_mp, club.devoluciones, club.pendientes, club.personal to service_role;
grant update (soltada_at) on club.ocupaciones to service_role;
grant update (estado, acredita_at) on club.pagos to service_role;

/* ───────────── Datos de partida (los mismos de la demo) ───────────── */

insert into club.vendedores (id, nombre) values ('prueba', 'Vendedor de prueba');
insert into club.negocios (id, nombre, vendedor_id) values ('canchas', 'Canchas', 'prueba');
insert into club.canchas (id, nombre, tipo, orden) values ('c1', 'Cancha 1', 'Panorámica', 1), ('c2', 'Cancha 2', 'Panorámica', 2), ('c3', 'Cancha 3', 'Techada', 3);
insert into club.precios values ('cancha', '2026-01-01', 60000);
insert into club.ajustes (horarios) values ('{08:00,09:30,11:00,12:30,14:00,15:30,17:00,18:30,20:00,21:30}');
