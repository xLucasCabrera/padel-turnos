import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronLeft, ChevronRight, Undo2 } from 'lucide-react'
import { addDays, fmtDay, fromIso, iso } from '../store'
import { METHODS, NOT_SAVED, today, type Method } from './persist'

/* ── Aviso de abajo, con "Deshacer" ── */
type Note = { id: number; text: string; undo?: () => void; act?: string }
let note: Note | null = null, timer = 0
const subs = new Set<() => void>()
const tell = () => subs.forEach((f) => f())
export function notify(text: string, undo?: () => void, act?: string) {
  note = { id: Date.now(), text, undo, act }
  leave(undo ? 9000 : 3800)
  tell()
}
/** Con el dedo, el puntero o el foco encima, el aviso espera. */
const hold = () => clearTimeout(timer)
const leave = (ms: number) => { clearTimeout(timer); timer = window.setTimeout(() => { note = null; tell() }, ms) }
export function Notes() {
  const [, bump] = useState(0)
  useEffect(() => { const f = () => bump((n) => n + 1); subs.add(f)
    const bad = () => setTimeout(() => notify('Este dispositivo no pudo guardar el cambio. No cierres la página y liberá espacio'), 50)
    addEventListener(NOT_SAVED, bad)
    // Con teclado o lector: si el botón usado desaparece, el foco queda en su sección y no se vuelve al principio
    const keep = (e: MouseEvent) => {
      if (e.detail !== 0 || !(e.target instanceof Element)) return
      const near = [e.target.closest('.nx-tk, .nx-box'), e.target.closest('[role="dialog"]'), document.querySelector('.nx h1')]
      setTimeout(() => {
        if (document.activeElement && document.activeElement !== document.body) return
        const el = near.find((x) => x?.isConnected) as HTMLElement | undefined
        if (el) { if (!el.hasAttribute('tabindex')) el.tabIndex = -1; el.focus({ preventScroll: true }) }
      }, 80)
    }
    addEventListener('click', keep, true)
    return () => { subs.delete(f); removeEventListener(NOT_SAVED, bad); removeEventListener('click', keep, true); clearTimeout(timer); note = null; tell() } }, [])
  return createPortal(
    <div className={`nx-note${note ? ' on' : ''}`} role="status" aria-live="polite" onFocus={hold} onBlur={() => note && leave(4000)} onPointerEnter={hold} onPointerLeave={() => note && leave(4000)}>
      {note && <><Check size={18} aria-hidden /><span>{note.text}</span>
        {note.undo && <button type="button" onClick={() => { const n = note!; note = null; clearTimeout(timer); tell(); n.undo!() }}><Undo2 size={16} aria-hidden /> {note.act ?? 'Deshacer'}</button>}</>}
    </div>, document.body)
}

/** Botones de medio de pago: un toque cobra. */
export function PayButtons({ onPay, disabled, verb = 'Cobrar con' }: { onPay: (m: Method) => void; disabled?: boolean; verb?: string }) {
  // La hoja sube bajo el dedo: el segundo toque de un toque doble no cobra
  const at = useRef(0)
  useEffect(() => { at.current = Date.now() }, [])
  return (
    <div className="nx-pays">
      {METHODS.map((m) => <button key={m.id} type="button" className={`nx-pay ${m.id}`} disabled={disabled} onClick={(e) => { if (Date.now() - at.current > 450 || !e.currentTarget.closest('.nx-sheet')) onPay(m.id) }} aria-label={`${verb} ${m.name}`}>{m.name}</button>)}
    </div>
  )
}

/** Pide confirmar en el mismo botón; si no se confirma en 4 s, vuelve. */
export function Sure({ children, yes, onYes, className = 'nx-btn' }: { children: ReactNode; yes: string; onYes: () => void; className?: string }) {
  const [ask, setAsk] = useState(false)
  const at = useRef(0)
  useEffect(() => { if (!ask) return; const t = setTimeout(() => setAsk(false), 4000); return () => clearTimeout(t) }, [ask])
  return <button type="button" className={`${className}${ask ? ' is-sure' : ''}`} onKeyDown={(e) => { if (e.repeat) e.preventDefault() }} onClick={() => { if (!ask) { at.current = Date.now(); setAsk(true) } else if (Date.now() - at.current > 350) { setAsk(false); onYes() } }}>{ask ? yes : children}</button>
}

/** Pestañas del panel: viven en la dirección (#adminBar-caja) para poder recargar, sin sumar pasos al "atrás". */
export function useSub<T extends string>(prefix: string, ids: readonly T[]): [T, (t: T) => void] {
  const read = () => ids.find((i) => location.hash === `#${prefix}-${i}`) ?? ids[0]
  const [sub, setSub] = useState<T>(read)
  useEffect(() => {
    const f = () => { if (location.hash.split('-')[0] === `#${prefix}`) setSub(read()) }
    addEventListener('hashchange', f); addEventListener('popstate', f)
    return () => { removeEventListener('hashchange', f); removeEventListener('popstate', f) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return [sub, (t) => { history.replaceState(history.state, '', t === ids[0] ? `#${prefix}` : `#${prefix}-${t}`); setSub(t); window.scrollTo(0, 0) }]
}
export function Tabs<T extends string>({ items, value, onChange }: { items: { id: T; label: string; badge?: number }[]; value: T; onChange: (t: T) => void }) {
  const box = useRef<HTMLElement>(null)
  useEffect(() => { const el = box.current?.querySelector<HTMLElement>('[aria-current]'), b = box.current; if (el && b) b.scrollTo({ left: el.offsetLeft - (b.clientWidth - el.offsetWidth) / 2 }) }, [value])
  return (
    <nav className="nx-tabs" aria-label="Pantallas del panel" ref={box}>
      {items.map((t) => <button key={t.id} type="button" aria-current={value === t.id ? 'page' : undefined} onClick={() => onChange(t.id)}>{t.label}{!!t.badge && <em>{t.badge}</em>}</button>)}
    </nav>
  )
}

export const dayLabel = (d: string) => { const t = today(); return d === t ? 'Hoy' : d === iso(addDays(fromIso(t), 1)) ? 'Mañana' : d === iso(addDays(fromIso(t), -1)) ? 'Ayer' : fmtDay(d) }
export function DayNav({ date, onChange, max, min }: { date: string; onChange: (d: string) => void; max?: string; min?: string }) {
  const go = (n: number) => onChange(iso(addDays(fromIso(date), n)))
  return (
    <div className="nx-daynav">
      <button type="button" className="nx-ico" onClick={() => go(-1)} disabled={!!min && date <= min} aria-label="Día anterior"><ChevronLeft size={20} /></button>
      <strong aria-live="polite">{dayLabel(date)}{['Hoy', 'Mañana', 'Ayer'].includes(dayLabel(date)) && <small>{fmtDay(date)}</small>}</strong>
      <button type="button" className="nx-ico" onClick={() => go(1)} disabled={!!max && date >= max} aria-label="Día siguiente"><ChevronRight size={20} /></button>
    </div>
  )
}
export const hhmm = (s: string) => { const d = new Date(s); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` }
export const first = (n: string) => n.trim().split(/\s+/)[0]
export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** Planilla para Excel en castellano: punto y coma y acentos bien. */
export function downloadCsv(name: string, rows: (string | number)[][]) {
  // Una celda que empieza con = + - @ se abriría como fórmula: se neutraliza
  const cell = (v: string | number) => { const t = typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? `'${v}` : String(v); return /[;"\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob(['\ufeff' + rows.map((r) => r.map(cell).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' }))
  a.download = name; a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}
