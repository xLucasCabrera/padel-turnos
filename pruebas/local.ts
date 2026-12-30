// Levanta todo en la compu para probar a mano: npm run local
// Base descartable + Supabase y Mercado Pago simulados + el servidor de Cloudflare (workerd) con la web ya construida.
import { spawn } from 'node:child_process'
import { join } from 'node:path'
import { levantar } from './base.ts'
import { simular } from './simulados.ts'

const RAIZ = join(import.meta.dirname, '..'), puerto = Number(process.env.PUERTO ?? 8787)
const base = await levantar(), s = await simular(base, Number(process.env.PUERTO_SIMULADO ?? 8790))
s.mp.avisarA = `http://localhost:${puerto}`
await s.cuenta('vivi@club.test', 'clave-larga-1', 'duena', 'Vivi'); await s.cuenta('rece@club.test', 'clave-larga-2', 'recepcion', 'Sofi')
const w = spawn('npx', ['wrangler', 'dev', '--port', String(puerto), '--test-scheduled', '--show-interactive-dev-session=false', ...Object.entries(s.env).flatMap(([k, v]) => ['--var', `${k}:${v}`])],
  { cwd: RAIZ, stdio: 'inherit', detached: true, env: { ...process.env, WRANGLER_SEND_METRICS: 'false', WRANGLER_HIDE_BANNER: 'true', NO_PROXY: 'localhost,127.0.0.1', no_proxy: 'localhost,127.0.0.1', HTTPS_PROXY: '', HTTP_PROXY: '', https_proxy: '', http_proxy: '' } })
// `wrangler dev` no corre el cron solo: se dispara cada 15 segundos
const cron = setInterval(() => fetch(`http://localhost:${puerto}/__scheduled?cron=*+*+*+*+*`).catch(() => {}), 15_000)
let bajando = false
const bajar = async () => { if (bajando) return; bajando = true; clearInterval(cron); try { process.kill(-w.pid!, 'SIGTERM') } catch { /* ya terminó */ } await s.bajar(); await base.bajar(); process.exit() }
process.on('SIGINT', bajar); process.on('SIGTERM', bajar); w.on('exit', bajar)
console.log(`\nWeb:   http://localhost:${puerto}/turno/\nPanel: http://localhost:${puerto}/personal/  (vivi@club.test, clave-larga-1, código 123456 · rece@club.test, clave-larga-2)\nBase:  ${base.url}\n`)
