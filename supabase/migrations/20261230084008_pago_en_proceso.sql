/*
 * Mercado Pago puede dejar un pago "en proceso" durante horas. Dentro de los 10 minutos la compra sigue en "pagando", así que la
 * pantalla necesita saber que ya hay un pago en camino para no ofrecer pagar de nuevo.
 * Solo agrega el dato "procesando" a lo que devuelve compra_ver: sirve con el servidor y las pantallas de antes y con los nuevos.
 */
create or replace function public.compra_ver(p_llave_hash text) returns jsonb language plpgsql set search_path = '' as $$
declare c club.compras; m club.cobros_mp;
begin
  select * into c from club.compras where llave_hash = p_llave_hash for update;
  if not found then perform club.error('no_existe'); end if;
  if c.estado = 'liberada' and c.avisada_at is null then update club.compras set avisada_at = now() where id = c.id; end if;
  select * into m from club.cobros_mp where compra_id = c.id and cerrado_at is null and reemplazado_at is null and orden_mp is not null;
  -- Lo mismo que cobro_aplicar trata como duda: ni sin pagar, ni rechazado
  return club.compra_json(c) || jsonb_build_object('cobro', m.id, 'procesando', c.estado in ('pagando', 'verificando') and m.id is not null
    and m.estado not in ('nuevo', 'created', 'failed') and not (m.estado = 'action_required' and m.detalle is not distinct from 'waiting_payment'));
end $$;
