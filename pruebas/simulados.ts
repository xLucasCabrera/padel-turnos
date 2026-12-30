// Supabase (API y cuentas) y Mercado Pago simulados, para probar el servidor de verdad sin cuentas ni plata.
// La base detrás es un Postgres real con la migración aplicada. Lo de Mercado Pago sigue su documentación de Órdenes;
// falta contrastarlo con una cuenta de prueba real.
import { createHmac, randomUUID } from 'node:crypto'
import { createServer, type IncomingMessage } from 'node:http'
import type { AddressInfo } from 'node:net'
import { rpc, type Base } from './base.ts'

type Orden = { id: string; status: string; status_detail: string; external_reference: string; total_amount: string; total_paid_amount?: string; currency: string; user_id: string; last_updated_date: string; checkout_url: string; volver: string; titulo: string }
type Cuenta = { id: string; email: string; password: string; factors: { id: string; status: string; factor_type: string }[] }
export const SECRETO_AVISOS = 'secreto-de-prueba'
export const CODIGO = '123456'
const html = (c: unknown): c is string => typeof c === 'string' && c.startsWith('<!doctype')
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url')

export async function simular(base: Base, puerto = 0) {
  const ordenes = new Map<string, Orden>(), claves = new Map<string, string>(), cuentas: Cuenta[] = [], refrescos = new Map<string, { u: Cuenta; aal: string }>()
  const mp = { caido: false, sinSaldo: false, noCancela: false, pedidos: [] as string[], devueltas: [] as string[], avisarA: '' }
  const dormir = () => new Promise((r) => setTimeout(r, 5))
  const sesion = (u: Cuenta, aal: string) => {
    const refresh_token = randomUUID(); refrescos.set(refresh_token, { u, aal })
    return { access_token: `x.${b64({ sub: u.id, aal })}.x`, refresh_token, expires_in: 3600, user: u }
  }
  const tocar = (o: Orden, status: string, status_detail = status) => Object.assign(o, { status, status_detail, last_updated_date: new Date().toISOString() })

  async function avisar(o: Orden) {
    if (!mp.avisarA) return
    const ts = String(Date.now()), rid = randomUUID(), v1 = createHmac('sha256', SECRETO_AVISOS).update(`id:${o.id.toLowerCase()};request-id:${rid};ts:${ts};`).digest('hex')
    await fetch(`${mp.avisarA}/api/mp/aviso?data.id=${o.id}&type=order`, { method: 'POST', headers: { 'x-signature': `ts=${ts},v1=${v1}`, 'x-request-id': rid }, body: '{}' }).catch(() => {})
  }
  const pagar = async (id: string, aviso = true) => { const o = ordenes.get(id)!; tocar(o, 'processed', 'accredited'); o.total_paid_amount = o.total_amount; if (aviso) await avisar(o) }
  const rechazar = async (id: string) => { const o = ordenes.get(id)!; tocar(o, 'failed', 'rejected_by_issuer'); await avisar(o) }

  async function responder(req: IncomingMessage, cuerpo: string): Promise<[number, unknown, string?]> {
    const url = new URL(req.url!, 'http://x'), p = url.pathname, h = req.headers, j = () => JSON.parse(cuerpo || '{}')
    let m: RegExpMatchArray | null
    if ((m = p.match(/^\/rest\/v1\/rpc\/(\w+)$/))) {
      if (h.apikey !== 'sb_secret_prueba') return [401, { message: 'Invalid API key' }]
      try { const r = await rpc(base.servidor, m[1], j()); return r === '' ? [204, null] : [200, r] } catch (e) {
        const x = e as { code?: string; message: string; detail?: string }
        return [x.code === '42883' ? 404 : 400, { code: x.code, message: x.message, details: x.detail ?? null, hint: null }]
      }
    }
    if (p.startsWith('/auth/v1/')) {
      const token = h.authorization?.slice(7), yo = token ? JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()) : null, u = cuentas.find((c) => c.id === yo?.sub)
      if (p.endsWith('/admin/users')) {
        if (h.apikey !== 'sb_secret_prueba') return [401, {}]
        if (cuentas.some((c) => c.email === j().email)) return [422, { error_code: 'email_exists' }]
        return [200, await cuenta(j().email, j().password)]
      }
      if (h.apikey !== 'sb_publishable_prueba') return [401, {}]
      if (p.endsWith('/token')) {
        if (url.searchParams.get('grant_type') === 'refresh_token') { const r = refrescos.get(j().refresh_token); return r ? [200, sesion(r.u, r.aal)] : [400, {}] }
        const c = cuentas.find((x) => x.email === j().email && x.password === j().password)
        return c ? [200, sesion(c, 'aal1')] : [400, { error_code: 'invalid_credentials' }]
      }
      if (!u) return [401, {}]
      if (p.endsWith('/user')) return [200, u]
      if (p.endsWith('/logout')) return [204, null]
      if (p.endsWith('/factors')) { const f = { id: randomUUID(), status: 'unverified', factor_type: 'totp' }; u.factors.push(f); return [200, { ...f, totp: { uri: 'otpauth://totp/Nexo%2046:prueba?secret=ABCDEFGH&issuer=Nexo%2046', secret: 'ABCDEFGH' } }] }
      if ((m = p.match(/factors\/([\w-]+)(\/\w+)?$/))) {
        const f = u.factors.find((x) => x.id === m![1])!
        if (req.method === 'DELETE') { u.factors = u.factors.filter((x) => x !== f); return [200, {}] }
        if (m[2] === '/challenge') return [200, { id: randomUUID() }]
        if (j().code !== CODIGO) return [422, { error_code: 'mfa_verification_failed' }]
        f.status = 'verified'; return [200, sesion(u, 'aal2')]
      }
    }
    if (p.startsWith('/v1/orders')) {
      await dormir(); mp.pedidos.push(`${req.method} ${p}`)
      if (mp.caido) return [500, { errors: [{ code: 'internal_error' }] }]
      if (h.authorization !== 'Bearer TEST-prueba') return [401, { errors: [{ code: 'invalid_credentials' }] }]
      if (req.method === 'POST' && !h['x-idempotency-key']) return [400, { errors: [{ code: 'empty_required_header' }] }]
      const clave = p + h['x-idempotency-key']
      if (p === '/v1/orders') {
        const d = j(), previa = claves.get(clave)
        if (previa) return [201, ordenes.get(previa)]
        if (d.type !== 'online' || d.processing_mode !== 'manual' || !/^\d+\.\d\d$/.test(d.total_amount) || !/^[\w-]{1,64}$/.test(d.external_reference) || d.items[0].unit_price !== d.total_amount) return [400, { errors: [{ code: 'property_value' }] }]
        const id = 'ORDTST' + randomUUID().replace(/-/g, '').toUpperCase().slice(0, 20)
        const o: Orden = { id, status: 'created', status_detail: 'created', external_reference: d.external_reference, total_amount: d.total_amount, currency: 'ARS', user_id: '777',
          last_updated_date: new Date().toISOString(), checkout_url: `${dir}/pagar/${id}`, volver: d.config.online.success_url, titulo: d.items[0].title }
        ordenes.set(id, o); claves.set(clave, id); return [201, o]
      }
      m = p.match(/^\/v1\/orders\/(\w+)(?:\/(\w+))?$/); const o = m && ordenes.get(m[1])
      if (!m || !o) return [404, { errors: [{ code: 'order_not_found' }] }]
      if (m[2] === 'cancel') { if (o.status !== 'created' || mp.noCancela) return [409, { errors: [{ code: 'cannot_cancel_order' }] }]; return [200, tocar(o, 'canceled')] }
      if (m[2] === 'refund') {
        if (o.status === 'refunded') return [409, { errors: [{ code: 'order_already_refunded' }] }]
        if (o.status !== 'processed') return [409, { errors: [{ code: 'cannot_refund_order' }] }]
        if (mp.sinSaldo) return [400, { errors: [{ code: 'insufficient_balance' }] }]
        mp.devueltas.push(o.id); return [201, tocar(o, 'refunded')]
      }
      return [200, o]
    }
    if ((m = p.match(/^\/pagar\/(\w+)(?:\/([\w-]+))?$/))) { // la pantalla de pago, para el recorrido en el navegador
      const o = ordenes.get(m[1])!
      if (m[2] === 'si') await pagar(o.id); if (m[2] === 'si-sin-aviso') await pagar(o.id, false); if (m[2] === 'no') await rechazar(o.id); if (m[2] === 'en-proceso') tocar(o, 'processing', 'in_process')
      if (m[2]) return [302, null, o.volver]
      return [200, `<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width"><title>Mercado Pago simulado</title><body style="font:18px system-ui;padding:24px"><h1>Mercado Pago simulado</h1><p>${o.titulo}</p><p>$ ${o.total_amount}</p><p><a href="/pagar/${o.id}/si">Pagar</a></p><p><a href="/pagar/${o.id}/si-sin-aviso">Pagar sin aviso</a></p><p><a href="/pagar/${o.id}/no">Tarjeta rechazada</a></p><p><a href="/pagar/${o.id}/en-proceso">Queda en proceso</a></p>`]
    }
    return [404, { message: 'no simulado: ' + p }]
  }
  const s = createServer((req, res) => {
    let t = ''; req.on('data', (d) => (t += d)); req.on('end', async () => {
      const [estado, c, ir] = await responder(req, t).catch((e): [number, unknown] => [500, { message: String(e) }])
      if (ir) res.setHeader('location', ir)
      res.setHeader('content-type', html(c) ? 'text/html' : 'application/json'); res.statusCode = estado
      res.end(estado === 204 || c === null ? '' : html(c) ? c : JSON.stringify(c))
    })
  })
  await new Promise<void>((ok) => s.listen(puerto, '127.0.0.1', ok))
  const dir = `http://127.0.0.1:${(s.address() as AddressInfo).port}`

  async function cuenta(email: string, password: string, rol?: string, nombre?: string) {
    const c: Cuenta = { id: randomUUID(), email, password, factors: [] }; cuentas.push(c)
    await base.dueño.query('insert into auth.users values ($1, $2)', [c.id, email])
    if (rol) await base.dueño.query('insert into club.personal (usuario, nombre, rol) values ($1, $2, $3)', [c.id, nombre, rol])
    return c
  }
  const env = { SUPABASE_URL: dir, SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_prueba', SUPABASE_SECRET_KEY: 'sb_secret_prueba', MP_API: dir, MP_ACCESS_TOKEN: 'TEST-prueba', MP_WEBHOOK_SECRET: SECRETO_AVISOS }
  return { dir, env, mp, ordenes, cuenta, pagar, rechazar, bajar: () => new Promise((ok) => { s.close(ok); s.closeAllConnections() }) }
}
