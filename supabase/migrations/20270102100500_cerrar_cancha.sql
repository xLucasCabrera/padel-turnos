-- Cerrar una cancha que falló, para que la web y recepción no la vendan.

/** Cierra un horario, o desde ahí hasta el fin del día. Un renglón por horario: los que ya tienen un turno o una clase no se tocan
    y vuelven en `con_turno`, para pasarlos a otra cancha. Repetir el pedido no duplica nada. */
create function public.cancha_cerrar(p_personal uuid, p_cancha text, p_dia date, p_hora text, p_resto boolean, p_motivo text)
returns jsonb language plpgsql set search_path = '' as $$
declare a club.ajustes; h time; r tstzrange; tipo_actual text; cerrados text[] := '{}'; ocupados text[] := '{}';
begin
  perform club.exigir(p_personal, 'duena', 'recepcion');
  if length(btrim(coalesce(p_motivo, ''))) < 3 then perform club.error('falta_el_motivo'); end if;
  select * into a from club.ajustes;
  if p_dia is null or p_dia < club.dia_de(now()) or p_dia > club.dia_de(now()) + 60 then perform club.error('fuera_de_fecha'); end if;
  if not exists (select 1 from unnest(a.horarios) x where to_char(x, 'HH24:MI') = p_hora) then perform club.error('horario_invalido'); end if;
  if not exists (select 1 from club.canchas where id = p_cancha and activa) then perform club.error('cancha_invalida'); end if;
  if club.momento(p_dia, p_hora::time) + a.duracion <= now() then perform club.error('ya_empezo'); end if;
  perform pg_advisory_xact_lock(hashtextextended('cancha:' || p_cancha || p_dia, 0)); -- la misma fila que club.ocupar
  for h in select x from unnest(a.horarios) x where x = p_hora::time or (coalesce(p_resto, false) and x > p_hora::time) order by x loop
    r := tstzrange(club.momento(p_dia, h), club.momento(p_dia, h) + a.duracion);
    select o.tipo into tipo_actual from club.ocupaciones o where o.soltada_at is null and o.cancha_id = p_cancha and o.durante && r order by (o.tipo = 'cierre') limit 1;
    if not found then
      insert into club.ocupaciones (cancha_id, durante, tipo, motivo) values (p_cancha, r, 'cierre', btrim(p_motivo));
      cerrados := cerrados || to_char(h, 'HH24:MI');
    elsif tipo_actual <> 'cierre' then ocupados := ocupados || to_char(h, 'HH24:MI'); end if;
  end loop;
  if cerrados <> '{}' then
    perform club.anotar(p_personal, 'cancha_cerrada', null, jsonb_build_object('cancha', p_cancha, 'dia', p_dia, 'horarios', cerrados, 'motivo', btrim(p_motivo)));
  end if;
  return jsonb_build_object('cerrados', cerrados, 'con_turno', ocupados);
end $$;

/** Vuelve a abrir un horario cerrado, o todos los que siguen ese día. */
create function public.cancha_abrir(p_personal uuid, p_cancha text, p_dia date, p_hora text, p_resto boolean)
returns void language plpgsql set search_path = '' as $$
declare n int;
begin
  perform club.exigir(p_personal, 'duena', 'recepcion');
  if p_dia is null or coalesce(p_hora, '') !~ '^([01]\d|2[0-3]):[0-5]\d$' then perform club.error('datos_invalidos'); end if;
  update club.ocupaciones set soltada_at = now() where soltada_at is null and tipo = 'cierre' and cancha_id = p_cancha
    and (lower(durante) = club.momento(p_dia, p_hora::time)
      or coalesce(p_resto, false) and lower(durante) > club.momento(p_dia, p_hora::time) and lower(durante) < club.momento(p_dia + 1, '00:00'));
  get diagnostics n = row_count;
  if n = 0 then perform club.error('no_corresponde'); end if;
  perform club.anotar(p_personal, 'cancha_abierta', null, jsonb_build_object('cancha', p_cancha, 'dia', p_dia, 'hora', p_hora, 'resto', coalesce(p_resto, false)));
end $$;
revoke all on function public.cancha_cerrar(uuid, text, date, text, boolean, text), public.cancha_abrir(uuid, text, date, text, boolean) from public, anon, authenticated;
grant execute on function public.cancha_cerrar(uuid, text, date, text, boolean, text), public.cancha_abrir(uuid, text, date, text, boolean) to service_role;
