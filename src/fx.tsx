import { useEffect, useRef } from 'react'
import gsap from 'gsap'
import { reduced } from './ui'

const GLYPHS = 'ABCDEFGHIJKLMNÑOPQRSTUVWXYZ0123456789:'

/**
 * Marcador de paletas (split-flap) como el de un club o una estación.
 * Cada letra gira y pasa por caracteres al azar antes de caer en la correcta.
 */
export function Flap({ text, size = 'lg', className = '' }: { text: string; size?: 'lg' | 'md' | 'sm'; className?: string }) {
  const root = useRef<HTMLSpanElement>(null)
  const prev = useRef<string>('')
  const chars = text.split('')

  useEffect(() => {
    const el = root.current
    if (!el) return
    const tiles = Array.from(el.querySelectorAll<HTMLSpanElement>('.flap-tile'))
    const first = prev.current === ''
    prev.current = text
    if (reduced()) { tiles.forEach((t, i) => (t.querySelector('b')!.textContent = chars[i])); return }
    const tweens = tiles.map((tile, i) => {
      const b = tile.querySelector('b')!
      const target = chars[i]
      if (target === ' ') { b.textContent = ' '; return null }
      const steps = 4 + Math.floor(Math.random() * 5) + (first ? 3 : 0)
      let n = 0
      return gsap.fromTo(tile, { rotateX: 0 }, {
        rotateX: -90, duration: 0.05, ease: 'power1.in', repeat: steps * 2 - 1, yoyo: true,
        delay: i * 0.035,
        onRepeat() {
          n++
          if (n % 2 === 1) b.textContent = n >= steps * 2 - 1 ? target : GLYPHS[Math.floor(Math.random() * GLYPHS.length)]
        },
        onComplete() { b.textContent = target; gsap.set(tile, { rotateX: 0 }) },
      })
    })
    return () => tweens.forEach((t) => t?.kill())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text])

  return (
    <span ref={root} className={`flap flap-${size} ${className}`} aria-label={text} role="img">
      {chars.map((c, i) => (
        <span key={i} className={`flap-tile ${c === ' ' ? 'gap' : ''}`} aria-hidden>
          <b>{c}</b>
        </span>
      ))}
    </span>
  )
}

/** Colores de jugador como variables CSS: cambian solos con la paleta. */
export const PLAYER_COLORS = ['var(--p1)', 'var(--p2)', 'var(--p3)', 'var(--p4)']

/**
 * La cancha vista desde arriba, dividida en 4 cuartos: uno por jugador.
 * Cada cuarto se "ilumina" cuando ese jugador paga. Es el indicador de pagos.
 */
export function CourtProgress({ paid, names, size = 132 }: { paid: boolean[]; names?: string[]; size?: number }) {
  const ref = useRef<SVGSVGElement>(null)
  const last = useRef<boolean[]>(paid)
  const n = paid.filter(Boolean).length
  const W = size, H = size * 1.7
  const pad = 6
  const qw = (W - pad * 2) / 2, qh = (H - pad * 2) / 2
  const quads = [
    { x: pad, y: pad }, { x: pad + qw, y: pad },
    { x: pad, y: pad + qh }, { x: pad + qw, y: pad + qh },
  ]

  useEffect(() => {
    const svg = ref.current
    if (!svg) return
    paid.forEach((p, i) => {
      if (p && !last.current[i] && !reduced()) {
        const q = svg.querySelector(`[data-q="${i}"]`)
        gsap.fromTo(q, { opacity: 0, scale: 0.6, transformOrigin: '50% 50%' }, { opacity: 1, scale: 1, duration: 0.7, ease: 'elastic.out(1, 0.55)' })
      }
    })
    if (n === 4 && last.current.filter(Boolean).length < 4 && !reduced()) {
      gsap.fromTo(svg, { scale: 1 }, { scale: 1.08, duration: 0.25, yoyo: true, repeat: 1, ease: 'power2.out' })
    }
    last.current = paid
  }, [paid, n])

  return (
    <svg ref={ref} width={W} height={H} viewBox={`0 0 ${W} ${H}`} className={`court-progress ${n === 4 ? 'full' : ''}`} role="img"
      aria-label={`${n} de 4 jugadores pagaron`}>
      <rect x="1" y="1" width={W - 2} height={H - 2} rx="8" className="cp-bg" />
      {quads.map((q, i) => (
        <g key={i}>
          {paid[i] && (
            <rect data-q={i} x={q.x + 2} y={q.y + 2} width={qw - 4} height={qh - 4} rx="4" style={{ fill: PLAYER_COLORS[i] }} className="cp-q" />
          )}
          {names && (
            <text x={q.x + qw / 2} y={q.y + qh / 2} textAnchor="middle" dominantBaseline="central" className={`cp-name ${paid[i] ? 'on' : ''}`}>
              {names[i]}
            </text>
          )}
        </g>
      ))}
      {/* líneas de la cancha */}
      <rect x={pad} y={pad} width={W - pad * 2} height={H - pad * 2} className="cp-line" />
      <line x1={pad} y1={H / 2} x2={W - pad} y2={H / 2} className="cp-net" />
      <line x1={pad} y1={pad + qh * 0.32} x2={W - pad} y2={pad + qh * 0.32} className="cp-line" />
      <line x1={pad} y1={H - pad - qh * 0.32} x2={W - pad} y2={H - pad - qh * 0.32} className="cp-line" />
      <line x1={W / 2} y1={pad + qh * 0.32} x2={W / 2} y2={H - pad - qh * 0.32} className="cp-line" />
    </svg>
  )
}
