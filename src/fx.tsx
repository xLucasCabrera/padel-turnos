import { useEffect, useLayoutEffect, useRef } from 'react'
import gsap from 'gsap'
import { reduced } from './ui'

const GLYPHS = ' ABCDEFGHIJKLMNOPQRSTUVWXYZÁÉ0123456789:'

/**
 * Marcador de paletas (split-flap) como el de un club o una estación.
 * Cada letra gira y pasa por caracteres al azar antes de caer en la correcta.
 */
export function Flap({ text, size = 'lg', className = '' }: { text: string; size?: 'lg' | 'md' | 'sm'; className?: string }) {
  const root = useRef<HTMLSpanElement>(null)
  const shown = useRef<string[]>([]) // lo que muestra cada ficha de verdad
  const chars = text.split('')

  useLayoutEffect(() => {
    const el = root.current
    if (!el) return
    const tiles = Array.from(el.querySelectorAll<HTMLSpanElement>('.flap-tile'))
    const first = shown.current.length === 0
    const old = first ? chars : shown.current
    shown.current = chars
    if (reduced()) { tiles.forEach((t, i) => (t.querySelector('b')!.textContent = chars[i])); return }
    // Como un cartel de paletas real: cada ficha avanza en orden por el abecedario hasta la letra nueva
    const tweens = tiles.map((tile, i) => {
      const b = tile.querySelector('b')!
      const target = chars[i]
      const from = old[i] ?? ' '
      if (from === target && !first) return null
      b.textContent = from // React ya escribió la letra nueva: vuelve la vieja antes de pintar, y gira hasta la nueva
      let k = GLYPHS.indexOf(from); if (k < 0) k = 0
      const steps = first ? 3 + (i % 3) : 3 + Math.floor(Math.random() * 3)
      let n = 0
      return gsap.fromTo(tile, { rotateX: 0 }, {
        rotateX: -80, duration: 0.06, ease: 'power2.in', repeat: steps * 2 - 1, yoyo: true,
        delay: i * 0.03,
        onRepeat() {
          n++
          if (n % 2 === 1) {
            k = (k + 1) % GLYPHS.length
            b.textContent = n >= steps * 2 - 1 ? target : GLYPHS[k]
          }
        },
        onComplete() { b.textContent = target; gsap.set(tile, { rotateX: 0 }) },
      })
    })
    return () => tweens.forEach((t, i) => { if (!t) return; t.kill(); const b = tiles[i]?.querySelector('b'); if (b) b.textContent = chars[i]; gsap.set(tiles[i], { rotateX: 0 }) })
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
        gsap.fromTo(q, { opacity: 0, scale: 0.8, transformOrigin: '50% 50%' }, { opacity: 1, scale: 1, duration: 0.4, ease: 'expo.out' })
      }
    })
    if (n === 4 && last.current.filter(Boolean).length < 4 && !reduced()) {
      gsap.fromTo(svg, { scale: 1 }, { scale: 1.05, duration: 0.18, yoyo: true, repeat: 1, ease: 'power2.out' })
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
          {/* No pagó: cuarto en rojo (si el lugar tiene jugador) */}
          {!paid[i] && (!names || names[i]) && (
            <rect x={q.x + 2} y={q.y + 2} width={qw - 4} height={qh - 4} rx="4" className="cp-due" />
          )}
          {names && (
            <text x={q.x + qw / 2} y={q.y + qh / 2} textAnchor="middle" dominantBaseline="central" className={`cp-name ${paid[i] ? 'on' : names?.[i] ? 'due' : ''}`}>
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
