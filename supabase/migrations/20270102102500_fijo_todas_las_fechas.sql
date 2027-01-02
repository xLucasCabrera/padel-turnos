/**
 * Turno fijo: se guardan todas las fechas que vio la persona, o ninguna.
 * fijo_crear solo miraba la primera: si otra del mes se ocupaba mientras tanto, se guardaba sin esa fecha y sin avisar.
 * El servidor llama a esta; fijo_crear queda como el paso de adentro. El error deshace todo lo guardado.
 */
create function public.fijo_reservar(p_dias jsonb, p_fechas jsonb, p_titular text, p_telefono text, p_importe numeric, p_llave_hash text,
  p_cliente text default null, p_personal uuid default null) returns jsonb language plpgsql set search_path = '' as $$
declare r jsonb; vistas date[]; hay date[];
begin
  if jsonb_typeof(p_fechas) is distinct from 'array' then perform club.error('datos_invalidos'); end if;
  select array_agg(x::date order by x::date) into vistas from jsonb_array_elements_text(p_fechas) x;
  if vistas is null then perform club.error('datos_invalidos'); end if;
  r := public.fijo_crear(p_dias, vistas[1], p_titular, p_telefono, p_importe, p_llave_hash, p_cliente, p_personal);
  if r->>'estado' <> 'pagando' then return r; end if; -- el mismo pedido repetido, cuando ya se pagó: no hay nada que comparar
  select array_agg(fecha_fija order by fecha_fija) into hay from club.compras where fijo_id = (r->>'id')::uuid;
  if hay is distinct from vistas then perform club.error('cambio_la_fecha'); end if;
  return r;
end $$;
revoke all on function public.fijo_reservar(jsonb, jsonb, text, text, numeric, text, text, uuid) from public, anon, authenticated;
grant execute on function public.fijo_reservar(jsonb, jsonb, text, text, numeric, text, text, uuid) to service_role;
