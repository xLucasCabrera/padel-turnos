/** Lo que se configura en Cloudflare. Las claves van como secretos: nunca en el repositorio ni en el chat. */
export type Env = {
  SUPABASE_URL?: string
  SUPABASE_PUBLISHABLE_KEY?: string // para que entre el personal
  SUPABASE_SECRET_KEY?: string // para llamar a la base
  MP_ACCESS_TOKEN?: string
  MP_WEBHOOK_SECRET?: string
  /** Vencimiento de la orden en Mercado Pago (ISO 8601). Su documentación no dice el mínimo: si rechaza 10 minutos, se cambia acá. */
  MP_VENCE?: string
  /** Solo para las pruebas: dirección de un Mercado Pago simulado. */
  MP_API?: string
  LIMITE?: Limite
  LIMITE_ENTRAR?: Limite
}
type Limite = { limit(o: { key: string }): Promise<{ success: boolean }> }
export type Ctx = { waitUntil(p: Promise<unknown>): void }

/** Un error que la persona puede entender o resolver. Viaja como { error: codigo, ...datos }. */
export class Falla extends Error {
  codigo: string; estado: number; datos: Record<string, unknown>
  constructor(codigo: string, estado = 409, datos: Record<string, unknown> = {}) { super(codigo); this.codigo = codigo; this.estado = estado; this.datos = datos }
}
export async function frenar(l: Limite | undefined, key: string) {
  if (l && !(await l.limit({ key })).success) throw new Falla('demasiados_intentos', 429)
}
export const huella = async (s: string) =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((x) => x.toString(16).padStart(2, '0')).join('')
