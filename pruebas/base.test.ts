import { after, before, beforeEach, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { dia, huella, levantar, llave, rpc, type Base } from './base.ts'

let b: Base
const DUENA = randomUUID(), RECE = randomUUID(), PROFE = randomUUID()
const llamar = (n: string, a?: Record<string, unknown>) => rpc(b.servidor, n, a)
const sql = async (q: string, v?: unknown[]) => (await b.dueño.query(q, v)).rows
const falla = (p: Promise<unknown>, codigo: string) => assert.rejects(p, (e: Error) => { assert.equal(e.message, codigo); return true })

let tel = 1155550000, orden = 0
const pedir = (mas: Record<string, unknown> = {}) => ({ p_cancha: 'c1', p_dia: dia(3), p_hora: '20:00', p_titular: 'Ana Prueba', p_telefono: String(tel++),
  p_importe: 60000, p_llave_hash: huella(llave()), ...mas })
/** Reserva y abre el cobro, como hace el servidor. */
async function comprar(mas: Record<string, unknown> = {}) {
  const a = pedir(mas), c = await llamar('turno_crear', a), m = await llamar('cobro_abrir', { p_llave_hash: a.p_llave_hash }), o = `ORD${++orden}`
  await llamar('cobro_guardar', { p_cobro: m.cobro, p_orden: o, p_url: 'https://mp/' + o })
  return { id: c.id as string, codigo: c.codigo as string, h: a.p_llave_hash as string, cobro: m.cobro as string, orden: o }
}
type C = Awaited<ReturnType<typeof comprar>>
const mp = (c: C, estado: string, mas = {}) => llamar('cobro_aplicar', { p_cobro: c.cobro, p: { estado, detalle: estado === 'processed' ? 'accredited' : null, pagado: estado === 'processed' ? '60000.00' : null, moneda: 'ARS', cuenta: '777', referencia: c.codigo, ...mas } })
const vencer = (c: C) => sql(`update club.compras set vence_at = now() - interval '1 second' where id = $1`, [c.id])
const estado = async (id: string) => (await sql('select estado from club.compras where id = $1', [id]))[0].estado
const devs = (id: string) => sql('select d.* from club.devoluciones d join club.pagos g on g.id = d.pago_id where g.compra_id = $1', [id])
const tareas = (id?: string) => sql('select * from club.pendientes where cerrado_at is null and ($1::uuid is null or compra_id = $1) order by id', [id ?? null])

before(async () => {
  b = await levantar()
  for (const [u, n, r] of [[DUENA, 'Vivi', 'duena'], [RECE, 'Recepción', 'recepcion'], [PROFE, 'Laura', 'profe']]) {
    await sql('insert into auth.users values ($1)', [u]); await sql('insert into club.personal (usuario, nombre, rol) values ($1, $2, $3)', [u, n, r])
  }
})
after(() => b?.bajar())
beforeEach(async () => { // cada prueba arranca con la agenda y la caja vacías; los disparadores de "no se borra" se saltean solo acá
  await sql(`set session_replication_role = replica; truncate club.compras, club.ocupaciones, club.cobros_mp, club.pagos, club.devoluciones, club.cierres, club.cierre_renglones, club.pendientes, club.historial cascade; set session_replication_role = origin`)
})

describe('las cinco pruebas de la etapa 2', () => {
  test('dos personas quieren el mismo turno a la vez: una sola llega a pagar', async () => {
    const r = await Promise.allSettled(Array.from({ length: 20 }, () => llamar('turno_crear', pedir())))
    assert.equal(r.filter((x) => x.status === 'fulfilled').length, 1)
    for (const x of r) if (x.status === 'rejected') assert.equal(x.reason.message, 'ocupado')
    assert.equal((await sql('select count(*)::int n from club.compras'))[0].n, 1, 'los que perdieron no dejan nada guardado')
  })

  test('el aviso de Mercado Pago no llega: al vencer se consulta y se confirma igual', async () => {
    const c = await comprar(); await vencer(c)
    assert.deepEqual(await llamar('barrido'), { liberadas: 0 }, 'con una orden abierta no se libera a ciegas')
    await sql(`update club.cobros_mp set proxima_consulta_at = now()`)
    assert.deepEqual(await llamar('cobros_para_revisar'), [c.cobro])
    assert.deepEqual(await llamar('cobros_para_revisar'), [], 'otra revisión a la vez no toma el mismo')
    await mp(c, 'processed')
    assert.equal(await estado(c.id), 'confirmada')
  })

  test('el pago se aprueba cuando el horario ya es de otro: una reserva y una devolución', async () => {
    const a = await comprar(); await vencer(a); await mp(a, 'canceled')
    const z = await comprar(); await mp(z, 'processed')
    await Promise.all([mp(a, 'processed'), mp(a, 'processed'), mp(a, 'processed')])
    assert.equal(await estado(z.id), 'confirmada'); assert.equal(await estado(a.id), 'liberada')
    assert.equal((await devs(a.id)).length, 1); assert.equal((await devs(z.id)).length, 0)
    const [d] = await llamar('devoluciones_para_enviar')
    assert.equal(d.orden_mp, a.orden)
    assert.deepEqual(await llamar('devoluciones_para_enviar'), [], 'no se manda dos veces')
    await llamar('devolucion_resultado', { p_id: d.id, p_resultado: 'hecha' }); await llamar('devolucion_resultado', { p_id: d.id, p_resultado: 'hecha' })
    const caja = await llamar('cierre_ver', { p_personal: DUENA, p_dia: dia(0) })
    assert.equal(caja.medios[0].esperado, 60000)
  })

  test('el mismo cobro de posnet entra una vez; dos terminales con igual cupón entran las dos', async () => {
    const venta = (cancha: string) => llamar('turno_crear', pedir({ p_cancha: cancha, p_personal: RECE }))
    const [x, y, z] = [await venta('c1'), await venta('c2'), await venta('c3')]
    const cupon = (c: { id: string }, terminal: string, n = '00123') => llamar('posnet_cobrar', { p_personal: RECE, p_compra: c.id, p_terminal: terminal, p_lote: '7', p_cupon: n, p_fecha: dia(0), p_importe: 60000 })
    assert.equal((await cupon(x, 'T1')).estado, 'confirmada')
    assert.equal((await cupon(x, 'T1')).estado, 'confirmada', 'tocar dos veces Guardar no suma')
    await falla(cupon(y, 't1 ', '123'), 'cupon_repetido')
    assert.equal(await estado(y.id), 'pagando')
    assert.equal((await cupon(z, 'T2')).estado, 'confirmada')
    assert.equal((await sql('select count(*)::int n from club.pagos'))[0].n, 2)
  })

  test('el día cierra con $ 60.000 de diferencia: queda en Pendientes hasta que se explica', async () => {
    await mp(await comprar(), 'processed')
    const r = await llamar('cierre_hacer', { p_personal: RECE, p_dia: dia(0), p_mercadopago: 0, p_posnet: 0 })
    assert.equal(r.cierre.renglones.find((x: { medio: string }) => x.medio === 'mercadopago').diferencia, -60000)
    const [t] = await llamar('pendientes_ver', { p_personal: DUENA })
    assert.equal(t.tipo, 'diferencia_caja'); assert.equal(t.importe, -60000); assert.equal(t.responsable, 'Recepción'); assert.ok(t.vence_at)
    await falla(llamar('pendiente_explicar', { p_personal: DUENA, p_id: t.id, p_texto: ' ' }), 'falta_la_explicacion')
    assert.equal((await llamar('pendientes_ver', { p_personal: DUENA })).length, 1)
    await llamar('pendiente_explicar', { p_personal: DUENA, p_id: t.id, p_texto: 'Se contó antes de que acreditara' })
    assert.equal((await llamar('pendientes_ver', { p_personal: DUENA })).length, 0)
    await falla(llamar('cierre_hacer', { p_personal: RECE, p_dia: dia(0), p_mercadopago: 60000, p_posnet: 0 }), 'ya_estaba_cerrada')
  })
})

describe('reservar', () => {
  test('la misma llave dos veces es la misma compra', async () => {
    const a = pedir(); const [x, y] = await Promise.all([llamar('turno_crear', a), llamar('turno_crear', a)])
    assert.equal(x.id, y.id)
    await falla(llamar('turno_crear', { ...a, p_hora: '18:30' }), 'llave_usada')
  })
  test('la base rechaza una clase o un cierre que se cruza a medias', async () => {
    await llamar('turno_crear', pedir())
    await assert.rejects(sql(`insert into club.ocupaciones (cancha_id, durante, tipo) select cancha_id, tstzrange(inicia_at + interval '30 minutes', termina_at + interval '1 hour'), 'cierre' from club.compras`), /sin_cruces/)
    await sql(`insert into club.ocupaciones (cancha_id, durante, tipo) select cancha_id, tstzrange(termina_at, termina_at + interval '1 hour'), 'cierre' from club.compras`)
  })
  test('fechas, horarios, precio y datos inválidos', async () => {
    for (const [mas, e] of [[{ p_dia: dia(-1) }, 'fuera_de_fecha'], [{ p_dia: dia(15) }, 'fuera_de_fecha'], [{ p_hora: '20:15' }, 'horario_invalido'], [{ p_cancha: 'c9' }, 'cancha_invalida'],
      [{ p_importe: 1 }, 'cambio_el_precio'], [{ p_titular: ' ' }, 'datos_invalidos'], [{ p_telefono: 'x' }, 'datos_invalidos'], [{ p_personal: PROFE }, 'sin_permiso'], [{ p_personal: randomUUID() }, 'sin_acceso']] as const)
      await falla(llamar('turno_crear', pedir(mas)), e)
    await falla(llamar('turno_disponibles', { p_dia: dia(15) }), 'fuera_de_fecha')
    assert.equal((await llamar('turno_crear', pedir({ p_dia: dia(14) }))).estado, 'pagando')
  })
  test('una persona no puede guardarse la agenda entera sin pagar', async () => {
    const p_telefono = '1144440000'
    await llamar('turno_crear', pedir({ p_telefono })); await llamar('turno_crear', pedir({ p_telefono, p_cancha: 'c2' }))
    await falla(llamar('turno_crear', pedir({ p_telefono, p_cancha: 'c3' })), 'demasiadas_reservas')
  })
  test('lo tomado deja de figurar libre, y al que llega después se le dice si ya venció', async () => {
    const c = await comprar()
    const libres = async () => (await llamar('turno_disponibles', { p_dia: dia(3) })).horarios.find((h: { hora: string }) => h.hora === '20:00').libres
    assert.deepEqual(await libres(), ['c2', 'c3']); await vencer(c)
    await assert.rejects(llamar('turno_crear', pedir()), (e: { detail: string }) => { assert.deepEqual(JSON.parse(e.detail), { vencida: true, cobro: c.cobro }); return true })
    await mp(c, 'canceled'); assert.deepEqual(await libres(), ['c1', 'c2', 'c3'])
  })
})

describe('pagar', () => {
  test('sin orden abierta, a los 10 minutos se suelta sola', async () => {
    const x = await llamar('turno_crear', pedir()); assert.deepEqual(await llamar('barrido'), { liberadas: 0 })
    await sql(`update club.compras set vence_at = now()`); assert.deepEqual(await llamar('barrido'), { liberadas: 1 }); assert.equal(await estado(x.id), 'liberada')
  })
  test('orden sin pagar al vencer: pide cancelarla; si no se puede, no se vende a otro', async () => {
    const c = await comprar()
    assert.equal((await mp(c, 'created')).hacer, null, 'con tiempo por delante no se toca')
    await vencer(c)
    assert.deepEqual(await mp(c, 'created'), { estado: 'pagando', hacer: 'cancelar' })
    assert.equal((await mp(c, 'created', { no_cancelo: true })).estado, 'verificando')
    await falla(llamar('turno_crear', pedir()), 'ocupado')
    assert.equal((await tareas(c.id))[0].para_rol, 'recepcion')
    await mp(c, 'processed'); assert.equal(await estado(c.id), 'confirmada'); assert.equal((await tareas(c.id)).length, 0)
  })
  test('Mercado Pago no responde: queda verificando y una hora antes sube a la dueña', async () => {
    const c = await comprar(); await llamar('cobro_sin_respuesta', { p_cobro: c.cobro }); assert.equal(await estado(c.id), 'pagando')
    await vencer(c); await llamar('cobro_sin_respuesta', { p_cobro: c.cobro }); assert.equal(await estado(c.id), 'verificando')
    await sql(`update club.compras set inicia_at = now() + interval '50 minutes', termina_at = now() + interval '140 minutes'`)
    await llamar('barrido'); assert.equal((await tareas(c.id))[0].para_rol, 'duena')
    await falla(llamar('compra_resolver', { p_personal: RECE, p_compra: c.id, p_accion: 'liberar', p_motivo: 'no entró nada' }), 'sin_permiso')
    await llamar('compra_resolver', { p_personal: DUENA, p_compra: c.id, p_accion: 'liberar', p_motivo: 'no entró nada' })
    assert.equal(await estado(c.id), 'liberada'); assert.equal((await tareas(c.id)).length, 0)
  })
  test('un estado desconocido se trata como posible pago', async () => { const c = await comprar(); await vencer(c); await mp(c, 'algo_nuevo'); assert.equal(await estado(c.id), 'verificando') })
  test('tarjeta rechazada: puede probar de nuevo con otra orden, y la primera se sigue vigilando', async () => {
    const c = await comprar(); await mp(c, 'failed')
    const n = await llamar('cobro_abrir', { p_llave_hash: c.h }); assert.notEqual(n.cobro, c.cobro); assert.equal(n.url, null)
    assert.equal((await llamar('cobro_abrir', { p_llave_hash: c.h })).cobro, n.cobro, 'pedirlo otra vez no abre una tercera')
    await llamar('cobro_guardar', { p_cobro: n.cobro, p_orden: 'ORDb', p_url: 'u' })
    await mp({ ...c, cobro: n.cobro }, 'processed'); assert.equal(await estado(c.id), 'confirmada')
    await mp(c, 'processed') // pagó dos veces
    const d = await devs(c.id); assert.equal(d.length, 1); assert.equal(d[0].motivo, 'se pagó dos veces'); assert.equal(await estado(c.id), 'confirmada')
  })
  test('pago tarde, nadie le avisó y sigue libre: se confirma', async () => {
    const c = await comprar(); await vencer(c); await mp(c, 'failed'); assert.equal(await estado(c.id), 'liberada')
    await mp(c, 'processed'); assert.equal(await estado(c.id), 'confirmada')
    await falla(llamar('turno_crear', pedir()), 'ocupado')
  })
  test('pago tarde después del aviso: tiene que aceptarlo', async () => {
    for (const camino of ['si', 'no', 'silencio']) {
      const c = await comprar({ p_hora: '08:00' }); await vencer(c); await mp(c, 'failed')
      assert.equal((await llamar('compra_ver', { p_llave_hash: c.h })).estado, 'liberada')
      await mp(c, 'processed'); assert.equal(await estado(c.id), 'por_aceptar')
      if (camino === 'silencio') { await sql(`update club.compras set aceptar_hasta = now() where id = $1`, [c.id]); await llamar('barrido') }
      else await llamar('compra_aceptar', { p_llave_hash: c.h, p_acepta: camino === 'si' })
      assert.equal(await estado(c.id), camino === 'si' ? 'confirmada' : 'liberada'); assert.equal((await devs(c.id)).length, camino === 'si' ? 0 : 1)
      if (camino === 'si') await llamar('compra_cancelar', { p_personal: DUENA, p_compra: c.id, p_quien: 'cliente', p_motivo: 'libera la prueba' })
    }
  })
  test('con el turno ya empezado nunca se confirma solo', async () => {
    const ya = (c: C) => sql(`update club.compras set inicia_at = now() - interval '5 minutes', termina_at = now() + interval '85 minutes' where id = $1`, [c.id])
    const a = await comprar(); await vencer(a); await mp(a, 'processing'); await ya(a); await mp(a, 'processed')
    assert.equal(await estado(a.id), 'a_resolver'); assert.equal((await devs(a.id)).length, 0)
    await llamar('compra_resolver', { p_personal: RECE, p_compra: a.id, p_accion: 'confirmar', p_motivo: 'están jugando' }); assert.equal(await estado(a.id), 'confirmada')
    const z = await comprar({ p_cancha: 'c2' }); await vencer(z); await mp(z, 'failed'); await ya(z); await mp(z, 'processed')
    assert.equal(await estado(z.id), 'liberada'); assert.equal((await devs(z.id)).length, 1)
  })
  test('otra cuenta, otro código, otra moneda u otro importe: no se confirma', async () => {
    const casos = [{ cuenta: '1' }, { referencia: 'OTRO' }, { moneda: 'USD' }, { pagado: '59999.00' }]
    for (const [i, mas] of casos.entries()) {
      const c = await comprar({ p_dia: dia(4 + i) }); await mp(c, 'processed', mas)
      assert.equal(await estado(c.id), 'a_resolver'); assert.equal((await tareas(c.id))[0].tipo, 'pago_a_resolver')
      await falla(llamar('compra_resolver', { p_personal: RECE, p_compra: c.id, p_accion: 'confirmar', p_motivo: 'dale nomás' }), 'sin_permiso')
    }
  })
})

describe('cancelar y devolver', () => {
  test('cancela la persona: no hay devolución y el horario queda libre', async () => {
    const c = await comprar(); await mp(c, 'processed')
    await llamar('compra_cancelar', { p_personal: RECE, p_compra: c.id, p_quien: 'cliente', p_motivo: 'avisó tarde' })
    assert.equal((await devs(c.id)).length, 0); await llamar('turno_crear', pedir())
  })
  test('cancela el club: recepción la pide, la dueña la aprueba, y sale una sola vez', async () => {
    const c = await comprar(); await mp(c, 'processed')
    await llamar('compra_cancelar', { p_personal: RECE, p_compra: c.id, p_quien: 'club', p_motivo: 'se inundó' })
    assert.deepEqual(await llamar('devoluciones_para_enviar'), [])
    const [d] = await devs(c.id); assert.equal(d.estado, 'pedida')
    await falla(llamar('devolucion_decidir', { p_personal: RECE, p_devolucion: d.id, p_aprueba: true }), 'sin_permiso')
    await llamar('devolucion_decidir', { p_personal: DUENA, p_devolucion: d.id, p_aprueba: true })
    await falla(llamar('devolucion_decidir', { p_personal: DUENA, p_devolucion: d.id, p_aprueba: true }), 'ya_se_decidio')
    const [e] = await llamar('devoluciones_para_enviar'); assert.equal(e.clave, d.id + '-1')
    await llamar('devolucion_resultado', { p_id: d.id, p_resultado: 'fallida', p_error: 'sin saldo' })
    const [t] = await tareas(c.id); assert.equal(t.tipo, 'devolucion_fallida'); assert.equal(t.para_rol, 'duena'); assert.equal(t.importe, 60000)
    await llamar('devolucion_decidir', { p_personal: DUENA, p_devolucion: d.id, p_aprueba: true })
    assert.equal((await llamar('devoluciones_para_enviar'))[0].clave, d.id + '-2')
    await llamar('devolucion_resultado', { p_id: d.id, p_resultado: 'hecha' })
    assert.equal((await tareas(c.id)).length, 0); assert.equal((await llamar('compra_ver', { p_llave_hash: c.h })).devolucion, 'hecha')
    await mp(c, 'refunded'); assert.equal((await devs(c.id)).length, 1, 'el aviso de la devolución propia no anota otra')
  })
  test('cambiar de día: suelta el viejo, toma el nuevo y el pago no se toca', async () => {
    const c = await comprar(); await mp(c, 'processed')
    const mover = (mas = {}) => llamar('compra_mover', { p_personal: RECE, p_compra: c.id, p_cancha: 'c2', p_dia: dia(5), p_hora: '18:30', p_motivo: 'lluvia, lo arreglamos por teléfono', ...mas })
    const pagos = () => sql('select id, estado, importe, dia_caja::text from club.pagos where compra_id = $1', [c.id]), antes = await pagos()
    const r = await mover(); assert.deepEqual([r.dia, r.hora, r.hasta, r.cancha_id, r.estado], [dia(5), '18:30', '20:00', 'c2', 'confirmada'])
    assert.deepEqual(await pagos(), antes); assert.equal((await devs(c.id)).length, 0)
    await mover() // repetido: no anota otro cambio
    assert.equal((await sql(`select 1 from club.historial where compra_id = $1 and accion = 'cambiada_de_dia'`, [c.id])).length, 1)
    await llamar('turno_crear', pedir()) // el horario viejo quedó libre
    await falla(llamar('turno_crear', pedir({ p_cancha: 'c2', p_dia: dia(5), p_hora: '18:30' })), 'ocupado')
    assert.equal((await llamar('compra_ver', { p_llave_hash: c.h })).dia, dia(5), 'la persona ve el día nuevo en su link')
  })
  test('cambiar a un horario ocupado: el turno queda donde estaba', async () => {
    const a = await comprar(), z = await comprar({ p_cancha: 'c2' }); await mp(a, 'processed'); await mp(z, 'processed')
    const mover = (mas = {}) => llamar('compra_mover', { p_personal: RECE, p_compra: a.id, p_cancha: 'c2', p_dia: dia(3), p_hora: '20:00', p_motivo: 'lluvia', ...mas })
    await falla(mover(), 'ocupado'); await falla(llamar('turno_crear', pedir()), 'ocupado')
    await falla(mover({ p_dia: dia(40) }), 'fuera_de_fecha'); await falla(mover({ p_dia: dia(4), p_hora: '20:15' }), 'horario_invalido')
    await falla(mover({ p_dia: dia(4), p_motivo: '' }), 'falta_el_motivo'); await falla(mover({ p_dia: dia(4), p_personal: PROFE }), 'sin_permiso')
    const sin = await comprar({ p_cancha: 'c3' }); await falla(mover({ p_compra: sin.id, p_dia: dia(4) }), 'no_se_puede_mover')
    await sql(`update club.compras set inicia_at = now() - interval '1 hour', termina_at = now() + interval '30 minutes' where id = $1`, [a.id])
    await falla(mover({ p_dia: dia(4) }), 'ya_empezo')
  })
  test('pasar a otra cancha en el mismo horario, aunque ya esté jugando; con el pago devuelto no', async () => {
    const c = await comprar(); await mp(c, 'processed')
    const mover = (mas = {}) => llamar('compra_mover', { p_personal: RECE, p_compra: c.id, p_cancha: 'c2', p_dia: dia(3), p_hora: '20:00', p_motivo: 'se cortó la luz', ...mas })
    const r = await mover(); assert.deepEqual([r.cancha_id, r.dia, r.hora], ['c2', dia(3), '20:00'])
    assert.equal((await sql(`select accion from club.historial where compra_id = $1 order by id desc limit 1`, [c.id]))[0].accion, 'cambiada_de_cancha')
    await llamar('turno_crear', pedir()) // la cancha anterior quedó libre
    // En juego: se corre el turno a un horario de hoy que empezó recién, dejando ese horario en la lista del club
    const { h, d } = (await sql(`select to_char(x, 'HH24:MI') h, x::date::text d from (select date_trunc('minute', now() at time zone 'America/Argentina/Buenos_Aires') - interval '5 minutes' x) y`))[0]
    await sql('update club.ajustes set horarios = horarios || $1::time', [h])
    try {
      await sql(`update club.compras set inicia_at = club.momento($2, $3::time), termina_at = club.momento($2, $3::time) + interval '90 minutes' where id = $1`, [c.id, d, h])
      assert.equal((await mover({ p_dia: d, p_hora: h, p_cancha: 'c3' })).cancha_id, 'c3')
      await falla(mover({ p_dia: dia(4) }), 'ya_empezo')
      await sql(`update club.compras set termina_at = now() - interval '1 second' where id = $1`, [c.id]); await falla(mover({ p_dia: d, p_hora: h }), 'ya_empezo')
    } finally { await sql('update club.ajustes set horarios = array_remove(horarios, $1::time)', [h]) }
    const z = await comprar({ p_dia: dia(6) }); await mp(z, 'processed'); await mp(z, 'refunded')
    await falla(mover({ p_compra: z.id, p_dia: dia(6) }), 'no_se_puede_mover')
  })
  test('cerrar una cancha: no se vende, respeta los turnos que ya tiene y se puede volver a abrir', async () => {
    const c = await comprar({ p_hora: '21:30' }); await mp(c, 'processed')
    const cerrar = (mas = {}) => llamar('cancha_cerrar', { p_personal: RECE, p_cancha: 'c1', p_dia: dia(3), p_hora: '18:30', p_resto: true, p_motivo: 'se cortó la luz', ...mas })
    assert.deepEqual(await cerrar(), { cerrados: ['18:30', '20:00'], con_turno: ['21:30'] })
    assert.deepEqual(await cerrar(), { cerrados: [], con_turno: ['21:30'] }, 'repetido no duplica')
    await falla(llamar('turno_crear', pedir()), 'ocupado'); await llamar('turno_crear', pedir({ p_hora: '17:00' })); await llamar('turno_crear', pedir({ p_cancha: 'c2' }))
    const libres = async (h: string) => (await llamar('turno_disponibles', { p_dia: dia(3) })).horarios.find((x: { hora: string }) => x.hora === h).libres
    assert.deepEqual(await libres('18:30'), ['c2', 'c3']); assert.equal(await estado(c.id), 'confirmada')
    const o = (await llamar('agenda', { p_personal: RECE, p_dia: dia(3) })).ocupado.find((x: { tipo: string }) => x.tipo === 'cierre'); assert.deepEqual([o.hora, o.motivo], ['18:30', 'se cortó la luz'])
    const abrir = (mas = {}) => llamar('cancha_abrir', { p_personal: RECE, p_cancha: 'c1', p_dia: dia(3), p_hora: '18:30', p_resto: false, ...mas })
    await abrir(); assert.deepEqual(await libres('18:30'), ['c1', 'c2', 'c3']); assert.deepEqual(await libres('20:00'), ['c3']); await falla(abrir(), 'no_corresponde')
    await abrir({ p_hora: '20:00' }); await falla(abrir({ p_hora: '21:30' }), 'no_corresponde') // un turno no se suelta por acá
    await falla(cerrar({ p_motivo: '' }), 'falta_el_motivo'); await falla(cerrar({ p_personal: PROFE }), 'sin_permiso'); await falla(cerrar({ p_dia: dia(-1) }), 'fuera_de_fecha')
  })
  test('cerrar la cancha mientras alguien la reserva: gana uno solo', async () => {
    const [v, c] = await Promise.allSettled([llamar('turno_crear', pedir()), llamar('cancha_cerrar', { p_personal: RECE, p_cancha: 'c1', p_dia: dia(3), p_hora: '20:00', p_resto: false, p_motivo: 'lluvia' })])
    assert.equal(c.status, 'fulfilled'); const r = (c as PromiseFulfilledResult<{ cerrados: string[]; con_turno: string[] }>).value
    assert.equal(r.cerrados.length, v.status === 'fulfilled' ? 0 : 1); assert.equal((await sql('select 1 from club.ocupaciones where soltada_at is null')).length, 1)
  })
  test('dos turnos pasan a la vez al mismo horario: entra uno solo', async () => {
    const cs = [await comprar(), await comprar({ p_cancha: 'c2' })]; for (const c of cs) await mp(c, 'processed')
    const r = await Promise.allSettled(cs.map((c) => llamar('compra_mover', { p_personal: RECE, p_compra: c.id, p_cancha: 'c3', p_dia: dia(6), p_hora: '20:00', p_motivo: 'lluvia' })))
    assert.equal(r.filter((x) => x.status === 'fulfilled').length, 1)
    assert.equal((await sql('select 1 from club.ocupaciones where soltada_at is null')).length, 2, 'ninguno se quedó sin horario')
  })
  test('recepción con permiso y tope devuelve sola hasta ese monto', async () => {
    const u = randomUUID(); await sql('insert into auth.users values ($1)', [u])
    await llamar('personal_guardar', { p_personal: DUENA, p_usuario: u, p_nombre: 'Encargado', p_rol: 'recepcion', p_activo: true, p_puede_devolver: true, p_tope: 60000 })
    const c = await comprar(); await mp(c, 'processed'); await llamar('compra_cancelar', { p_personal: u, p_compra: c.id, p_quien: 'club', p_motivo: 'arreglo' })
    assert.equal((await devs(c.id))[0].estado, 'aprobada')
    await llamar('personal_guardar', { p_personal: DUENA, p_usuario: u, p_nombre: 'Encargado', p_rol: 'recepcion', p_activo: false })
    await falla(llamar('agenda', { p_personal: u, p_dia: dia(3) }), 'sin_acceso')
    await falla(llamar('personal_guardar', { p_personal: DUENA, p_usuario: DUENA, p_nombre: 'Vivi', p_rol: 'duena', p_activo: false }), 'no_te_podes_sacar')
  })
  test('la de posnet se hace en la terminal y se anota el comprobante', async () => {
    const x = await llamar('turno_crear', pedir({ p_personal: RECE }))
    await llamar('posnet_cobrar', { p_personal: RECE, p_compra: x.id, p_terminal: '1', p_lote: '1', p_cupon: '1', p_fecha: dia(0), p_importe: 60000 })
    await llamar('compra_cancelar', { p_personal: DUENA, p_compra: x.id, p_quien: 'club', p_motivo: 'feriado' })
    assert.deepEqual(await llamar('devoluciones_para_enviar'), [])
    const [t] = await tareas(x.id); assert.equal(t.tipo, 'devolver_en_terminal')
    await llamar('devolucion_a_mano', { p_personal: RECE, p_devolucion: t.devolucion_id, p_comprobante: 'cupón 9' })
    assert.equal((await tareas(x.id)).length, 0); assert.equal((await llamar('cierre_ver', { p_personal: RECE, p_dia: dia(0) })).medios[1].esperado, 0)
  })
  test('devuelto desde la cuenta de Mercado Pago: se anota y avisa', async () => {
    const c = await comprar(); await mp(c, 'processed'); await mp(c, 'refunded'); await mp(c, 'refunded')
    assert.equal((await devs(c.id))[0].estado, 'hecha'); assert.equal((await tareas(c.id))[0].tipo, 'devuelto_afuera')
  })
})

describe('pago que Mercado Pago deja en proceso', () => {
  const ver = async (c: C) => { const v = await llamar('compra_ver', { p_llave_hash: c.h }); return [v.estado, v.procesando] }
  test('desde el primer momento se sabe que hay un pago en camino, y no se libera al vencer', async () => {
    const c = await comprar(); assert.deepEqual(await ver(c), ['pagando', false])
    await mp(c, 'action_required', { detalle: 'waiting_payment' }); assert.deepEqual(await ver(c), ['pagando', false])
    await mp(c, 'processing', { detalle: 'in_process' }); assert.deepEqual(await ver(c), ['pagando', true])
    await vencer(c); await mp(c, 'processing', { detalle: 'in_process' }); assert.deepEqual(await ver(c), ['verificando', true])
    await falla(llamar('turno_crear', pedir()), 'ocupado')
    await mp(c, 'processed'); assert.deepEqual(await ver(c), ['confirmada', false]); assert.equal((await tareas(c.id)).length, 0)
  })
  test('guarda qué dijo Mercado Pago de cada intento, y no lo pierde si una respuesta viene sin eso', async () => {
    const c = await comprar(), intentos = [{ id: 'PAY1', estado: 'failed', detalle: 'insufficient_amount' }]
    await mp(c, 'processing', { detalle: 'in_process', intentos }); await mp(c, 'processing', { detalle: 'in_process', intentos: null }); await mp(c, 'processing')
    assert.deepEqual((await sql('select intentos from club.cobros_mp where id = $1', [c.cobro]))[0].intentos, intentos)
  })
  test('si al final lo rechaza: a tiempo puede reintentar, tarde se libera sin cobrar', async () => {
    const a = await comprar(); await mp(a, 'processing', { detalle: 'in_process' }); await mp(a, 'failed'); assert.deepEqual(await ver(a), ['pagando', false])
    const b2 = await comprar({ p_hora: '08:00' }); await mp(b2, 'processing', { detalle: 'in_process' }); await vencer(b2); await mp(b2, 'processing', { detalle: 'in_process' }); await mp(b2, 'failed')
    assert.deepEqual(await ver(b2), ['liberada', false]); assert.equal((await tareas(b2.id)).length, 0); assert.equal((await devs(b2.id)).length, 0)
  })
})

describe('control de los pagos ya confirmados', () => {
  const toca = (c: C, edad = '2 days') => sql(`update club.cobros_mp set control_at = now(), creado_at = now() - $2::interval where id = $1`, [c.cobro, edad])
  const revisar = (n = 6) => llamar('cobros_para_revisar', { p_limite: n })
  const proximo = async (c: C) => (await sql(`select round(extract(epoch from control_at - now()) / 3600)::int h from club.cobros_mp where id = $1`, [c.cobro]))[0].h

  test('todos los días el primer mes, cada semana hasta los 180 y después nunca más', async () => {
    const c = await comprar(); await mp(c, 'processed'); assert.deepEqual(await revisar(), [], 'recién confirmado no toca')
    for (const [edad, horas] of [['2 days', 24], ['31 days', 168], ['179 days', 168]] as const) {
      await toca(c, edad); assert.deepEqual(await revisar(), [c.cobro]); assert.deepEqual(await revisar(), [], 'dos revisiones no toman el mismo')
      assert.equal(await proximo(c), 1, 'si no responde, en una hora'); await mp(c, 'processed'); assert.equal(await proximo(c), horas)
    }
    await toca(c, '181 days'); assert.deepEqual(await revisar(), []); assert.equal(await proximo(c), null)
    assert.equal((await tareas()).length, 0); assert.equal(await estado(c.id), 'confirmada')
  })
  test('encuentra la devolución hecha por fuera y deja de controlar', async () => {
    const c = await comprar(); await mp(c, 'processed'); await toca(c); assert.deepEqual(await revisar(), [c.cobro]); await mp(c, 'refunded')
    assert.equal((await tareas(c.id))[0].tipo, 'devuelto_afuera'); await toca(c); assert.deepEqual(await revisar(), []); assert.equal(await proximo(c), null)
  })
  test('el contracargo avisa una vez por novedad, aunque ya esté explicado', async () => {
    const c = await comprar(); await mp(c, 'processed'); await mp(c, 'charged_back', { detalle: 'in_process' }); await mp(c, 'charged_back', { detalle: 'in_process' })
    const [t, ...mas] = await tareas(c.id); assert.equal(t.tipo, 'contracargo'); assert.equal(mas.length, 0)
    await llamar('pendiente_explicar', { p_personal: DUENA, p_id: t.id, p_texto: 'mandé el comprobante' })
    await toca(c); assert.deepEqual(await revisar(), [c.cobro], 'se sigue mirando hasta que se resuelva')
    await mp(c, 'charged_back', { detalle: 'in_process' }); assert.equal((await tareas(c.id)).length, 0)
    await mp(c, 'charged_back', { detalle: 'settled' }); assert.equal((await tareas(c.id)).length, 1)
  })
  test('una devolución parcial avisa una vez y no toca el turno ni la caja', async () => {
    const c = await comprar(); await mp(c, 'processed'); for (let i = 0; i < 2; i++) await mp(c, 'processed', { detalle: 'partially_refunded' })
    const t = await tareas(c.id); assert.equal(t.length, 1); assert.equal(t[0].tipo, 'devuelto_afuera'); assert.equal(await estado(c.id), 'confirmada')
    assert.equal((await llamar('cierre_ver', { p_personal: DUENA, p_dia: dia(0) })).medios[0].esperado, 60000)
  })
  test('lo urgente va primero y el control usa como mucho 3 lugares', async () => {
    const horas = ['08:00', '09:30', '11:00', '12:30'], pagos = []
    for (const p_hora of horas) { const c = await comprar({ p_hora }); await mp(c, 'processed'); await toca(c); pagos.push(c.cobro) }
    const u = await comprar(); await sql('update club.cobros_mp set proxima_consulta_at = now() where id = $1', [u.cobro])
    assert.deepEqual(await revisar(1), [u.cobro]); assert.equal((await revisar()).length, 3); assert.equal((await revisar()).length, 1)
  })
  test('un cobro cancelado sin pago no se controla', async () => {
    const c = await comprar(); await vencer(c); await mp(c, 'canceled'); await toca(c); assert.deepEqual(await revisar(), []); assert.equal(await proximo(c), null)
  })
})

describe('caja y permisos', () => {
  test('lo que entra con la caja de hoy cerrada va a la siguiente', async () => {
    await llamar('cierre_hacer', { p_personal: DUENA, p_dia: dia(0), p_mercadopago: 0, p_posnet: 0 })
    const c = await comprar(); await mp(c, 'processed')
    assert.equal((await sql('select dia_caja from club.pagos'))[0].dia_caja, dia(1))
    assert.equal((await tareas()).length, 0, 'sin diferencia no hay pendiente')
  })
  test('cerrar mientras entra un pago: cuadra igual', async () => {
    const cs = [await comprar(), await comprar({ p_cancha: 'c2' }), await comprar({ p_cancha: 'c3' })]
    await Promise.all([mp(cs[0], 'processed'), mp(cs[1], 'processed'), llamar('cierre_hacer', { p_personal: DUENA, p_dia: dia(0), p_mercadopago: 0, p_posnet: 0 }), mp(cs[2], 'processed')])
    const hoy = await llamar('cierre_ver', { p_personal: DUENA, p_dia: dia(0) })
    assert.equal(hoy.cierre.renglones[0].esperado, hoy.medios[0].esperado, 'nada se sumó después de cerrar')
    assert.equal(hoy.medios[0].esperado + (await llamar('cierre_ver', { p_personal: DUENA, p_dia: dia(1) })).medios[0].esperado, 180000)
  })
  test('ni la web ni una cuenta cualquiera llegan a la base; el servidor no puede borrar', async () => {
    const como = async (rol: string, q: string) => { const k = await b.dueño.connect(); try { await k.query(`set role ${rol}`); return await k.query(q) } finally { await k.query('reset role'); k.release() } }
    const { rows } = await b.dueño.query(`select p.oid::regprocedure::text f from pg_proc p where pronamespace in ('public'::regnamespace, 'club'::regnamespace)
      and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))`)
    assert.deepEqual(rows, [])
    for (const rol of ['anon', 'authenticated']) await assert.rejects(como(rol, 'select * from club.compras'), /permission denied/)
    await assert.rejects(como('service_role', 'delete from club.compras'), /permission denied/)
    await assert.rejects(como('service_role', `update club.pagos set importe = 1`), /permission denied/)
    await assert.rejects(sql('delete from club.pagos'), /no se modifica ni se borra/)
    assert.deepEqual((await sql(`select relname from pg_class where relnamespace = 'club'::regnamespace and relkind = 'r' and not relrowsecurity`)), [])
  })
  test('quién hizo cada cosa queda en el historial', async () => {
    const c = await comprar(); await mp(c, 'processed'); await llamar('compra_cancelar', { p_personal: RECE, p_compra: c.id, p_quien: 'club', p_motivo: 'lluvia' })
    const h = await sql('select accion, actor from club.historial where compra_id = $1 order by id', [c.id])
    assert.deepEqual(h.map((x) => x.accion), ['reservada', 'cobro_abierto', 'pago_confirmada', 'cancelada', 'devolucion_pedida'])
    assert.equal(h[3].actor, RECE)
  })
})
