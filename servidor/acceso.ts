import type { Sesion, Yo } from './acuerdo.ts'
import { rpc } from './base.ts'
import { Falla, type Env } from './entorno.ts'

/**
 * Cuentas del personal, con Supabase Auth. Las sesiones van en cookies que la página no puede leer.
 * En cada pedido se valida la sesión y se mira el rol en la base: quitar un acceso vale en el momento.
 */
type Factor = { id: string; status: string; factor_type: string }
type Usuario = { id: string; factors?: Factor[] }
type Tokens = { access_token: string; refresh_token: string }
const A = '__Host-nx_a', R = '__Host-nx_r'
const cookie = (n: string, v: string, seg: number) => `${n}=${v}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${seg}`
export const guardar = (t: Tokens) => [cookie(A, t.access_token, 3600), cookie(R, t.refresh_token, 30 * 86400)]
export const borrar = [cookie(A, '', 0), cookie(R, '', 0)]
const leer = (req: Request, n: string) => req.headers.get('cookie')?.split(/;\s*/).find((c) => c.startsWith(n + '='))?.slice(n.length + 1) || null

async function auth<T>(env: Env, metodo: string, ruta: string, token: string | null, cuerpo?: unknown): Promise<{ ok: boolean; estado: number; j: T }> {
  if (!env.SUPABASE_URL || !env.SUPABASE_PUBLISHABLE_KEY) throw new Falla('sin_configurar', 503)
  const r = await fetch(`${env.SUPABASE_URL}/auth/v1${ruta}`, {
    method: metodo, signal: AbortSignal.timeout(10_000), body: cuerpo ? JSON.stringify(cuerpo) : undefined,
    headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
  })
  if (r.status === 429) throw new Falla('demasiados_intentos', 429)
  if (r.status >= 500) throw new Error(`auth ${ruta.split('?')[0]}: ${r.status}`)
  return { ok: r.ok, estado: r.status, j: (await r.json().catch(() => ({}))) as T }
}

/** Nivel de la sesión: aal2 = pasó el segundo control. El token ya lo validó Supabase en /user. */
function nivel(token: string) {
  try { return JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).aal as string } catch { return '' }
}

export type Entrada = { sesion: Sesion; token: string; factores: Factor[]; cookies: string[] }
const FUERA: Entrada = { sesion: { estado: 'fuera' }, token: '', factores: [], cookies: [] }

async function armar(env: Env, u: Usuario, token: string, cookies: string[]): Promise<Entrada> {
  const yo = await rpc<Yo | null>(env, 'personal_ver', { p_personal: u.id })
  if (!yo) return { ...FUERA, cookies: borrar }
  const factores = (u.factors ?? []).filter((f) => f.factor_type === 'totp')
  const activo = factores.some((f) => f.status === 'verified')
  // La dueña lo tiene obligatorio; si otra persona lo activa, también se le pide.
  const estado = nivel(token) === 'aal2' ? 'dentro' : activo ? 'codigo' : yo.rol === 'duena' ? 'alta' : 'dentro'
  return { sesion: { estado, yo }, token, factores, cookies }
}

export async function quien(env: Env, req: Request): Promise<Entrada> {
  const a = leer(req, A), r = leer(req, R)
  if (a) {
    const u = await auth<Usuario>(env, 'GET', '/user', a)
    if (u.ok) return armar(env, u.j, a, [])
  }
  if (!r) return FUERA
  const t = await auth<Tokens & { user: Usuario }>(env, 'POST', '/token?grant_type=refresh_token', null, { refresh_token: r })
  return t.ok ? armar(env, t.j.user, t.j.access_token, guardar(t.j)) : { ...FUERA, cookies: borrar }
}
export async function exigir(env: Env, req: Request) {
  const e = await quien(env, req)
  if (e.sesion.estado !== 'dentro') throw new Falla('entrar_de_nuevo', 401)
  return { yo: e.sesion.yo, cookies: e.cookies }
}

export async function entrar(env: Env, email: string, password: string): Promise<Entrada> {
  const t = await auth<Tokens & { user: Usuario }>(env, 'POST', '/token?grant_type=password', null, { email, password })
  if (!t.ok) throw new Falla('no_coincide', 401)
  const e = await armar(env, t.j.user, t.j.access_token, guardar(t.j))
  if (e.sesion.estado === 'fuera') throw new Falla('sin_acceso', 403)
  return e
}
export async function salir(env: Env, req: Request) {
  const a = leer(req, A)
  if (a) await auth(env, 'POST', '/logout?scope=local', a).catch(() => {})
}

/** Activar el segundo control: devuelve lo que se escanea con la app de códigos. */
export async function alta(env: Env, e: Entrada) {
  if (e.sesion.estado !== 'alta') throw new Falla('no_corresponde')
  for (const f of e.factores) await auth(env, 'DELETE', `/factors/${f.id}`, e.token) // altas que quedaron a medias
  const f = await auth<{ id: string; totp: { uri: string; secret: string } }>(env, 'POST', '/factors', e.token, { factor_type: 'totp', friendly_name: 'Panel', issuer: 'Nexo 46' })
  if (!f.ok) throw new Error(`alta de segundo control: ${f.estado}`)
  return { uri: f.j.totp.uri, secreto: f.j.totp.secret }
}
export async function codigo(env: Env, e: Entrada, code: string): Promise<string[]> {
  const f = e.factores.find((x) => x.status === 'verified') ?? e.factores[0]
  if (e.sesion.estado === 'fuera' || !f) throw new Falla('entrar_de_nuevo', 401)
  const c = await auth<{ id: string }>(env, 'POST', `/factors/${f.id}/challenge`, e.token, {})
  const t = await auth<Tokens>(env, 'POST', `/factors/${f.id}/verify`, e.token, { challenge_id: c.j.id, code })
  if (!t.ok) throw new Falla('codigo_malo', 401)
  return guardar(t.j)
}

/** Alta de una cuenta del personal. Solo la llama la dueña (la base lo vuelve a controlar al guardar el rol). */
export async function crearCuenta(env: Env, email: string, password: string): Promise<string> {
  const r = await fetch(`${env.SUPABASE_URL}/auth/v1/admin/users`, {
    method: 'POST', signal: AbortSignal.timeout(10_000), headers: { apikey: env.SUPABASE_SECRET_KEY!, 'content-type': 'application/json' },
    body: JSON.stringify({ email, password, email_confirm: true }),
  })
  const j = (await r.json().catch(() => ({}))) as { id?: string; error_code?: string }
  if (j.error_code === 'email_exists') throw new Falla('correo_usado')
  if (j.error_code === 'weak_password' || r.status === 400) throw new Falla('datos_invalidos', 400)
  if (!r.ok || !j.id) throw new Error(`crear cuenta: ${r.status} ${j.error_code ?? ''}`)
  return j.id
}
