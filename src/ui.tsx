import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'
import gsap from 'gsap'
import { X } from 'lucide-react'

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

/** Hoja inferior (bottom sheet) con animación de entrada/salida. */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const wrap = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (!open || !wrap.current) return
    const panel = wrap.current.querySelector('.sheet')
    const bg = wrap.current.querySelector('.sheet-bg')
    if (reduced()) return
    gsap.fromTo(bg, { opacity: 0 }, { opacity: 1, duration: 0.25, ease: 'power1.out' })
    gsap.fromTo(panel, { yPercent: 100 }, { yPercent: 0, duration: 0.5, ease: 'expo.out' })
  }, [open])
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = '' }
  }, [open, onClose])
  if (!open) return null
  return (
    <div ref={wrap} className="sheet-wrap" role="dialog" aria-modal="true" aria-label={title}>
      <div className="sheet-bg" onClick={onClose} />
      <div className="sheet">
        <div className="sheet-grip" />
        <div className="sheet-head">
          <h3>{title}</h3>
          <button className="icon-btn" onClick={onClose} aria-label="Cerrar"><X size={20} /></button>
        </div>
        <div className="sheet-body">{children}</div>
      </div>
    </div>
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
  `https://wa.me/549${phone.replace(/\D/g, '')}?text=${encodeURIComponent(text)}`
