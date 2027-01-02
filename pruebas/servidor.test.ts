import { after, before, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import servidor from '../servidor/index.ts'
import { telefono } from '../servidor/telefono.ts'
import { dia, huella, levantar, llave, type Base } from './base.ts'
import { CODIGO, SECRETO_AVISOS, simular } from './simulados.ts'

let b: Base, s: Awaited<ReturnType<typeof simular>>
const SITIO = 'https://nexo.test'
const sql = async (q: string, v?: unknown[]) => (await b.dueño.query(q, v)).rows

/** Un celular o una compu: guarda sus cookies como el navegador. */
function aparato() {
  const frasco = new Map<string, string>()
  const pedir = async (metodo: string, ruta: string, cuerpo?: unknown, mas: Record<string, string> = {}) => {
    const espera: Promise<unknown>[] = []
    const r = await servidor.fetch(new Request(SITIO + ruta, { method: metodo, body: cuerpo ? JSON.stringify(cuerpo) : undefined,
      headers: { ...(cuerpo ? { 'content-type': 'application/json', origin: SITIO } : {}), cookie: [...frasco].map(([k, v]) => `${k}=${v}`).join('; '), ...mas } }), s.env, { waitUntil: (p) => espera.push(p) })
    await Promise.all(espera)
    for (const c of r.headers.getSetCookie()) {
      assert.match(c, /^__Host-.*; Path=\/; HttpOnly; Secure; SameSite=Strict/)
      const [k, v] = c.split(';')[0].split('='); if (v) frasco.set(k, v); else frasco.delete(k)
    }
    return { estado: r.status, j: await r.json() as any }
  }
  return { get: (r: string) => pedir('GET', r), post: (r: string, c: unknown = {}, mas?: Record<string, string>) => pedir('POST', r, c, mas), frasco }
}
let tel = 1160000000
const pedido = (mas = {}) => ({ cancha: 'c1', dia: dia(2), hora: '20:00', titular: 'Ana', telefono: String(tel++), importe: 60000, llave: llave(), ...mas })
const web = aparato()
async function comprar(mas = {}) {
  const p = pedido(mas), r = await web.post('/api/turnos', p)
  assert.equal(r.estado, 200, JSON.stringify(r.j))
  return { ...p, id: r.j.compra.id as string, orden: (r.j.url as string).split('/').pop()! }
}
const ver = async (llave: string, consultar = false) => (await web.post('/api/compra/ver', { llave, consultar })).j
const vencer = (id: string) => sql(`update club.compras set vence_at = now() - interval '1 second' where id = $1`, [id])
const minuto = async () => { await sql('update club.cobros_mp set proxima_consulta_at = now() where cerrado_at is null'); await sql('update club.devoluciones set proximo_intento_at = now()'); await servidor.scheduled(null, s.env) }
async function panel(email: string, clave: string) { const a = aparato(); await a.post('/api/personal/entrar', { email, clave }); return a }

before(async () => { b = await levantar(); s = await simular(b); await s.cuenta('vivi@club.test', 'clave-larga-1', 'duena', 'Vivi'); await s.cuenta('rece@club.test', 'clave-larga-2', 'recepcion', 'Sofi'); await s.cuenta('nadie@club.test', 'clave-larga-3') })
after(async () => { await s?.bajar(); await b?.bajar() })

describe('comprar un turno', () => {
  test('reserva, paga, llega el aviso y queda confirmado', async () => {
    const c = await comprar({ hora: '08:00' })
    assert.equal((await ver(c.llave)).estado, 'pagando')
    await s.pagar(c.orden, false); const ts = '1', rid = 'r1'
    const firmar = (id: string) => ({ 'x-request-id': rid, 'x-signature': `ts=${ts},v1=${createHmac('sha256', SECRETO_AVISOS).update(`id:${id.toLowerCase()};request-id:${rid};ts:${ts};`).digest('hex')}` })
    assert.equal((await web.post(`/api/mp/aviso?data.id=${c.orden}&type=order`, {}, firmar('otra'))).estado, 401)
    assert.equal((await web.post(`/api/mp/aviso?data.id=${c.orden}&type=order`, {})).estado, 401)
    assert.equal((await ver(c.llave)).estado, 'pagando', 'un aviso sin firma no cambia nada')
    for (let i = 0; i < 2; i++) assert.equal((await web.post(`/api/mp/aviso?data.id=${c.orden}&type=order`, {}, firmar(c.orden))).estado, 200)
    const v = await ver(c.llave); assert.equal(v.estado, 'confirmada'); assert.equal(v.hora, '08:00'); assert.equal(v.cobro, undefined); assert.equal(v.telefono, undefined)
    assert.equal((await web.post(`/api/mp/aviso?data.id=ORDAJENA&type=order`, {}, firmar('ORDAJENA'))).estado, 200)
  })
  test('un aviso firmado pero falso no confirma: manda lo que dice la orden', async () => {
    const c = await comprar({ hora: '09:30' }); const v1 = createHmac('sha256', SECRETO_AVISOS).update(`id:${c.orden.toLowerCase()};ts:1;`).digest('hex')
    await web.post(`/api/mp/aviso?data.id=${c.orden}&type=order`, { data: { status: 'processed' } }, { 'x-signature': `ts=1,v1=${v1}` })
    assert.equal((await ver(c.llave)).estado, 'pagando')
  })
  test('no llega ningún aviso: lo confirma la revisión de cada minuto', async () => {
    const c = await comprar({ hora: '11:00' }); await s.pagar(c.orden); await vencer(c.id); await minuto(); assert.equal((await ver(c.llave)).estado, 'confirmada')
  })
  test('vence sin pagar: se cancela la orden y recién ahí se suelta', async () => {
    const c = await comprar({ hora: '12:30' }); await vencer(c.id); await minuto()
    assert.equal(s.ordenes.get(c.orden)!.status, 'canceled'); assert.equal((await ver(c.llave)).estado, 'liberada')
  })
  test('el que llega después de un vencimiento no espera al minuto: se consulta en el acto', async () => {
    const a = await comprar({ hora: '14:00' }); await vencer(a.id); await comprar({ hora: '14:00' })
    const x = await comprar({ hora: '15:30' }); await vencer(x.id); await s.pagar(x.orden)
    assert.equal((await web.post('/api/turnos', pedido({ hora: '15:30' }))).j.error, 'ocupado'); assert.equal((await ver(x.llave)).estado, 'confirmada')
  })
  test('Mercado Pago caído: el horario queda guardado, se reintenta, y al vencer no se vende', async () => {
    s.mp.caido = true; const p = pedido({ hora: '17:00' }), r = await web.post('/api/turnos', p); assert.equal(r.j.url, null); assert.equal(r.j.compra.estado, 'pagando')
    s.mp.caido = false; const u = (await web.post('/api/compra/pagar', p)).j.url; assert.ok(u); assert.equal((await web.post('/api/compra/pagar', p)).j.url, u)
    s.mp.caido = true; await vencer(r.j.compra.id); await minuto(); assert.equal((await ver(p.llave)).estado, 'verificando')
    assert.equal((await web.post('/api/turnos', pedido({ hora: '17:00' }))).j.error, 'ocupado')
    s.mp.caido = false; await s.pagar(u.split('/').pop()); await minuto(); assert.equal((await ver(p.llave)).estado, 'confirmada')
  })
  test('elegir otro horario suelta el anterior; si justo pagó, lo conserva', async () => {
    const a = await comprar({ hora: '18:30' }); assert.equal((await web.post('/api/compra/soltar', a)).j.estado, 'liberada')
    const z = await comprar({ hora: '18:30' }); await s.pagar(z.orden); assert.equal((await web.post('/api/compra/soltar', z)).j.estado, 'confirmada')
  })
  test('pago tarde con el turno vendido: se devuelve una sola vez', async () => {
    const a = await comprar(); await s.rechazar(a.orden); await vencer(a.id); await minuto()
    const z = await comprar(); await s.pagar(z.orden); await ver(z.llave, true)
    await s.pagar(a.orden); await minuto(); await minuto()
    assert.deepEqual(s.mp.devueltas, [a.orden]); assert.equal((await ver(a.llave)).devolucion, 'hecha'); assert.equal((await ver(z.llave)).estado, 'confirmada')
  })
  test('devuelven un turno ya confirmado desde Mercado Pago y el aviso se pierde: lo encuentra el control', async () => {
    const c = await comprar({ dia: dia(4) }); await s.pagar(c.orden, false); assert.equal((await ver(c.llave, true)).estado, 'confirmada')
    s.ordenes.get(c.orden)!.status = 'refunded'; await minuto()
    const tareas = () => sql(`select tipo from club.pendientes where compra_id = $1 and cerrado_at is null`, [c.id])
    assert.equal((await tareas()).length, 0, 'todavía no toca')
    const toca = () => sql(`update club.cobros_mp set control_at = now() where orden_mp = $1`, [c.orden])
    await toca(); s.mp.caido = true; await minuto(); s.mp.caido = false
    assert.equal((await tareas()).length, 0); assert.equal((await ver(c.llave)).estado, 'confirmada', 'sin respuesta no cambia nada')
    await toca(); await minuto(); assert.deepEqual(await tareas(), [{ tipo: 'devuelto_afuera' }])
    await sql(`update club.pendientes set cerrado_at = now() where compra_id = $1`, [c.id]) // las pruebas del Panel arrancan sin tareas
  })
  test('otro sitio, otra llave o datos raros no pasan', async () => {
    assert.equal((await web.post('/api/turnos', pedido(), { origin: 'https://otro.test' })).estado, 403)
    assert.equal((await web.post('/api/turnos', pedido({ telefono: '123' }))).j.error, 'telefono_invalido')
    assert.equal((await web.post('/api/compra/ver', { llave: llave() })).estado, 404); assert.equal((await web.post('/api/compra/ver', { llave: 'x' })).estado, 404)
    assert.equal((await web.get('/api/turnos?dia=2026-99-99')).estado, 400); assert.equal((await web.get('/api/nada')).estado, 404)
    const r = await web.get(`/api/turnos?dia=${dia(2)}`); assert.equal(r.j.prueba, true); assert.ok(!JSON.stringify(r.j).includes('Ana'))
  })
  test('sin configurar, la web publicada responde claro y la revisión no rompe', async () => {
    const r = await servidor.fetch(new Request(`${SITIO}/api/turnos?dia=${dia(1)}`), {}, { waitUntil() {} }); assert.equal(r.status, 503); assert.deepEqual(await r.json(), { error: 'sin_configurar' })
    await servidor.scheduled(null, {})
  })
  test('teléfonos', () => { for (const [x, y] of [['011 15 5555-0101', '1155550101'], ['+54 9 2966 41-2345', '2966412345'], ['5555', null], ['+598 99 123 456', '+59899123456']]) assert.equal(telefono(x!), y) })
})

describe('Panel', () => {
  test('entrar: la dueña necesita el segundo control, y un acceso se quita en el momento', async () => {
    const v = aparato(); assert.equal((await v.get('/api/personal/yo')).j.estado, 'fuera')
    assert.equal((await v.post('/api/personal/entrar', { email: 'vivi@club.test', clave: 'mal' })).j.error, 'no_coincide')
    assert.equal((await v.post('/api/personal/entrar', { email: 'nadie@club.test', clave: 'clave-larga-3' })).j.error, 'sin_acceso')
    assert.equal((await v.post('/api/personal/entrar', { email: 'vivi@club.test', clave: 'clave-larga-1' })).j.estado, 'alta')
    assert.equal((await v.post('/api/personal/agenda', { dia: dia(2) })).estado, 401, 'sin el segundo control no ve nada')
    assert.ok((await v.post('/api/personal/alta')).j.uri); assert.equal((await v.post('/api/personal/codigo', { codigo: '000000' })).j.error, 'codigo_malo')
    await v.post('/api/personal/codigo', { codigo: CODIGO }); assert.equal((await v.get('/api/personal/yo')).j.estado, 'dentro')
    assert.equal((await v.post('/api/personal/agenda', { dia: dia(2) })).estado, 200)
    const otra = await panel('vivi@club.test', 'clave-larga-1'); assert.equal((await otra.get('/api/personal/yo')).j.estado, 'codigo'); assert.equal((await otra.post('/api/personal/alta')).j.error, 'no_corresponde')

    await v.post('/api/personal/equipo_guardar', { email: 'tarde@club.test', clave: 'clave-larga-4', nombre: 'Turno tarde', rol: 'recepcion', activo: true })
    const t = await panel('tarde@club.test', 'clave-larga-4'); assert.equal((await t.post('/api/personal/pendientes')).estado, 200)
    assert.equal((await t.post('/api/personal/equipo')).j.error, 'sin_permiso'); assert.equal((await t.post('/api/personal/equipo_guardar', { email: 'a@b.co', clave: 'xxxxxxxxxx', nombre: 'Yo', rol: 'duena', activo: true })).j.error, 'sin_permiso')
    const u = (await v.post('/api/personal/equipo')).j.find((x: { nombre: string }) => x.nombre === 'Turno tarde')
    await v.post('/api/personal/equipo_guardar', { usuario: u.usuario, nombre: u.nombre, rol: 'recepcion', activo: false })
    assert.equal((await t.post('/api/personal/pendientes')).estado, 401)
  })
  test('la sesión vencida se renueva sola; salir la borra', async () => {
    const r = await panel('rece@club.test', 'clave-larga-2'); r.frasco.delete('__Host-nx_a'); assert.equal((await r.post('/api/personal/pendientes')).estado, 200); assert.ok(r.frasco.has('__Host-nx_a'))
    await r.post('/api/personal/salir'); assert.equal(r.frasco.size, 0); assert.equal((await r.post('/api/personal/pendientes')).estado, 401)
  })
  test('cancela el club, la dueña aprueba, sin saldo queda pendiente y al reintentar sale', async () => {
    const r = await panel('rece@club.test', 'clave-larga-2'), v = await panel('vivi@club.test', 'clave-larga-1'); await v.post('/api/personal/codigo', { codigo: CODIGO })
    const c = await comprar({ dia: dia(5) }); await s.pagar(c.orden); await ver(c.llave, true); const antes = s.mp.devueltas.length
    await r.post('/api/personal/cancelar', { compra: c.id, quien: 'club', motivo: 'se rompió la red' }); assert.equal((await ver(c.llave)).devolucion, 'pedida')
    const mia = async () => (await v.post('/api/personal/pendientes')).j.find((t: any) => t.compra?.id === c.id)
    s.mp.sinSaldo = true; await v.post('/api/personal/devolucion', { devolucion: (await mia()).devolucion_id, aprueba: true })
    const t = await mia(); assert.equal(t.tipo, 'devolucion_fallida'); assert.equal(t.error, 'insufficient_balance')
    s.mp.sinSaldo = false; await v.post('/api/personal/devolucion', { devolucion: t.devolucion_id, aprueba: true }); await minuto()
    assert.equal(await mia(), undefined); assert.equal((await ver(c.llave)).devolucion, 'hecha'); assert.equal(s.mp.devueltas.length, antes + 1)
  })
  test('venta en recepción con posnet y cierre del día con diferencia', async () => {
    const r = await panel('rece@club.test', 'clave-larga-2'), x = (await r.post('/api/personal/reservar', pedido({ dia: dia(6) }))).j
    assert.equal((await web.post('/api/compra/pagar', { llave: llave() })).estado, 404)
    const cupon = { compra: x.id, terminal: 'A1', lote: '3', cupon: '55', fecha: dia(0), importe: 60000 }
    assert.equal((await r.post('/api/personal/posnet', cupon)).j.estado, 'confirmada')
    const k = (await r.post('/api/personal/caja', { dia: dia(0) })).j, de = (m: string) => k.medios.find((y: { medio: string }) => y.medio === m).esperado
    assert.equal(de('posnet'), 60000)
    const f = (await r.post('/api/personal/cerrar_caja', { dia: dia(0), mercadopago: de('mercadopago'), posnet: 0 })).j
    assert.equal(f.cierre.renglones.find((y: { medio: string }) => y.medio === 'posnet').diferencia, -60000)
    const [t] = (await r.post('/api/personal/pendientes')).j.filter((y: { tipo: string }) => y.tipo === 'diferencia_caja'); assert.equal(t.importe, -60000)
    await r.post('/api/personal/explicar', { id: t.id, texto: 'El lote cerró al otro día' }); assert.equal((await r.post('/api/personal/pendientes')).j.length, 0)
  })
})

describe('turno fijo', () => {
  const W = new Date(dia(1) + 'T12:00Z').getUTCDay()
  const fijo = (mas = {}) => ({ dias: [{ dia: W, hora: '09:30' }], fechas: [1, 8, 15, 22].map((n) => dia(n)), titular: 'Caro', telefono: String(tel++), importe: 60000, llave: llave(), ...mas })
  test('reserva, paga la primera, arranca, y paga otra fecha con la misma llave', async () => {
    const g = (await web.get('/api/fijos')).j; assert.equal(g.prueba, true); assert.equal(g.dias[W].horas.find((h: any) => h.hora === '09:30').fechas[0].dia, dia(1))
    const p = fijo(), r = await web.post('/api/fijos', p); assert.equal(r.estado, 200, JSON.stringify(r.j)); const f = r.j.fijo, orden = r.j.url.split('/').pop()
    assert.equal(s.ordenes.get(orden)!.volver, `${SITIO}/turno/?f=${p.llave}&d=${f.primera}`)
    await s.pagar(orden); const v = (await web.post('/api/compra/ver', { llave: p.llave, fecha: f.primera, consultar: true })).j; assert.equal(v.estado, 'confirmada'); assert.equal(v.cobro, undefined)
    const x = (await web.post('/api/fijo/ver', p)).j; assert.equal(x.estado, 'activo'); assert.ok(!JSON.stringify(x).includes(p.telefono) && !JSON.stringify(x).includes('hash'))
    const sig = x.fechas[1].id, u = (await web.post('/api/compra/pagar', { llave: p.llave, fecha: sig })).j.url; await s.pagar(u.split('/').pop())
    await vencer(sig); await minuto(); assert.equal((await web.post('/api/compra/ver', { llave: p.llave, fecha: sig })).j.estado, 'confirmada', 'sin aviso, lo encuentra la revisión')
    assert.equal((await web.post('/api/compra/ver', { llave: llave(), fecha: sig })).estado, 404); assert.equal((await web.post('/api/compra/pagar', { llave: p.llave, fecha: 'x' })).estado, 400)
    const otra = llave(); assert.equal((await web.post('/api/fijo/entrar', { codigo: f.codigo, telefono: '1100000000', llave: otra })).estado, 404)
    assert.equal((await web.post('/api/fijo/entrar', { codigo: f.codigo, telefono: p.telefono, llave: otra })).j.id, f.id)
    const c = await web.post('/api/fijo/cambiar', { llave: otra, fecha: sig, dia: dia(9), hora: '12:30' }); assert.equal(c.j.dia, dia(9)); assert.equal((await web.post('/api/fijo/dejar', { llave: otra })).j.estado, 'baja')
  })
  test('deja el pago sin terminar: se cancela la orden y se sueltan todas las fechas', async () => {
    const p = fijo({ dias: [{ dia: W, hora: '14:00' }] }), r = (await web.post('/api/fijos', p)).j, c = await web.post('/api/compra/soltar', { llave: p.llave, fecha: r.fijo.primera })
    assert.equal(c.j.estado, 'liberada'); assert.equal(s.ordenes.get(r.url.split('/').pop())!.status, 'canceled'); assert.equal((await web.post('/api/fijo/ver', p)).j.estado, 'liberado')
  })
  test('recepción lo anota, lo cobra con posnet y lo da de baja', async () => {
    const r = await panel('rece@club.test', 'clave-larga-2'), f = (await r.post('/api/personal/reservar_fijo', fijo({ dias: [{ dia: W, hora: '15:30' }] }))).j
    assert.equal(f.estado, 'pagando', JSON.stringify(f)); const cobrar = (compra: string, cupon: string) => r.post('/api/personal/posnet', { compra, terminal: 'F1', lote: '1', cupon, fecha: dia(0), importe: 60000 })
    await cobrar(f.primera, '1'); await r.post('/api/personal/fijo_cobrar', { compra: f.fechas[1].id }); assert.equal((await cobrar(f.fechas[1].id, '2')).j.estado, 'confirmada')
    assert.equal((await r.post('/api/personal/fijos')).j.find((x: any) => x.id === f.id).estado, 'activo'); await r.post('/api/personal/fijo_baja', { fijo: f.id, motivo: 'se mudó' })
    assert.equal((await r.post('/api/personal/fijos')).j.find((x: any) => x.id === f.id).estado, 'baja')
  })
})
