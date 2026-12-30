/*
 * Guarda lo que Mercado Pago dice de cada intento de pago dentro de la orden (estado, motivo y medio; nunca datos de la tarjeta).
 * Con tarjetas de prueba rechazadas la orden quedó "en proceso": con esto se ve qué pasó con el pago. No cambia ninguna decisión.
 * Sirve con el servidor de antes y con el nuevo.
 */
alter table club.cobros_mp add column intentos jsonb;

/** La misma de antes; el único cambio es que guarda "intentos". */
create or replace function public.cobro_aplicar(p_cobro uuid, p jsonb) returns jsonb language plpgsql set search_path = '' as $$
declare
  c club.compras; m club.cobros_mp; g club.pagos; v club.vendedores; est text := p->>'estado'; det text := p->>'detalle';
  vencida boolean; problema text; pagado numeric := (p->>'pagado')::numeric; hacer text; pagado_at timestamptz;
begin
  select * into c from club.compras where id = (select compra_id from club.cobros_mp where id = p_cobro) for update;
  if not found then perform club.error('no_existe'); end if;
  update club.cobros_mp set estado = est, detalle = det, intentos = coalesce(nullif(p->'intentos', 'null'), intentos), consultas = consultas + 1, sin_respuesta = false,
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
