import type { Compra, Fijo, PedidoTurno } from './acuerdo.ts'
import { alta, borrar, codigo, crearCuenta, entrar, exigir, quien, salir } from './acceso.ts'
import { rpc } from './base.ts'
import { abrirPago, enviarDevoluciones, revisarCobro, revisarTodo } from './cobros.ts'
import { Falla, frenar, huella, type Ctx, type Env } from './entorno.ts'
import { firmaValida } from './mercadopago.ts'
import { telefono } from './telefono.ts'

type Datos = Record<string, unknown>
const json = (cuerpo: unknown, estado = 200, cookies: string[] = []) => {
  const h = new Headers({ 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' })
  for (const c of cookies) h.append('set-cookie', c)
  return new Response(JSON.stringify(cuerpo ?? { ok: true }), { status: estado, headers: h })
}
const texto = (v: unknown, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const llaveHash = async (v: unknown) => {
  if (typeof v !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(v)) throw new Falla('no_existe', 404)
  return huella(v)
}
const esDia = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(Date.parse(v))
const numero = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const uuid = (v: unknown) => { if (typeof v !== 'string' || !/^[0-9a-f-]{36}$/i.test(v)) throw new Falla('datos_invalidos', 400); return v }
const dia = (v: unknown) => { if (!esDia(v)) throw new Falla('datos_invalidos', 400); return v }

async function cuerpo(req: Request): Promise<Datos> {
  // JSON y mismo origen: una página ajena no puede mandar pedidos con la sesión del personal
  const origen = req.headers.get('origin')
  if (origen !== new URL(req.url).origin || !req.headers.get('content-type')?.startsWith('application/json')) throw new Falla('pedido_invalido', 403)
  const t = await req.text()
  if (t.length > 10_000) throw new Falla('datos_invalidos', 413)
  try { const j = JSON.parse(t); if (j && typeof j === 'object' && !Array.isArray(j)) return j as Datos } catch { /* abajo */ }
  throw new Falla('datos_invalidos', 400)
}

/** Guarda el horario. Si lo tenía alguien a quien ya se le venció, primero se consulta ese pago y se prueba una vez más. */
async function reservar(env: Env, d: Datos, llave: string, mas: Datos) {
  const tel = telefono(texto(d.telefono, 40))
  if (!tel) throw new Falla('telefono_invalido', 400)
  const args = { p_cancha: texto(d.cancha, 10), p_dia: dia(d.dia), p_hora: texto(d.hora, 5), p_titular: texto(d.titular, 60), p_telefono: tel, p_importe: numero(d.importe), p_llave_hash: llave, ...mas }
  try { return await rpc<Compra>(env, 'turno_crear', args) } catch (e) {
    if (!(e instanceof Falla) || e.codigo !== 'ocupado' || !e.datos.vencida) throw e
    if (e.datos.cobro) await revisarCobro(env, e.datos.cobro as string); else await rpc(env, 'barrido')
    return rpc<Compra>(env, 'turno_crear', args)
  }
}
/** A dónde vuelve después de pagar: el turno único, o la fecha de su turno fijo. */
const volverA = (req: Request, llave: unknown, fecha?: string) => `${new URL(req.url).origin}/turno/?${fecha ? `f=${llave}&d=${fecha}` : `c=${llave}`}`

const diasDe = (v: unknown) => {
  if (!Array.isArray(v) || v.length > 7) throw new Falla('datos_invalidos', 400)
  return v.map((x) => ({ dia: numero(x?.dia), hora: texto(x?.hora, 5) }))
}
function reservarFijo(env: Env, d: Datos, llave: string, mas: Datos) {
  const tel = telefono(texto(d.telefono, 40))
  if (!tel) throw new Falla('telefono_invalido', 400)
  if (!Array.isArray(d.fechas) || d.fechas.length > 60) throw new Falla('datos_invalidos', 400)
  return rpc<Fijo>(env, 'fijo_reservar', { p_dias: diasDe(d.dias), p_fechas: d.fechas.map(dia), p_titular: texto(d.titular, 60), p_telefono: tel, p_importe: numero(d.importe), p_llave_hash: llave, ...mas })
}

async function web(req: Request, env: Env, ruta: string): Promise<Response> {
  if (ruta === 'turnos' && req.method === 'GET') return json(await rpc(env, 'turno_disponibles', { p_dia: dia(new URL(req.url).searchParams.get('dia')) }))
  if (ruta === 'fijos' && req.method === 'GET') return json(await rpc(env, 'fijo_disponibles'))
  if (req.method !== 'POST') throw new Falla('no_existe', 404)
  const d = await cuerpo(req); let h = await llaveHash(d.llave)
  const ip = req.headers.get('cf-connecting-ip') ?? 'local'
  const cliente = (await huella(`${ip}|${env.SUPABASE_SECRET_KEY}`)).slice(0, 32) // no se guarda la dirección, solo una huella

  if (ruta === 'turnos') {
    await frenar(env.LIMITE, 'reservar:' + cliente)
    const compra = await reservar(env, d satisfies Partial<Record<keyof PedidoTurno, unknown>>, h, { p_cliente: cliente })
    return json({ compra, url: await abrirPago(env, h, volverA(req, d.llave)) })
  }
  if (ruta === 'fijos') {
    await frenar(env.LIMITE, 'reservar:' + cliente)
    const fijo = await reservarFijo(env, d, h, { p_cliente: cliente })
    const primera = await rpc<string>(env, 'fijo_pagar', { p_llave_hash: h, p_compra: fijo.primera })
    return json({ fijo, url: await abrirPago(env, primera, volverA(req, d.llave, fijo.primera)) })
  }
  if (ruta === 'fijo/ver') return json(await rpc(env, 'fijo_ver', { p_llave_hash: h }))
  if (ruta === 'fijo/dejar') return json(await rpc(env, 'fijo_dejar', { p_llave_hash: h }))
  if (ruta === 'fijo/cambiar') return json(await rpc(env, 'fijo_cambiar', { p_llave_hash: h, p_compra: uuid(d.fecha), p_dia: dia(d.dia), p_hora: texto(d.hora, 5) }))
  if (ruta === 'fijo/entrar') {
    const p_codigo = texto(d.codigo, 10).toUpperCase(), p_telefono = telefono(texto(d.telefono, 40))
    await frenar(env.LIMITE_ENTRAR, 'fijo:' + cliente); await frenar(env.LIMITE_ENTRAR, 'fijo:' + p_codigo) // que nadie pruebe códigos
    if (!p_telefono) throw new Falla('telefono_invalido', 400)
    await frenar(env.LIMITE_ENTRAR, 'fijo:' + p_telefono)
    return json(await rpc(env, 'fijo_entrar', { p_codigo, p_telefono, p_llave_hash: h }))
  }
  // Una fecha de un turno fijo se paga y se mira con las mismas rutas que un turno único
  const fecha = d.fecha === undefined ? undefined : uuid(d.fecha)
  if (fecha) h = await rpc<string>(env, ruta === 'compra/pagar' ? 'fijo_pagar' : 'fijo_fecha', { p_llave_hash: h, p_compra: fecha })
  if (ruta === 'compra/pagar') {
    await frenar(env.LIMITE, 'pagar:' + h)
    const url = await abrirPago(env, h, volverA(req, d.llave, fecha))
    return json({ url })
  }
  if (ruta === 'compra/aceptar') {
    const c = await rpc(env, 'compra_aceptar', { p_llave_hash: h, p_acepta: d.acepta === true })
    if (d.acepta !== true) await enviarDevoluciones(env)
    return json(c)
  }
  if (ruta === 'compra/ver' || ruta === 'compra/soltar') {
    const leer = (f: string) => rpc<Compra & { cobro: string | null }>(env, f, { p_llave_hash: h })
    let c = await leer(ruta === 'compra/ver' ? 'compra_ver' : 'compra_soltar')
    if (['pagando', 'verificando'].includes(c.estado) && (d.consultar === true || ruta === 'compra/soltar')) {
      if (c.cobro) { await frenar(env.LIMITE, 'ver:' + h); await revisarCobro(env, c.cobro) } else if (new Date(c.vence_at) <= new Date()) await rpc(env, 'barrido')
      c = await leer('compra_ver')
    }
    const { cobro: _, ...publico } = c
    return json(publico)
  }
  throw new Falla('no_existe', 404)
}

/** Aviso de Mercado Pago. Solo dice "mirá esta orden": el estado se lee consultándola. */
async function aviso(req: Request, env: Env): Promise<Response> {
  if (!env.MP_WEBHOOK_SECRET) throw new Falla('sin_configurar', 503)
  const q = new URL(req.url).searchParams, id = q.get('data.id')
  if (!(await firmaValida(env.MP_WEBHOOK_SECRET, req.headers.get('x-signature'), req.headers.get('x-request-id'), id))) throw new Falla('firma_invalida', 401)
  if (id && q.get('type') === 'order') {
    const cobro = await rpc<string | null>(env, 'cobro_por_orden', { p_orden: id })
    if (cobro) { await revisarCobro(env, cobro); await enviarDevoluciones(env) }
  }
  return json({ ok: true })
}

/** Cada acción del Panel y lo que manda a la base. El rol se controla allá. */
const ACCIONES: Record<string, (d: Datos) => [string, Datos]> = {
  agenda: (d) => ['agenda', { p_dia: dia(d.dia) }],
  posnet: (d) => ['posnet_cobrar', { p_compra: uuid(d.compra), p_terminal: texto(d.terminal, 20), p_lote: texto(d.lote, 20), p_cupon: texto(d.cupon, 20), p_fecha: dia(d.fecha), p_importe: numero(d.importe) }],
  cancelar: (d) => ['compra_cancelar', { p_compra: uuid(d.compra), p_quien: texto(d.quien, 10), p_motivo: texto(d.motivo) }],
  mover: (d) => ['compra_mover', { p_compra: uuid(d.compra), p_cancha: texto(d.cancha, 10), p_dia: dia(d.dia), p_hora: texto(d.hora, 5), p_motivo: texto(d.motivo) }],
  cerrar_cancha: (d) => ['cancha_cerrar', { p_cancha: texto(d.cancha, 10), p_dia: dia(d.dia), p_hora: texto(d.hora, 5), p_resto: d.resto === true, p_motivo: texto(d.motivo) }],
  abrir_cancha: (d) => ['cancha_abrir', { p_cancha: texto(d.cancha, 10), p_dia: dia(d.dia), p_hora: texto(d.hora, 5), p_resto: d.resto === true }],
  resolver: (d) => ['compra_resolver', { p_compra: uuid(d.compra), p_accion: texto(d.accion, 20), p_motivo: texto(d.motivo) }],
  devolucion: (d) => ['devolucion_decidir', { p_devolucion: uuid(d.devolucion), p_aprueba: d.aprueba === true, p_motivo: texto(d.motivo) || null }],
  devolucion_a_mano: (d) => ['devolucion_a_mano', { p_devolucion: uuid(d.devolucion), p_comprobante: texto(d.comprobante, 60) }],
  caja: (d) => ['cierre_ver', { p_dia: dia(d.dia) }],
  cerrar_caja: (d) => ['cierre_hacer', { p_dia: dia(d.dia), p_mercadopago: numero(d.mercadopago), p_posnet: numero(d.posnet), p_nota: texto(d.nota) || null }],
  pendientes: () => ['pendientes_ver', {}],
  tomar: (d) => ['pendiente_tomar', { p_id: numero(d.id) }],
  explicar: (d) => ['pendiente_explicar', { p_id: numero(d.id), p_texto: texto(d.texto, 500) }],
  fijos: () => ['fijos_ver', {}],
  fijo_cobrar: (d) => ['fijo_cobrar', { p_compra: uuid(d.compra) }],
  fijo_falta: (d) => ['fijo_falta', { p_compra: uuid(d.compra), p_falto: d.falto === true }],
  fijo_faltas: (d) => ['fijo_faltas_decidir', { p_id: numero(d.id), p_libera: d.libera === true, p_motivo: texto(d.motivo) }],
  fijo_baja: (d) => ['fijo_baja', { p_fijo: uuid(d.fijo), p_motivo: texto(d.motivo) }],
  equipo: () => ['personal_lista', {}],
}

async function personal(req: Request, env: Env, ctx: Ctx, ruta: string): Promise<Response> {
  if (ruta === 'yo' && req.method === 'GET') { const e = await quien(env, req); return json(e.sesion, 200, e.cookies) }
  if (req.method !== 'POST') throw new Falla('no_existe', 404)
  const d = await cuerpo(req)
  if (ruta === 'entrar') {
    const email = texto(d.email).toLowerCase()
    await frenar(env.LIMITE_ENTRAR, 'entrar:' + email); await frenar(env.LIMITE, 'entrar:' + req.headers.get('cf-connecting-ip'))
    const e = await entrar(env, email, typeof d.clave === 'string' ? d.clave.slice(0, 200) : '')
    return json(e.sesion, 200, e.cookies)
  }
  if (ruta === 'salir') { await salir(env, req); return json({ estado: 'fuera' }, 200, borrar) }
  if (ruta === 'alta') { const e = await quien(env, req); return json(await alta(env, e), 200, e.cookies) }
  if (ruta === 'codigo') {
    const e = await quien(env, req)
    if (e.sesion.estado !== 'fuera') await frenar(env.LIMITE_ENTRAR, 'codigo:' + e.sesion.yo.usuario)
    return json({ ok: true }, 200, await codigo(env, e, texto(d.codigo, 10)))
  }

  const { yo, cookies } = await exigir(env, req), p_personal = yo.usuario
  if (ruta === 'reservar') return json(await reservar(env, d, await llaveHash(d.llave), { p_personal }), 200, cookies)
  if (ruta === 'reservar_fijo') return json(await reservarFijo(env, d, await llaveHash(d.llave), { p_personal }), 200, cookies)
  if (ruta === 'consultar') {
    const c = await rpc<string | null>(env, 'compra_cobro', { p_personal, p_compra: uuid(d.compra) })
    if (c) { await frenar(env.LIMITE, 'consultar:' + c); await revisarCobro(env, c) }
    return json({ ok: true }, 200, cookies)
  }
  if (ruta === 'equipo_guardar') {
    if (yo.rol !== 'duena') throw new Falla('sin_permiso', 403)
    const clave = typeof d.clave === 'string' ? d.clave : ''
    if (!d.usuario && (clave.length < 10 || !/^\S+@\S+\.\S+$/.test(texto(d.email)) || texto(d.nombre).length < 2)) throw new Falla('datos_invalidos', 400)
    const p_usuario = d.usuario ? uuid(d.usuario) : await crearCuenta(env, texto(d.email).toLowerCase(), clave)
    await rpc(env, 'personal_guardar', { p_personal, p_usuario, p_nombre: texto(d.nombre, 60), p_rol: texto(d.rol, 20), p_activo: d.activo === true, p_puede_devolver: d.puede_devolver === true, p_tope: numero(d.tope) })
    return json({ ok: true }, 200, cookies)
  }
  if (!Object.hasOwn(ACCIONES, ruta)) throw new Falla('no_existe', 404)
  const [f, args] = ACCIONES[ruta](d)
  const r = await rpc(env, f, { p_personal, ...args })
  // Si la acción autorizó una devolución, sale ya; si no llega a salir, la toma la revisión de cada minuto.
  if (['cancelar', 'resolver', 'devolucion'].includes(ruta)) ctx.waitUntil(enviarDevoluciones(env).catch((e) => console.error('devoluciones', e)))
  return json(r, 200, cookies)
}

export default {
  async fetch(req: Request, env: Env, ctx: Ctx): Promise<Response> {
    const ruta = new URL(req.url).pathname
    try {
      if (ruta === '/api/mp/aviso' && req.method === 'POST') return await aviso(req, env)
      if (ruta.startsWith('/api/personal/')) return await personal(req, env, ctx, ruta.slice(14))
      if (ruta.startsWith('/api/')) return await web(req, env, ruta.slice(5))
      return new Response('No existe', { status: 404 })
    } catch (e) {
      if (e instanceof Falla) return json({ ...e.datos, error: e.codigo }, e.estado)
      console.error(ruta, e)
      return json({ error: 'interno' }, 500)
    }
  },
  async scheduled(_: unknown, env: Env): Promise<void> {
    if (env.SUPABASE_URL) await revisarTodo(env)
  },
}
