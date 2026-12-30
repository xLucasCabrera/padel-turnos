// Levanta un Postgres descartable con la migración aplicada. Con PG_URL usa ese servidor en vez de crear uno.
import { execFileSync } from 'node:child_process'
import { chownSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { createHash, randomBytes } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import pg from 'pg'

const RAIZ = join(import.meta.dirname, '..')
pg.types.setTypeParser(1700, Number) // numeric
pg.types.setTypeParser(1082, String) // date

const puertoLibre = () => new Promise<number>((ok) => {
  const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address() as { port: number }; s.close(() => ok(port)) })
})
function binarios() {
  const base = '/usr/lib/postgresql'
  const v = existsSync(base) ? readdirSync(base).sort((a, b) => +b - +a)[0] : undefined
  return v ? join(base, v, 'bin') + '/' : ''
}

export async function levantar() {
  let admin = process.env.PG_URL, bajar = () => {}
  if (!admin) {
    const bin = binarios(), dir = mkdtempSync(join(tmpdir(), 'nexo-pg-')), puerto = await puertoLibre()
    // Postgres no corre como root: en ese caso se usa el usuario postgres
    const root = process.getuid?.() === 0
    const uid = root ? +execFileSync('id', ['-u', 'postgres']).toString() : undefined
    if (uid !== undefined) chownSync(dir, uid, uid)
    const op = { uid, stdio: 'ignore' as const, cwd: dir }
    execFileSync(bin + 'initdb', ['-D', join(dir, 'd'), '-U', 'postgres', '-A', 'trust', '-E', 'UTF8', '--locale=C'], op)
    execFileSync(bin + 'pg_ctl', ['-D', join(dir, 'd'), '-w', '-l', join(dir, 'log'), '-o', `-p ${puerto} -k ${dir} -c listen_addresses=127.0.0.1 -c fsync=off`, 'start'], op)
    admin = `postgres://postgres@127.0.0.1:${puerto}/postgres`
    bajar = () => { try { execFileSync(bin + 'pg_ctl', ['-D', join(dir, 'd'), '-m', 'immediate', 'stop'], op) } finally { rmSync(dir, { recursive: true, force: true }) } }
  }
  const dueño = new pg.Pool({ connectionString: admin, max: 4 })
  await dueño.query(readFileSync(join(RAIZ, 'pruebas/supabase-local.sql'), 'utf8'))
  for (const f of readdirSync(join(RAIZ, 'supabase/migrations')).sort()) await dueño.query(readFileSync(join(RAIZ, 'supabase/migrations', f), 'utf8'))
  await dueño.query(`update club.vendedores set cuenta_mp = '777'`)
  // Lo mismo que puede hacer el servidor de verdad: entra como service_role, no como dueño de la base
  const servidor = new pg.Pool({ connectionString: admin, max: 20, options: '-c role=service_role' })
  return { url: admin, dueño, servidor, bajar: async () => { await dueño.end(); await servidor.end(); bajar() } }
}
export type Base = Awaited<ReturnType<typeof levantar>>

/** Llama a una función como lo hace la API de Supabase: argumentos con nombre y JSON de vuelta. */
export async function rpc(pool: pg.Pool, nombre: string, args: Record<string, unknown> = {}) {
  if (!/^[a-z_]+$/.test(nombre)) throw new Error('nombre')
  const claves = Object.keys(args)
  if (claves.some((k) => !/^[a-z_]+$/.test(k))) throw new Error('argumento')
  const valores = claves.map((k) => { const v = args[k]; return v && typeof v === 'object' ? JSON.stringify(v) : v })
  const r = await pool.query(`select to_jsonb(public.${nombre}(${claves.map((k, i) => `${k} => $${i + 1}`).join(', ')})) r`, valores)
  return r.rows[0].r
}

export const huella = (s: string) => createHash('sha256').update(s).digest('hex')
export const llave = () => randomBytes(32).toString('base64url')
/** Un día dentro de los que se pueden reservar, en hora del club. */
export const dia = (n: number) => new Date(Date.now() - 3 * 3600e3 + n * 864e5).toISOString().slice(0, 10)
