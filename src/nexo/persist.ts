import { useEffect, useState, useSyncExternalStore } from 'react'

/* Guardado de Gimnasio y Confitería (cada uno en su propia clave, aparte de Canchas).
 * Mientras nadie tocó nada, los datos de ejemplo se rearman cada día: la demo siempre muestra "hoy" con movimiento. */
export type Base = { day: string; touched?: boolean }
export const today = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export const NOT_SAVED = 'nexo46-sin-guardar'
export function makeStore<T extends Base>(key: string, seed: () => T, valid: (x: T) => boolean) {
  const parse = (raw: string | null): T | null => {
    try {
      const v = JSON.parse(raw ?? 'null') as T | null
      // Un renglón roto no voltea toda la pantalla: se saltea
      if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) if (Array.isArray(x)) (v as Record<string, unknown>)[k] = x.filter((y) => y !== null && y !== undefined)
      return v && typeof v === 'object' && valid(v) && (v.touched || v.day === today()) ? v : null
    } catch { return null }
  }
  const read = () => { try { return localStorage.getItem(key) } catch { return null } }
  let state = parse(read()) ?? seed()
  let unsaved = false // el celular no dejó guardar: manda lo que está en memoria
  // Algo guardado que no se puede leer se aparta en vez de pisarlo
  const raw = read()
  if (raw && !parse(raw)) {
    let demo = false
    try { const v = JSON.parse(raw); demo = !!v && typeof v === 'object' && !v.touched } catch {}
    if (!demo) try { localStorage.setItem(`${key}-roto`, raw) } catch {}
  }
  const subs = new Set<() => void>()
  const tell = () => subs.forEach((f) => f())
  // Antes de cada cambio se relee lo guardado: otra pestaña abierta no se pisa
  const fresh = () => { if (!unsaved) state = parse(read()) ?? state; return state }
  const store = {
    get: () => state,
    set(next: T) {
      state = { ...next, touched: true }
      try { localStorage.setItem(key, JSON.stringify(state)); unsaved = false } catch { unsaved = true; window.dispatchEvent(new Event(NOT_SAVED)) }
      tell()
    },
    fresh,
    reset() { try { localStorage.removeItem(key) } catch {} state = seed(); unsaved = false; tell() },
    use: () => useSyncExternalStore((f) => (subs.add(f), () => { subs.delete(f) }), () => state),
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', (e) => { if (!unsaved && (e.key === key || e.key === null)) { state = parse(read()) ?? seed(); tell() } })
    // La página quedó abierta de un día para el otro sin tocar nada: los ejemplos pasan al día nuevo
    document.addEventListener('visibilitychange', () => { if (!document.hidden && !state.touched && state.day !== today()) { state = seed(); tell() } })
  }
  return store
}

export const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`

/** La hora, que avanza sola: cupos, turnos en curso y totales se actualizan sin recargar. */
export function useNow(ms = 30_000) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const f = () => setNow(new Date())
    const id = window.setInterval(f, ms)
    document.addEventListener('visibilitychange', f)
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', f) }
  }, [ms])
  return now
}

/** Azar fijo para los datos de ejemplo: el mismo día siempre da lo mismo. */
export function dice(text: string) {
  let h = 2166136261
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296 }
}

export type Method = 'efectivo' | 'mercadopago' | 'tarjeta' | 'transferencia'
export const METHODS: { id: Method; name: string; short: string }[] = [
  { id: 'efectivo', name: 'Efectivo', short: 'Efectivo' },
  { id: 'mercadopago', name: 'Mercado Pago', short: 'M. Pago' },
  { id: 'tarjeta', name: 'Tarjeta', short: 'Tarjeta' },
  { id: 'transferencia', name: 'Transferencia', short: 'Transf.' },
]
export const methodName = (m: Method) => METHODS.find((x) => x.id === m)?.name ?? m
