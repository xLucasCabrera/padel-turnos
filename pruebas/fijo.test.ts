import { after, before, beforeEach, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { dia, huella, levantar, llave, rpc, type Base } from './base.ts'

let b: Base
const DUENA = randomUUID(), RECE = randomUUID(), PROFE = randomUUID()
const llamar = (n: string, a?: Record<string, unknown>) => rpc(b.servidor, n, a)
const sql = async (q: string, v?: unknown[]) => (await b.dueño.query(q, v)).rows
const falla = (p: Promise<unknown>, codigo: string) => assert.rejects(p, (e: Error) => { assert.equal(e.message, codigo); return true })
const dow = (d: string) => new Date(d + 'T12:00Z').getUTCDay()
type Fecha = { id: string; dia: string; hora: string; estado: string; cancha_id: string; codigo: string; falta: string | null; pagar_hasta: string; se_puede_cambiar: boolean }
type Fijo = { id: string; codigo: string; estado: string; primera: string; dias: { dia: number; hora: string; baja: string | null; faltas: number }[]; fechas: Fecha[] }

// Siempre dentro de 3 días: ninguna fecha cae cerca del límite de 24 horas
const F = dia(3), W = dow(F)
let tel = 1155550000, orden = 0
const pedido = (mas: Record<string, unknown> = {}) => ({ p_dias: [{ dia: W, hora: '20:00' }], p_primera: F, p_titular: 'Ana Prueba', p_telefono: String(tel++), p_importe: 60000, p_llave_hash: huella(llave()), ...mas })
const crear = async (mas: Record<string, unknown> = {}) => { const p = pedido(mas), f: Fijo = await llamar('fijo_crear', p); return { ...f, h: p.p_llave_hash as string, tel: p.p_telefono as string } }
const ver = (f: { h: string }): Promise<Fijo> => llamar('fijo_ver', { p_llave_hash: f.h })
/** Abre el cobro de una fecha como el servidor. */
async function abrir(f: { h: string }, id: string) {
  const h = await llamar('fijo_pagar', { p_llave_hash: f.h, p_compra: id }), m = await llamar('cobro_abrir', { p_llave_hash: h })
  if (!m.orden_mp) await llamar('cobro_guardar', { p_cobro: m.cobro, p_orden: `ORD${++orden}`, p_url: 'https://mp/' + orden })
  return { cobro: m.cobro as string, codigo: m.codigo as string, id }
}
const mp = (c: { cobro: string; codigo: string }, estado: string, mas = {}) => llamar('cobro_aplicar', { p_cobro: c.cobro, p: { estado, detalle: null, pagado: estado === 'processed' ? '60000.00' : null, moneda: 'ARS', cuenta: '777', referencia: c.codigo, ...mas } })
const pagar = async (f: { h: string }, id: string) => { const c = await abrir(f, id); await mp(c, 'processed'); return c }
const activo = async (mas = {}) => { const f = await crear(mas); await pagar(f, f.primera); return f }
const vencer = (id: string) => sql(`update club.compras set vence_at = now() - interval '1 second' where id = $1`, [id])
const estado = async (id: string) => (await sql('select estado from club.compras where id = $1', [id]))[0].estado
const tareas = () => sql('select * from club.pendientes where cerrado_at is null order by id')
const ocupadas = async () => (await sql('select count(*)::int n from club.ocupaciones where soltada_at is null'))[0].n

before(async () => {
  b = await levantar()
  for (const [u, n, r] of [[DUENA, 'Vivi', 'duena'], [RECE, 'Recepción', 'recepcion'], [PROFE, 'Laura', 'profe']]) { await sql('insert into auth.users values ($1)', [u]); await sql('insert into club.personal (usuario, nombre, rol) values ($1, $2, $3)', [u, n, r]) }
})
after(() => b?.bajar())
beforeEach(() => sql(`set session_replication_role = replica; truncate club.fijos, club.fijo_llaves, club.fijo_dias, club.compras, club.ocupaciones, club.cobros_mp, club.pagos, club.devoluciones, club.cierres, club.cierre_renglones, club.pendientes, club.historial cascade; set session_replication_role = origin;
  update club.ajustes set fijo_semanas = 4, fijo_horas = 24, fijo_faltas = 2, fijo_impaga_es_falta = true, fijo_renueva = true; update club.canchas set activa = true`))

describe('reservar un turno fijo', () => {
  test('quedan guardadas las cuatro fechas y solo la primera se está pagando; al pagarla, arranca', async () => {
    const f = await crear()
    assert.deepEqual(f.fechas.map((x) => x.dia), [0, 7, 14, 21].map((n) => dia(3 + n))); assert.deepEqual(f.fechas.map((x) => x.estado), ['pagando', 'agendada', 'agendada', 'agendada'])
    assert.equal(f.estado, 'pagando'); assert.equal(new Set(f.fechas.slice(0, 3).map((x) => x.cancha_id)).size, 3, 'pasa por las tres canchas'); assert.equal(f.fechas[3].cancha_id, f.fechas[0].cancha_id)
    await falla(llamar('fijo_pagar', { p_llave_hash: f.h, p_compra: f.fechas[1].id }), 'paso_el_plazo') // todavía no es suyo
    await pagar(f, f.primera); const v = await ver(f)
    assert.equal(v.estado, 'activo'); assert.deepEqual(v.fechas.map((x) => x.estado), ['confirmada', 'agendada', 'agendada', 'agendada'])
    assert.equal((await llamar('cierre_ver', { p_personal: DUENA, p_dia: dia(0) })).medios[0].esperado, 60000, 'lo agendado no suma en la caja')
  })
  test('si el primer pago no sale se sueltan todas; si entra después, se devuelve', async () => {
    const f = await crear(), c = await abrir(f, f.primera); await vencer(f.primera); await mp(c, 'failed')
    assert.equal((await ver(f)).estado, 'liberado'); assert.equal(await ocupadas(), 0); await crear()
    await mp(c, 'processed'); assert.equal(await estado(f.primera), 'liberada'); assert.equal((await sql('select * from club.devoluciones'))[0].motivo, 'el pago entró tarde y el turno fijo ya se había liberado')
  })
  test('sin abrir el pago, a los 10 minutos se suelta solo', async () => {
    const f = await crear(); await vencer(f.primera); await llamar('barrido'); assert.equal(await ocupadas(), 0); assert.equal((await ver(f)).estado, 'liberado')
  })
  test('tres personas en el mismo horario: ninguna choca ni repite la cancha de la semana anterior; la cuarta no entra', async () => {
    const fs = await Promise.all([activo(), activo(), activo()])
    for (const f of fs) for (let i = 1; i < 4; i++) assert.notEqual(f.fechas[i].cancha_id, f.fechas[i - 1].cancha_id)
    for (let i = 0; i < 4; i++) assert.equal(new Set(fs.map((f) => f.fechas[i].cancha_id)).size, 3)
    await falla(crear(), 'ocupado'); assert.equal(await ocupadas(), 12)
    const h = (await llamar('fijo_disponibles')).dias[W].horas.find((x: { hora: string }) => x.hora === '20:00'); assert.deepEqual(h.fechas, [])
  })
  test('veinte a la vez por los mismos lugares: entran tres', async () => {
    const r = await Promise.allSettled(Array.from({ length: 20 }, () => crear())); assert.equal(r.filter((x) => x.status === 'fulfilled').length, 3)
    for (const x of r) if (x.status === 'rejected') assert.equal(x.reason.message, 'ocupado')
  })
  test('una persona ya no puede comprar suelta una fecha del fijo, pero sí la cancha que queda', async () => {
    const f = await activo(), x = f.fechas[1]
    const unico = (c: string) => llamar('turno_crear', { p_cancha: c, p_dia: x.dia, p_hora: '20:00', p_titular: 'Beto', p_telefono: String(tel++), p_importe: 60000, p_llave_hash: huella(llave()) })
    await falla(unico(x.cancha_id), 'ocupado'); await unico(['c1', 'c2', 'c3'].find((c) => c !== x.cancha_id)!)
  })
  test('con turnos sueltos ya vendidos, usa la cancha libre; sin ninguna, esa fecha se saltea y se ve antes', async () => {
    for (const c of ['c1', 'c2']) await llamar('turno_crear', { p_cancha: c, p_dia: dia(10), p_hora: '20:00', p_titular: 'Beto', p_telefono: String(tel++), p_importe: 60000, p_llave_hash: huella(llave()) })
    assert.equal((await crear()).fechas[1].cancha_id, 'c3')
    const ve = (await llamar('fijo_disponibles')).dias[W].horas.find((x: { hora: string }) => x.hora === '20:00').fechas.map((x: { dia: string }) => x.dia)
    assert.deepEqual(ve, [dia(3), dia(17), dia(24)]); assert.deepEqual((await crear()).fechas.map((x) => x.dia), ve)
  })
  test('se guardan todas las fechas que vio la persona, o ninguna', async () => {
    const { p_primera: _, ...p } = pedido(), reservar = (n: number[], mas = {}) => llamar('fijo_reservar', { ...p, p_fechas: n.map((x) => dia(x)), ...mas }), antes = await ocupadas()
    for (const c of ['c1', 'c2', 'c3']) await llamar('turno_crear', { p_cancha: c, p_dia: dia(10), p_hora: '20:00', p_titular: 'Beto', p_telefono: String(tel++), p_importe: 60000, p_llave_hash: huella(llave()) })
    const conBeto = await ocupadas(); assert.notEqual(conBeto, antes)
    await falla(reservar([3, 10, 17, 24]), 'cambio_la_fecha'); await falla(reservar([3, 17]), 'cambio_la_fecha'); await falla(reservar([]), 'datos_invalidos'); assert.equal(await ocupadas(), conBeto)
    const f: Fijo = await reservar([24, 3, 17]); assert.deepEqual(f.fechas.map((x) => x.dia), [dia(3), dia(17), dia(24)])
    assert.equal((await reservar([3, 17, 24])).id, f.id)
    await pagar({ h: p.p_llave_hash as string }, f.primera); assert.equal((await reservar([3, 17, 24])).estado, 'activo') // el mismo pedido otra vez
  })
  test('varios días, cada uno con su hora; paga la más cercana', async () => {
    const f = await crear({ p_dias: [{ dia: dow(dia(5)), hora: '18:30' }, { dia: W, hora: '20:00' }] }); assert.equal(f.fechas.length, 8); assert.equal(f.fechas[0].dia, F); assert.equal(f.primera, f.fechas[0].id); assert.equal(f.dias.length, 2)
  })
  test('misma llave, misma reserva; datos raros, precio o fecha cambiados no pasan ni dejan nada', async () => {
    const p = pedido(), [x, y] = await Promise.all([llamar('fijo_crear', p), llamar('fijo_crear', p)]); assert.equal(x.id, y.id); await falla(llamar('fijo_crear', { ...p, p_dias: [{ dia: W, hora: '18:30' }] }), 'llave_usada')
    const antes = await ocupadas()
    for (const [mas, e] of [[{ p_dias: [] }, 'datos_invalidos'], [{ p_dias: {} }, 'datos_invalidos'], [{ p_dias: [{ dia: 9, hora: '20:00' }] }, 'horario_invalido'], [{ p_dias: [{ dia: W, hora: '20:10' }] }, 'horario_invalido'],
      [{ p_dias: [{ dia: W, hora: '20:00' }, { dia: W, hora: '18:30' }] }, 'horario_invalido'], [{ p_titular: '' }, 'datos_invalidos'], [{ p_importe: 1 }, 'cambio_el_precio'], [{ p_primera: dia(10) }, 'cambio_la_fecha'], [{ p_personal: PROFE }, 'sin_permiso']] as const) await falla(crear(mas), e)
    assert.equal(await ocupadas(), antes)
  })
  test('con el código y el celular se entra desde otro aparato; con otro celular no', async () => {
    const f = await activo(), h = huella(llave()); await falla(llamar('fijo_entrar', { p_codigo: f.codigo, p_telefono: '1100000000', p_llave_hash: h }), 'no_existe')
    await llamar('fijo_entrar', { p_codigo: f.codigo.toLowerCase(), p_telefono: f.tel, p_llave_hash: h }); assert.equal((await ver({ h })).id, f.id); assert.equal((await ver(f)).id, f.id)
    const otro = await activo(); await falla(llamar('fijo_pagar', { p_llave_hash: h, p_compra: otro.fechas[1].id }), 'no_existe')
  })
})

describe('pagar las demás fechas', () => {
  test('se paga de a una; si la tarjeta no pasa, la fecha sigue siendo suya y puede probar otra vez', async () => {
    const f = await activo(), x = f.fechas[1].id, c = await abrir(f, x); await mp(c, 'failed'); await vencer(x); await mp(c, 'failed'); assert.equal(await estado(x), 'agendada')
    const d = await abrir(f, x); assert.notEqual(d.cobro, c.cobro, 'no reusa un link vencido'); await mp(d, 'processed'); assert.equal(await estado(x), 'confirmada')
    await mp(c, 'processed'); assert.equal((await sql('select * from club.devoluciones'))[0].motivo, 'se pagó dos veces'); assert.equal(await estado(f.fechas[2].id), 'agendada')
  })
  test('dejó el pago a medias: se cancela la orden y vuelve a "falta pagar" sin soltar la cancha', async () => {
    const f = await activo(), x = f.fechas[1].id, c = await abrir(f, x), antes = await ocupadas(); await vencer(x); assert.equal((await mp(c, 'created')).hacer, 'cancelar'); await mp(c, 'canceled')
    assert.equal(await estado(x), 'agendada'); assert.equal(await ocupadas(), antes)
  })
  test('un pago demorado entra con la fecha agendada: la confirma', async () => {
    const f = await activo(), x = f.fechas[1].id, c = await abrir(f, x); await vencer(x); await mp(c, 'failed'); await mp(c, 'processed'); assert.equal(await estado(x), 'confirmada')
  })
  test('no se pagó 24 h antes: se libera esa sola y cuenta como falta; con el ajuste apagado, no', async () => {
    const f = await activo(); await llamar('fijos_barrido'); assert.equal(await estado(f.fechas[1].id), 'agendada')
    await sql(`update club.compras set pagar_hasta = now() - interval '1 minute', inicia_at = now() + interval '23 hours 59 minutes', termina_at = now() + interval '25 hours 29 minutes' where id = $1`, [f.fechas[1].id])
    assert.equal((await llamar('fijos_barrido')).sueltas, 1)
    let v = await ver(f); assert.equal(v.fechas.find((x) => x.id === f.fechas[1].id)!.falta, 'no_pago'); assert.equal(v.estado, 'activo'); assert.equal(await estado(f.fechas[2].id), 'agendada')
    await sql('update club.ajustes set fijo_impaga_es_falta = false')
    await sql(`update club.compras set pagar_hasta = now() - interval '1 minute', inicia_at = now() + interval '23 hours', termina_at = now() + interval '24 hours 30 minutes' where id = $1`, [f.fechas[2].id])
    await llamar('fijos_barrido'); v = await ver(f); assert.equal(v.fechas.find((x) => x.id === f.fechas[2].id)!.falta, null)
  })
  test('empezó a pagar justo antes del límite: vale aunque se apruebe después', async () => {
    const f = await activo(), x = f.fechas[1].id, c = await abrir(f, x); await sql(`update club.compras set pagar_hasta = now() - interval '3 minutes' where id = $1`, [x])
    await llamar('fijos_barrido'); await mp(c, 'processed'); assert.equal(await estado(x), 'confirmada')
  })
  test('pasado el límite no se puede empezar a pagar', async () => {
    const f = await activo(), x = f.fechas[1].id; await sql(`update club.compras set pagar_hasta = now() where id = $1`, [x]); await falla(llamar('fijo_pagar', { p_llave_hash: f.h, p_compra: x }), 'paso_el_plazo')
  })
  test('una fecha a menos de 24 h al reservar tiene dos horas para pagarse, y si no la paga no es falta', async () => {
    const d = dia(1), f = await crear({ p_dias: [{ dia: dow(d), hora: '08:00' }], p_primera: d }); await pagar(f, f.primera)
    await sql(`update club.ajustes set fijo_horas = 72`) // ahora una fecha a 48 h cae adentro del plazo
    const g = await crear({ p_dias: [{ dia: dow(dia(1)), hora: '09:30' }, { dia: dow(dia(2)), hora: '09:30' }], p_primera: dia(1) }); await pagar(g, g.primera)
    const x = g.fechas[1]; assert.ok(Date.parse(x.pagar_hasta) > Date.now() + 110 * 60e3 && Date.parse(x.pagar_hasta) < Date.now() + 121 * 60e3)
    await sql(`update club.compras set pagar_hasta = now() where id = $1`, [x.id]); await llamar('fijos_barrido'); const y = (await ver(g)).fechas.find((z) => z.id === x.id)!; assert.deepEqual([y.estado, y.falta], ['liberada', null])
  })
  test('en el local: recepción la cobra con posnet, y mientras tanto no se cobra por la web', async () => {
    const f = await activo(), x = f.fechas[1].id; await llamar('fijo_cobrar', { p_personal: RECE, p_compra: x }); await llamar('fijo_cobrar', { p_personal: RECE, p_compra: x })
    await falla(abrir(f, x), 'se_paga_en_recepcion')
    await llamar('posnet_cobrar', { p_personal: RECE, p_compra: x, p_terminal: 'T1', p_lote: '1', p_cupon: '9', p_fecha: dia(0), p_importe: 60000 }); assert.equal(await estado(x), 'confirmada')
    await falla(llamar('fijo_cobrar', { p_personal: RECE, p_compra: x }), 'no_corresponde')
  })
  test('anotado en el club: arranca con el posnet y después se paga en línea', async () => {
    const f = await crear({ p_personal: RECE }); await llamar('posnet_cobrar', { p_personal: RECE, p_compra: f.primera, p_terminal: 'T1', p_lote: '1', p_cupon: '1', p_fecha: dia(0), p_importe: 60000 })
    assert.equal((await ver(f)).estado, 'activo'); await pagar(f, f.fechas[1].id); assert.equal(await estado(f.fechas[1].id), 'confirmada')
  })
})

describe('semana a semana', () => {
  /** Como si hubiera pasado una semana desde la primera fecha. */
  const semana = (f: Fijo) => sql(`update club.compras set inicia_at = inicia_at - interval '7 days', termina_at = termina_at - interval '7 days', fecha_fija = fecha_fija - 7, pagar_hasta = pagar_hasta - interval '7 days' where fijo_id = $1`, [f.id])
    .then(() => sql(`update club.ocupaciones o set durante = tstzrange(c.inicia_at, c.termina_at) from club.compras c where c.id = o.compra_id`))
  test('se renueva solo: siempre quedan cuatro fechas guardadas, sin repetir cancha', async () => {
    const f = await activo(); assert.deepEqual(await llamar('fijos_barrido'), { sueltas: 0, nuevas: 0 })
    for (const x of f.fechas.slice(1)) await pagar(f, x.id)
    await semana(f); assert.deepEqual(await llamar('fijos_barrido'), { sueltas: 0, nuevas: 1 }); assert.deepEqual(await llamar('fijos_barrido'), { sueltas: 0, nuevas: 0 })
    const v = (await ver(f)).fechas; assert.equal(v.at(-1)!.dia, dia(24)); assert.equal(v.at(-1)!.estado, 'agendada')
  })
  test('con la renovación apagada termina con su última fecha', async () => {
    await sql('update club.ajustes set fijo_renueva = false'); const f = await activo(); for (const x of f.fechas.slice(1)) await pagar(f, x.id)
    await semana(f); assert.equal((await llamar('fijos_barrido')).nuevas, 0); assert.equal((await ver(f)).estado, 'activo')
    for (let i = 0; i < 3; i++) await semana(f)
    await llamar('fijos_barrido'); assert.equal((await ver(f)).estado, 'baja')
  })
  test('dejar el turno: lo pagado queda, lo demás se suelta y otro puede tomar el lugar', async () => {
    const f = await activo(); await pagar(f, f.fechas[1].id); const v: Fijo = await llamar('fijo_dejar', { p_llave_hash: f.h })
    assert.equal(v.estado, 'baja'); assert.deepEqual(v.fechas.map((x) => x.estado), ['confirmada', 'confirmada', 'liberada', 'liberada']); assert.equal((await llamar('fijos_barrido')).nuevas, 0); assert.equal(await ocupadas(), 2)
    await activo(); await activo(); await activo({ p_primera: dia(17) }) // el tercero arranca cuando se terminan las fechas que el anterior ya pagó
  })
})

describe('faltas y cambios', () => {
  const jugada = (id: string, horas = 2) => sql(`update club.compras set inicia_at = now() - $2 * interval '1 hour', termina_at = now() - $2 * interval '1 hour' + interval '90 minutes', fecha_fija = club.dia_de(now()) - $2::int where id = $1`, [id, horas])
  const falto = (id: string, p_falto = true) => llamar('fijo_falta', { p_personal: RECE, p_compra: id, p_falto })
  const mismoMes = (fs: Fecha[]) => sql(`update club.compras set fecha_fija = date_trunc('month', club.dia_de(now()))::date + array_position($1::uuid[], id) where id = any($1::uuid[])`, [fs.map((x) => x.id)])
  test('dos faltas en el mes: queda en Pendientes, y al confirmarla pierde ese día y conserva el otro y lo pagado', async () => {
    const f = await crear({ p_dias: [{ dia: W, hora: '20:00' }, { dia: dow(dia(4)), hora: '20:00' }] }); await pagar(f, f.primera)
    const mios = f.fechas.filter((x) => dow(x.dia) === W); await pagar(f, mios[1].id); await pagar(f, mios[2].id); await falla(falto(mios[0].id), 'no_corresponde') // todavía no se jugó
    await jugada(mios[0].id, 4); await jugada(mios[1].id, 2); await mismoMes(mios)
    await falto(mios[0].id); await falto(mios[0].id); assert.equal((await tareas()).length, 0)
    await falto(mios[1].id); const [t] = await tareas(); assert.equal(t.tipo, 'faltas_fijo'); assert.equal((await ver(f)).dias.filter((d) => d.baja).length, 0)
    await falto(mios[1].id, false); assert.equal((await tareas()).length, 0, 'se cargó mal: se saca y la tarea se cierra'); await falto(mios[1].id)
    const [u] = await tareas(); await falla(llamar('fijo_faltas_decidir', { p_personal: RECE, p_id: u.id, p_libera: true, p_motivo: '' }), 'falta_el_motivo')
    await llamar('fijo_faltas_decidir', { p_personal: RECE, p_id: u.id, p_libera: true, p_motivo: 'no avisaron' })
    const v = await ver(f); assert.equal(v.estado, 'activo'); assert.equal(v.dias.filter((d) => d.baja).length, 1); assert.equal(await estado(mios[2].id), 'confirmada'); assert.equal(await estado(mios[3].id), 'liberada')
    assert.ok(v.fechas.filter((x) => dow(x.dia) !== W && x.estado === 'agendada').length === 4); assert.equal((await tareas()).length, 0)
  })
  test('recepción puede perdonarla; en otro mes la cuenta arranca de cero', async () => {
    const f = await activo(); await pagar(f, f.fechas[1].id); await jugada(f.fechas[0].id, 4); await jugada(f.fechas[1].id, 2)
    await sql(`update club.compras set fecha_fija = fecha_fija - 40 where id = $1`, [f.fechas[0].id]); await falto(f.fechas[0].id); await falto(f.fechas[1].id); assert.equal((await tareas()).length, 0)
    await mismoMes(f.fechas.slice(0, 2)); await falto(f.fechas[1].id, false); await falto(f.fechas[1].id); const [t] = await tareas()
    await llamar('fijo_faltas_decidir', { p_personal: RECE, p_id: t.id, p_libera: false, p_motivo: 'avisó que estaba internado' }); assert.equal((await tareas()).length, 0); assert.equal((await ver(f)).estado, 'activo')
  })
  test('cambiar una fecha paga con 24 h de aviso; tarde, sin pagar u ocupado no', async () => {
    const f = await activo(), cambiar = (id: string, d = dia(6), p_hora = '18:30') => llamar('fijo_cambiar', { p_llave_hash: f.h, p_compra: id, p_dia: d, p_hora })
    await falla(cambiar(f.fechas[1].id), 'no_se_puede_mover'); await falla(cambiar(f.primera, dia(20)), 'fuera_de_fecha')
    for (const c of ['c1', 'c2', 'c3']) await llamar('cancha_cerrar', { p_personal: RECE, p_cancha: c, p_dia: dia(5), p_hora: '18:30', p_resto: false, p_motivo: 'torneo' })
    await falla(cambiar(f.primera, dia(5)), 'ocupado'); assert.equal((await ver(f)).fechas[0].dia, F, 'si falla, conserva la que tenía')
    const c = await cambiar(f.primera); assert.deepEqual([c.dia, c.hora, c.estado, c.falta], [dia(6), '18:30', 'confirmada', null]); await cambiar(f.primera); assert.equal((await sql(`select 1 from club.historial where accion = 'cambiada_de_dia'`)).length, 1)
    await llamar('fijos_barrido'); assert.equal((await ver(f)).fechas.length, 4, 'la fecha cambiada no se vuelve a agendar')
    await sql(`update club.compras set inicia_at = now() + interval '23 hours', termina_at = now() + interval '25 hours' where id = $1`, [f.primera]); await falla(cambiar(f.primera, dia(7)), 'tarde_para_cambiar')
  })
  test('falló la cancha: una fecha sin pagar pasa a otra en el mismo horario, aunque falten semanas', async () => {
    const f = await activo(), x = f.fechas[3], otra = ['c1', 'c2', 'c3'].find((c) => c !== x.cancha_id)!
    const mover = (mas = {}) => llamar('compra_mover', { p_personal: RECE, p_compra: x.id, p_cancha: otra, p_dia: x.dia, p_hora: '20:00', p_motivo: 'se rompió la red', ...mas })
    assert.equal((await mover()).cancha_id, otra); assert.equal(await estado(x.id), 'agendada'); await falla(mover({ p_dia: dia(4) }), 'no_se_puede_mover')
  })
  test('Panel: lista, baja con motivo y permisos', async () => {
    const f = await activo(), l = await llamar('fijos_ver', { p_personal: RECE }); assert.equal(l.length, 1); assert.equal(l[0].telefono, f.tel)
    for (const p of [llamar('fijos_ver', { p_personal: PROFE }), llamar('fijo_baja', { p_personal: PROFE, p_fijo: f.id, p_motivo: 'porque sí' })]) await falla(p, 'sin_permiso')
    await llamar('fijo_baja', { p_personal: RECE, p_fijo: f.id, p_motivo: 'pidió por teléfono' }); assert.equal((await ver(f)).estado, 'baja'); assert.equal(await estado(f.primera), 'confirmada')
  })
})
