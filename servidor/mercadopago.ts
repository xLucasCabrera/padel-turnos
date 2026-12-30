import type { Env } from './entorno.ts'

/** Mercado Pago, Checkout Pro con la API de órdenes. */
export type Orden = {
  id: string; status: string; status_detail?: string; external_reference?: string; total_paid_amount?: string; currency?: string
  transactions?: { payments?: { id?: string; status?: string; status_detail?: string; amount?: string; payment_method?: { id?: string; type?: string } }[] }
  user_id?: string | number; last_updated_date?: string; checkout_url?: string
}
export class FallaMP extends Error {
  estado: number; codigo: string
  constructor(estado: number, codigo: string) { super(`mercado pago: ${estado} ${codigo}`); this.estado = estado; this.codigo = codigo }
  /** Sin respuesta, límite de pedidos o falla de ellos: no se sabe qué pasó, así que se vuelve a consultar. */
  get incierta() { return this.estado === 0 || this.estado === 429 || this.estado >= 500 }
}

async function pedir(env: Env, metodo: 'GET' | 'POST', ruta: string, clave?: string, cuerpo?: unknown): Promise<Orden> {
  let r: Response, texto: string
  try {
    r = await fetch((env.MP_API ?? 'https://api.mercadopago.com') + ruta, {
      method: metodo, signal: AbortSignal.timeout(8_000), body: cuerpo ? JSON.stringify(cuerpo) : undefined,
      headers: { authorization: `Bearer ${env.MP_ACCESS_TOKEN}`, 'content-type': 'application/json', ...(clave ? { 'x-idempotency-key': clave } : {}) },
    })
    texto = await r.text()
  } catch (e) { throw new FallaMP(0, (e as Error).name) }
  let j: Orden & { errors?: { code?: string }[]; error?: string }
  try { j = JSON.parse(texto) } catch { throw new FallaMP(r.ok ? 0 : r.status, 'respuesta ilegible') }
  if (!r.ok) throw new FallaMP(r.status, j.errors?.[0]?.code ?? j.error ?? '')
  return j
}
const orden = (id: string) => `/v1/orders/${encodeURIComponent(id)}`

export const verOrden = (env: Env, id: string) => pedir(env, 'GET', orden(id))
export const cancelarOrden = (env: Env, id: string, clave: string) => pedir(env, 'POST', orden(id) + '/cancel', clave)
/** Sin cuerpo = devolución total. */
export const devolverOrden = (env: Env, id: string, clave: string) => pedir(env, 'POST', orden(id) + '/refund', clave)

export function crearOrden(env: Env, o: { clave: string; codigo: string; importe: number; titulo: string; volver: string }) {
  const importe = o.importe.toFixed(2)
  return pedir(env, 'POST', '/v1/orders', o.clave, {
    type: 'online', processing_mode: 'manual', capture_mode: 'automatic', // respuesta en el momento: aprobado o rechazado, sin quedar "en proceso" mientras corren los 10 minutos
    total_amount: importe, external_reference: o.codigo, expiration_time: env.MP_VENCE ?? 'PT10M',
    items: [{ title: o.titulo, quantity: 1, unit_price: importe }],
    config: {
      online: { success_url: o.volver, failure_url: o.volver, pending_url: o.volver, auto_return: 'all' },
      payment_method: { not_allowed_types: ['ticket', 'atm'] }, // efectivo tipo Rapipago: tarda más que los 10 minutos
    },
  })
}

/** Lo que la base necesita para decidir. */
export const resumen = (o: Orden) => ({
  estado: o.status, detalle: o.status_detail ?? null, pagado: o.total_paid_amount ?? null, moneda: o.currency ?? null,
  cuenta: o.user_id === undefined ? null : String(o.user_id), referencia: o.external_reference ?? null, fecha: o.last_updated_date ?? null,
  // Cada intento de pago dentro de la orden. Solo se guarda, para poder explicar por qué no entró
  intentos: o.transactions?.payments?.map((p) => ({ id: p.id, estado: p.status, detalle: p.status_detail, importe: p.amount, medio: p.payment_method?.id, tipo: p.payment_method?.type })) ?? null,
})

/** Firma de los avisos: HMAC-SHA256 de "id:…;request-id:…;ts:…;" con la clave secreta de la aplicación. */
export async function firmaValida(secreto: string, firma: string | null, requestId: string | null, dataId: string | null) {
  const partes = Object.fromEntries((firma ?? '').split(',').map((p) => { const i = p.indexOf('='); return [p.slice(0, i).trim(), p.slice(i + 1).trim()] }))
  if (!partes.ts || !/^[0-9a-f]{64}$/i.test(partes.v1 ?? '')) return false
  const texto = (dataId ? `id:${dataId.toLowerCase()};` : '') + (requestId ? `request-id:${requestId};` : '') + `ts:${partes.ts};`
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(secreto), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify'])
  return crypto.subtle.verify('HMAC', k, Uint8Array.from(partes.v1.match(/../g)!, (h) => parseInt(h, 16)), new TextEncoder().encode(texto))
}
