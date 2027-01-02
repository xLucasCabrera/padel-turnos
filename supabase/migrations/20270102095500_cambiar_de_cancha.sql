-- El club casi nunca cancela: si falla una cancha, el turno pasa a otra (Lucas, 02/01/2027).
-- Además, un turno cuyo pago ya se devolvió no se puede mover.

/** Suelta el horario viejo y toma el nuevo en el mismo paso: si el nuevo está ocupado, el turno queda donde estaba.
    A otra cancha en el mismo horario se puede hasta que termine el turno (una luz que se corta a mitad del partido); a otro horario, solo antes de empezar.
    El pago no se toca: vale lo que ya se pagó, aunque ese día tenga otro precio. */
create or replace function public.compra_mover(p_personal uuid, p_compra uuid, p_cancha text, p_dia date, p_hora text, p_motivo text)
returns jsonb language plpgsql set search_path = '' as $$
declare a club.ajustes; c club.compras; antes club.compras; hoy date := club.dia_de(now()); ini timestamptz;
begin
  perform club.exigir(p_personal, 'duena', 'recepcion');
  if length(btrim(coalesce(p_motivo, ''))) < 3 then perform club.error('falta_el_motivo'); end if;
  select * into a from club.ajustes;
  select * into antes from club.compras where id = p_compra for update;
  if not found then perform club.error('no_existe'); end if;
  if antes.estado <> 'confirmada' or not exists (select 1 from club.pagos where compra_id = antes.id and estado = 'valido') then perform club.error('no_se_puede_mover'); end if;
  if p_dia is null or p_dia < hoy or p_dia > hoy + a.dias_adelante then perform club.error('fuera_de_fecha'); end if;
  if not exists (select 1 from unnest(a.horarios) h where to_char(h, 'HH24:MI') = p_hora) then perform club.error('horario_invalido'); end if;
  if not exists (select 1 from club.canchas where id = p_cancha and activa) then perform club.error('cancha_invalida'); end if;
  ini := club.momento(p_dia, p_hora::time);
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
