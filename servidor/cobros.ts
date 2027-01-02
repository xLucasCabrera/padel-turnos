import type { Compra } from './acuerdo.ts'
import { rpc } from './base.ts'
import { Falla, type Env } from './entorno.ts'
import { cancelarOrden, crearOrden, devolverOrden, FallaMP, resumen, verOrden, type Orden } from './mercadopago.ts'

/** Consulta un cobro en Mercado Pago y le pasa la respuesta a la base, que decide. Nunca se confía en el aviso ni en la pantalla. */
export async function revisarCobro(env: Env, cobro: string): Promise<void> {
  const id = await rpc<string | null>(env, 'cobro_orden', { p_cobro: cobro })
  if (!id) return
  const aplicar = (o: Orden, mas = {}) => rpc<{ hacer: string | null }>(env, 'cobro_aplicar', { p_cobro: cobro, p: { ...resumen(o), ...mas } })
  try {
    if ((await aplicar(await verOrden(env, id))).hacer !== 'cancelar') return
    // Venció sin pagar: se anula la orden antes de soltar el horario, así nadie puede pagarla después.
    let o: Orden, no_cancelo = false
    try { o = await cancelarOrden(env, id, 'cancelar-' + cobro) } catch (e) {
      if (!(e instanceof FallaMP)) throw e
      no_cancelo = true; o = await verOrden(env, id) // no se dejó: quizá justo entró el pago
    }
    await aplicar(o, { no_cancelo })
  } catch (e) {
    if (!(e instanceof FallaMP)) throw e
    console.error('revisar cobro', cobro, e.message)
    await rpc(env, 'cobro_sin_respuesta', { p_cobro: cobro })
  }
}

type Abierto = Compra & { cobro: string; orden_mp: string | null; url: string | null }
/** Abre (o recupera) el cobro de una compra. null = Mercado Pago no respondió; el horario sigue guardado y se puede reintentar. */
export async function abrirPago(env: Env, llaveHash: string, volver: string): Promise<string | null> {
  if (!env.MP_ACCESS_TOKEN) throw new Falla('sin_cuenta_de_cobro', 503)
  const a = await rpc<Abierto>(env, 'cobro_abrir', { p_llave_hash: llaveHash })
  if (a.url) return a.url
  const [, m, d] = a.dia.split('-')
  let o: Orden
  try {
    o = await crearOrden(env, { clave: a.cobro, codigo: a.codigo, importe: a.importe, titulo: `Nexo 46 · ${a.cancha} · ${d}/${m} ${a.hora}`, volver })
  } catch (e) {
    if (!(e instanceof FallaMP)) throw e
    console.error('crear orden', a.codigo, e.message)
    return null
  }
  if (!o.checkout_url) { console.error('crear orden', a.codigo, 'sin checkout_url'); return null }
  const g = await rpc<{ estado: string }>(env, 'cobro_guardar', { p_cobro: a.cobro, p_orden: o.id, p_url: o.checkout_url })
  if (g.estado !== 'pagando') { await revisarCobro(env, a.cobro); throw new Falla('vencida') } // venció mientras se creaba
  return o.checkout_url
}

/** Manda las devoluciones aprobadas. Antes de cada una mira la orden, por si un intento anterior sí había salido. */
export async function enviarDevoluciones(env: Env, limite = 3) {
  for (const d of await rpc<{ id: string; clave: string; orden_mp: string }[]>(env, 'devoluciones_para_enviar', { p_limite: limite })) {
    const fin = (p_resultado: string, p_error?: string) => rpc(env, 'devolucion_resultado', { p_id: d.id, p_resultado, p_error })
    try {
      const listo = (o: Orden) => o.status === 'refunded'
      if (listo(await verOrden(env, d.orden_mp)) || listo(await devolverOrden(env, d.orden_mp, d.clave))) await fin('hecha')
      else await fin('reintentar', 'Mercado Pago la está procesando')
    } catch (e) {
      if (!(e instanceof FallaMP)) throw e
      const espera = e.incierta || ['order_refund_already_in_process', 'idempotency_key_already_used', 'order_already_refunded'].includes(e.codigo)
      await fin(espera ? 'reintentar' : 'fallida', e.codigo || `sin respuesta (${e.estado})`)
    }
  }
}

/** Corre cada minuto. Una falla en una parte no frena a las otras. */
export async function revisarTodo(env: Env) {
  const partes = [
    () => rpc(env, 'barrido'),
    () => rpc(env, 'fijos_barrido'), // las fechas de turnos fijos que no se pagaron, y las semanas que siguen
    async () => { for (const c of await rpc<string[]>(env, 'cobros_para_revisar', { p_limite: 6 })) await revisarCobro(env, c) },
    () => enviarDevoluciones(env),
  ]
  let mal: unknown
  for (const p of partes) await p().catch((e) => { console.error('revisión', e); mal = e })
  if (mal) throw mal // que la corrida figure como fallida en Cloudflare
}
