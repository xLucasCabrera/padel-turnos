// Lo que comparten las dos pantallas conectadas al servidor: Reservar un turno (web.tsx) y Panel (panel.tsx).
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { textoError } from '../../servidor/acuerdo'
import logo from '../assets/logo-dark.webp'
import '../styles/fuentes.css'
import './real.css'

export class ErrorApi extends Error { codigo: string; datos: Record<string, unknown>; constructor(codigo: string, datos = {}) { super(codigo); this.codigo = codigo; this.datos = datos } }
/** `sin_red`: no se sabe si el pedido llegó. */
export async function api<T>(ruta: string, cuerpo?: unknown): Promise<T> {
  let r: Response, j: any
  try {
    r = await fetch('/api/' + ruta, cuerpo === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(cuerpo) })
    j = await r.json()
  } catch { throw new ErrorApi('sin_red') }
  if (!r.ok) throw new ErrorApi(j.error ?? 'interno', j)
  return j
}
export const decir = (e: unknown) => {
  const c = e instanceof ErrorApi ? e.codigo : ''
  return c === 'sin_red' ? 'No hay conexión. Revisá internet y probá de nuevo.' : textoError(c)
}

const plataFmt = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 })
export const plata = (n: number) => `${n < 0 ? '-' : ''}$\u00a0${plataFmt.format(Math.abs(n))}`
const enUtc = (dia: string) => new Date(dia + 'T12:00:00Z')
const f = (o: Intl.DateTimeFormatOptions) => { const x = new Intl.DateTimeFormat('es-AR', { timeZone: 'UTC', ...o }); return (dia: string) => x.format(enUtc(dia)).replace('.', '') }
export const diaLargo = f({ weekday: 'long', day: 'numeric', month: 'long' })
export const diaSemana = f({ weekday: 'long' })
export const diaSem = f({ weekday: 'short' })
export const diaNum = f({ day: 'numeric' })
export const diaMes = f({ month: 'short' })
export const sumarDias = (dia: string, n: number) => new Date(enUtc(dia).getTime() + n * 864e5).toISOString().slice(0, 10)
export const mayus = (s: string) => s[0].toUpperCase() + s.slice(1)
/** "Lunes 5" */
export const corto = (dia: string) => `${mayus(diaSemana(dia))} ${diaNum(dia)}`
/** "5/1" */
export const fechaCorta = (dia: string) => `${+dia.slice(8)}/${+dia.slice(5, 7)}`
export const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']
/** Los días del turno fijo en una frase: "Lunes y jueves, 20:00" o "Lunes 20:00 y jueves 18:30". */
export const frase = (ds: { dia: number; hora: string }[]) => {
  const y = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} y ${xs.at(-1)}` : xs[0] ?? ''), igual = ds.every((d) => d.hora === ds[0].hora)
  return ds.length ? mayus(igual ? `${y(ds.map((d) => DIAS[d.dia]))}, ${ds[0].hora}` : y(ds.map((d) => `${DIAS[d.dia]} ${d.hora}`))) : ''
}
const horaFmt = new Intl.DateTimeFormat('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
export const horaDe = (at: string) => horaFmt.format(new Date(at))
/** "lunes 5 a las 20:00", de un momento exacto. */
export const momento = (at: string) => { const d = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date(at)); return `${diaSemana(d)} ${diaNum(d)} a las ${horaDe(at)}` }
/** El día del club, aunque el aparato esté en otra zona. */
export const hoyClub = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date())
export const nuevaLlave = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '')

/** Un pedido a la vez por botón: el doble toque no manda dos. */
export function useAccion() {
  const [yendo, setYendo] = useState(false), [error, setError] = useState(''), en = useRef(false)
  const hacer = async (fn: () => Promise<unknown>) => {
    if (en.current) return
    en.current = true; setYendo(true); setError('')
    try { await fn() } catch (e) { setError(decir(e)) } finally { en.current = false; setYendo(false) }
  }
  return { yendo, error, setError, hacer }
}
export const Aviso = ({ children }: { children: ReactNode }) => (children ? <p className="aviso" role="alert">{children}</p> : null)
export const Cargando = ({ que = 'Cargando' }) => <p className="cargando" role="status"><i aria-hidden />{que}…</p>

export function Campo({ rotulo, ayuda, ...p }: { rotulo: string; ayuda?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return <label className="campo"><span>{rotulo}</span><input {...p} />{ayuda && <small>{ayuda}</small>}</label>
}
/** Cambia de pantalla dentro de /turno/. c: un turno único. f: un turno fijo, y d una de sus fechas. */
export const irA = (q?: { c: string } | { f: string; d?: string } | null) => { history.pushState(null, '', q ? `/turno/?${new URLSearchParams(q)}` : '/turno/'); window.dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0) }
export const Tope = ({ prueba }: { prueba?: boolean }) => <header className="tope"><a href="/" aria-label="Nexo 46, inicio"><img src={logo} alt="Nexo 46" width="104" height="46" /></a>{prueba && <span className="prueba">Pagos de prueba</span>}</header>
/** Regla del club (Lucas, 02/01/2027): se lee antes de pagar y queda en la página del turno. */
export const SIN_DEVOLUCION = <><b>Si cancelás o no venís, perdés el turno y no se devuelve la plata.</b> Si cancela el club, sí.</>
/** Ventana nativa: atrapa el foco, cierra con Escape y devuelve el foco al botón que la abrió. */
export function Ventana({ titulo, cerrar, children }: { titulo: string; cerrar: () => void; children: ReactNode }) {
  const r = useRef<HTMLDialogElement>(null)
  useEffect(() => { const d = r.current!, antes = document.activeElement as HTMLElement | null; d.showModal(); return () => { d.close(); antes?.focus?.() } }, [])
  return (
    <dialog ref={r} aria-label={titulo} onCancel={(e) => { e.preventDefault(); cerrar() }} onClick={(e) => { if (e.target === r.current) cerrar() }}>
      <div className="ventana"><header><h2>{titulo}</h2><button className="cerrar" onClick={cerrar} aria-label="Cerrar">×</button></header>{children}</div>
    </dialog>
  )
}
export const Dias = ({ desde, hasta, valor, elegir }: { desde: string; hasta: string; valor: string; elegir: (d: string) => void }) => {
  const dias: string[] = []; for (let d = desde; d <= hasta; d = sumarDias(d, 1)) dias.push(d)
  return (
    <div className="dias" role="group" aria-label="Día">
      {dias.map((d) => (
        <button key={d} aria-pressed={d === valor} aria-label={diaLargo(d)} onClick={() => elegir(d)}>
          <small>{d === desde ? 'hoy' : diaSem(d)}</small><b>{diaNum(d)}</b><small>{diaMes(d)}</small>
        </button>
      ))}
    </div>
  )
}
