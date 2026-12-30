import { Falla, type Env } from './entorno.ts'

/** Llama a una función de la base. Las reglas viven allá; acá solo se traduce el error. */
export async function rpc<T = unknown>(env: Env, nombre: string, args: Record<string, unknown> = {}): Promise<T> {
  if (!env.SUPABASE_URL || !env.SUPABASE_SECRET_KEY) throw new Falla('sin_configurar', 503)
  const r = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/${nombre}`, {
    method: 'POST', headers: { apikey: env.SUPABASE_SECRET_KEY, 'content-type': 'application/json' }, body: JSON.stringify(args), signal: AbortSignal.timeout(10_000),
  })
  const texto = await r.text()
  if (r.ok) return (texto ? JSON.parse(texto) : null) as T
  let e: { code?: string; message?: string; details?: string } = {}
  try { e = JSON.parse(texto) } catch { /* no era JSON */ }
  if (e.code === 'NX001' && e.message) {
    let datos = {}
    try { datos = JSON.parse(e.details || '{}') } catch { /* sin datos */ }
    throw new Falla(e.message, e.message === 'sin_acceso' || e.message === 'sin_permiso' ? 403 : e.message === 'no_existe' ? 404 : 409, datos)
  }
  throw new Error(`base ${nombre}: ${r.status} ${e.code ?? ''} ${e.message ?? ''}`)
}
