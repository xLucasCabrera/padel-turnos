import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import gsap from 'gsap'
import { X } from 'lucide-react'
import { createPortal } from 'react-dom'
import { normPhone } from './store'

export const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Anima la entrada de los hijos marcados con [data-anim] cuando se monta la vista. */
export function useReveal<T extends HTMLElement>(deps: unknown[] = []) {
  const ref = useRef<T>(null)
  useLayoutEffect(() => {
    if (!ref.current || reduced()) return
    const ctx = gsap.context(() => {
      gsap.from('[data-anim]', {
        y: 24,
        opacity: 0,
        duration: 0.6,
        ease: 'power3.out',
        stagger: 0.06,
        clearProps: 'transform,opacity',
      })
    }, ref)
    return () => ctx.revert()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
  return ref
}

/** Número que cuenta hasta su valor. */
export function CountUp({ value, format }: { value: number; format: (n: number) => string }) {
  const el = useRef<HTMLSpanElement>(null)
  const last = useRef(0)
  useEffect(() => {
    if (!el.current) return
    if (reduced()) { el.current.textContent = format(value); last.current = value; return }
    const o = { n: last.current }
    const t = gsap.to(o, {
      n: value, duration: 1.1, ease: 'power3.out',
      onUpdate: () => { if (el.current) el.current.textContent = format(Math.round(o.n)) },
    })
    last.current = value
    return () => { t.kill() }
  }, [value, format])
  return <span ref={el}>{format(0)}</span>
}

/** Hoja inferior (bottom sheet): se monta en <body>, atrapa el foco y lo devuelve al cerrar. */
let sheetSeq = 0
export function Sheet({ open, onClose, title, children, footer }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode }) {
  const wrap = useRef<HTMLDivElement>(null)
  const id = useRef(`sheet-${++sheetSeq}`)
  const close = useRef(onClose)
  close.current = onClose
  // Se queda montada mientras anima la salida
  const [shown, setShown] = useState(open)
  useLayoutEffect(() => {
    if (open) { setShown(true); return }
    if (!shown || !wrap.current) return
    if (reduced()) { setShown(false); return }
    const panel = wrap.current.querySelector('.sheet')
    const bg = wrap.current.querySelector('.sheet-bg')
    const desk = matchMedia('(min-width: 760px)').matches
    gsap.to(bg, { opacity: 0, duration: 0.2, ease: 'power1.in' })
    const t = gsap.to(panel, desk ? { opacity: 0, scale: 0.97, duration: 0.16, ease: 'power2.in' } : { yPercent: 100, duration: 0.26, ease: 'power3.in', onComplete: () => setShown(false) })
    if (desk) t.eventCallback('onComplete', () => setShown(false))
    return () => { t.kill() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])
  useLayoutEffect(() => {
    if (!open || !wrap.current) return
    const panel = wrap.current.querySelector('.sheet')
    const bg = wrap.current.querySelector('.sheet-bg')
    if (reduced()) return
    gsap.fromTo(bg, { opacity: 0 }, { opacity: 1, duration: 0.2, ease: 'power1.out' })
    if (matchMedia('(min-width: 760px)').matches) gsap.fromTo(panel, { opacity: 0, scale: 0.97 }, { opacity: 1, scale: 1, duration: 0.26, ease: 'power3.out' })
    else gsap.fromTo(panel, { yPercent: 100 }, { yPercent: 0, duration: 0.4, ease: 'expo.out' })
  }, [open, shown])
  useEffect(() => {
    if (!open) return
    const prev = document.activeElement as HTMLElement | null
    const root = document.getElementById('root')
    root?.setAttribute('inert', '')
    document.body.style.overflow = 'hidden'
    const panel = wrap.current?.querySelector<HTMLElement>('.sheet')
    // En pantallas táctiles el foco va al título: así no se abre el teclado y tapa la hoja
    const touch = matchMedia('(pointer: coarse)').matches
    const first = touch ? panel?.querySelector<HTMLElement>('.sheet-head h3') : panel?.querySelector<HTMLElement>('input, select, button:not(.sheet-close)') ?? panel?.querySelector<HTMLElement>('button')
    first?.focus({ preventScroll: true })
    const onKey = (e: KeyboardEvent) => {
      // Un Escape que ya usó otro control (editor interno, select abierto) no cierra la hoja
      if (e.key !== 'Escape' || e.defaultPrevented || (e.target as HTMLElement)?.tagName === 'SELECT') return
      close.current()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      root?.removeAttribute('inert')
      document.body.style.overflow = ''
      // Si el botón que abrió la hoja ya no existe (se cobró, se borró), el foco va al título de la vista
      if (prev?.isConnected) prev.focus({ preventScroll: true })
      else document.querySelector<HTMLElement>('.view h1, .view h2, main')?.focus?.({ preventScroll: true })
    }
  }, [open])
  if (!open && !shown) return null
  return createPortal(
    <div ref={wrap} className="sheet-wrap" role="dialog" aria-modal="true" aria-labelledby={id.current} style={open ? undefined : { pointerEvents: 'none' }}>
      <div className="sheet-bg" onClick={onClose} aria-hidden />
      <div className="sheet">
        <div className="sheet-grip" aria-hidden />
        <div className="sheet-head">
          <h3 id={id.current} tabIndex={-1}>{title}</h3>
          <button className="icon-btn sheet-close" onClick={onClose} aria-label="Cerrar"><X size={20} /></button>
        </div>
        <div className="sheet-body">{children}</div>
        {footer && <div className="sheet-foot">{footer}</div>}
      </div>
    </div>,
    document.body,
  )
}

/** Anillo de progreso de pagos (n de 4). */
export function Ring({ n, total = 4, size = 56 }: { n: number; total?: number; size?: number }) {
  const r = size / 2 - 5
  const c = 2 * Math.PI * r
  const done = n >= total
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className={`ring ${done ? 'done' : ''}`} aria-label={`${n} de ${total} pagaron`}>
      <circle cx={size / 2} cy={size / 2} r={r} className="ring-track" />
      <circle
        cx={size / 2} cy={size / 2} r={r} className="ring-fill"
        strokeDasharray={c} strokeDashoffset={c * (1 - n / total)}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
      />
      <text x="50%" y="50%" dominantBaseline="central" textAnchor="middle" className="ring-text">{n}/{total}</text>
    </svg>
  )
}

export const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((s) => s[0]?.toUpperCase()).join('')

export const waLink = (phone: string, text: string) =>
  `https://wa.me/549${normPhone(phone) ?? phone.replace(/\D/g, '')}?text=${encodeURIComponent(text)}`

/** Campo de plata: acepta "45.000" o "45000" y siempre muestra los miles. */
export function MoneyInput({ value, onChange, ...rest }: { value: number | ''; onChange: (n: number | '') => void } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'>) {
  return (
    <span className="money-input">
      <span aria-hidden>$</span>
      <input {...rest} type="text" inputMode="numeric" autoComplete="off" value={value === '' ? '' : value.toLocaleString('es-AR')}
        onChange={(e) => { const d = e.target.value.replace(/\D/g, '').slice(0, 9); onChange(d ? Number(d) : '') }} />
    </span>
  )
}
