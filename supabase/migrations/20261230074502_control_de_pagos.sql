/*
 * Control de pagos ya confirmados.
 * Un pago confirmado puede cambiar después, por una devolución hecha desde la cuenta de Mercado Pago o por un contracargo.
 * Eso llega por el aviso; si el aviso se pierde, lo encuentra este control: una vez por día durante el primer mes y una por semana
 * hasta los 180 días. Mercado Pago permite devolver hasta 180 días después; las tarjetas suelen dar 120 para desconocer una compra.
 * No cambia la forma de llamar a ninguna función: sirve con el servidor de antes y con el nuevo.
 */
alter table club.cobros_mp add column control_at timestamptz default now() + interval '1 day'; -- null: ya no se controla
create index cobros_mp_control on club.cobros_mp (control_at) where cerrado_at is not null;

/** Como avisar, pero no repite una novedad aunque la tarea ya esté cerrada. */
create function club.avisar_una_vez(p_tipo text, p_clave text, p_titulo text, p_compra uuid, p_importe numeric default null) returns void language sql set search_path = '' as $$
  select club.avisar(p_tipo, p_clave, p_titulo, 'duena', p_compra, p_importe)
  where not exists (select 1 from club.pendientes where tipo = p_tipo and clave = p_clave) $$;
revoke all on function club.avisar_una_vez(text, text, text, uuid, numeric) from public, anon, authenticated;
grant execute on function club.avisar_una_vez(text, text, text, uuid, numeric) to service_role;

/** Primero los cobros sin resolver. Con el lugar que sobre, hasta 3 pagos confirmados que toque controlar. */
create or replace function public.cobros_para_revisar(p_limite int default 20) returns jsonb language plpgsql set search_path = '' as $$
declare urgentes jsonb; control jsonb;
begin
  with t as (
    select id from club.cobros_mp where cerrado_at is null and orden_mp is not null and proxima_consulta_at <= now()
    order by proxima_consulta_at limit p_limite for update skip locked
  ), u as (
    update club.cobros_mp m set proxima_consulta_at = now() + interval '1 minute' from t where m.id = t.id returning m.id
  ) select coalesce(jsonb_agg(id), '[]') into urgentes from u;

  with t as (
    select id from club.cobros_mp where cerrado_at is not null and control_at <= now()
    order by control_at limit least(3, p_limite - jsonb_array_length(urgentes)) for update skip locked
  ), u as (
    -- Si Mercado Pago no responde, se reintenta en una hora. Sin un pago vigente no hay nada que controlar.
    update club.cobros_mp m set control_at = case when m.creado_at >= now() - interval '180 days'
        and exists (select 1 from club.pagos g where g.orden_mp = m.orden_mp and g.estado <> 'devuelto') then now() + interval '1 hour' end
    from t where m.id = t.id returning m.id, m.control_at
  ) select coalesce(jsonb_agg(id) filter (where control_at is not null), '[]') into control from u;
  return urgentes || control;
end $$;

/** La misma de antes, con tres cambios: agenda el próximo control, avisa las devoluciones parciales y no repite un contracargo ya explicado. */
create or replace function public.cobro_aplicar(p_cobro uuid, p jsonb) returns jsonb language plpgsql set search_path = '' as $$
declare
  c club.compras; m club.cobros_mp; g club.pagos; v club.vendedores; est text := p->>'estado'; det text := p->>'detalle';
  vencida boolean; problema text; pagado numeric := (p->>'pagado')::numeric; hacer text; pagado_at timestamptz;
begin
  select * into c from club.compras where id = (select compra_id from club.cobros_mp where id = p_cobro) for update;
  if not found then perform club.error('no_existe'); end if;
  update club.cobros_mp set estado = est, detalle = det, consultas = consultas + 1, sin_respuesta = false,
    proxima_consulta_at = case when creado_at > now() - interval '1 day' then now() + interval '5 minutes' else now() + interval '1 hour' end,
    cerrado_at = case when cerrado_at is null and creado_at < now() - interval '7 days' and est not in ('processing', 'action_required') then now() else cerrado_at end,
    control_at = case when creado_at < now() - interval '180 days' then null
      when creado_at > now() - interval '30 days' then now() + interval '1 day' else now() + interval '7 days' end
  where id = p_cobro returning * into m;
  if c.estado = 'pagando' and c.vence_at > now() and m.cerrado_at is null then
    update club.cobros_mp set proxima_consulta_at = c.vence_at where id = m.id;
  end if;
  vencida := c.estado = 'verificando' or (c.estado = 'pagando' and c.vence_at <= now());

  if est = 'processed' then
    update club.cobros_mp set cerrado_at = coalesce(cerrado_at, now()) where id = m.id;
    select * into g from club.pagos where orden_mp = m.orden_mp;
    if found then
      -- No se sabe cuánto fue: la orden no se anota sola en la caja, lo mira la dueña.
      if det = 'partially_refunded' then
        perform club.avisar_una_vez('devuelto_afuera', g.id || ':parcial', 'Se devolvió una parte de un turno desde Mercado Pago', c.id);
      end if;
      return jsonb_build_object('estado', c.estado);
    end if;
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
    -- Una tarea por novedad: si la dueña ya la explicó, el control siguiente no la vuelve a abrir.
    perform club.avisar_una_vez('contracargo', m.id || ':' || coalesce(det, ''), case when coalesce(det, 'in_process') = 'in_process'
      then 'Desconocieron un pago en Mercado Pago' else 'Se resolvió un contracargo: mirá el resultado en Mercado Pago' end, c.id, c.importe);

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
