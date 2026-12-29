import { useMemo, useRef, type MouseEvent, type ReactNode } from 'react'
import { ArrowRight } from 'lucide-react'
import remate from '../assets/foto-remate.webp'
import fotoPesas from '../assets/gimnasio-pesas.webp'
import fotoBar from '../assets/confiteria.webp'
import amigos from '../assets/pagar-amigos.webp'
import { COURTS, addDays, fromIso, iso, money, useStore } from '../store'
import { reduced } from '../ui'
import { freeBoard } from '../views/Home'
import type { View } from '../App'
import { SLOTS, closedFor, leftAt, slotStart, slotText, useGym, type Gym } from './gym'
import { useBar } from './bar'
import { today, useNow } from './persist'
import { dayLabel, plural } from './bits'
import { Cierre } from './Cierre'

/** El próximo turno del gimnasio con lugar, de hoy en adelante. */
export function nextGym(g: Gym, now: Date) {
  for (let d = 0; d < 14; d++) {
    const date = iso(addDays(fromIso(today(now)), d))
    for (const slot of SLOTS) if (slotStart(date, slot) > now && !closedFor(g, date, slot)) {
      const left = leftAt(g, date, slot)
      if (left > 0) return { day: dayLabel(date), slot, left }
    }
  }
}

type Place = 'home' | 'gimnasio' | 'confiteria'
const HASH = { home: 'canchas', gimnasio: 'gimnasio', confiteria: 'confiteria', book: 'book' } as const
/* Las siluetas de los picos, en % del dibujo: las del logo de Nexo 46. Las tres se tocan, separadas por una línea fina. */
type Pt = [number, number]
const PICOS: { to: Place; foto: string; pts: Pt[] }[] = [
  { to: 'gimnasio', foto: fotoPesas, pts: [[0, 62], [8, 51], [12, 54], [20, 40], [25.4, 48], [32.3, 100], [0, 100]] },
  { to: 'home', foto: remate, pts: [[26, 47.5], [33, 27], [37, 30], [50, 3], [60, 21], [64, 18], [74, 45.5], [67.4, 100], [32.9, 100]] },
  { to: 'confiteria', foto: fotoBar, pts: [[74.6, 46], [82, 35], [87, 43], [91, 39], [100, 53], [100, 100], [68, 100]] },
]
const poly = (pts: Pt[], u = '%') => `polygon(${pts.map(([x, y]) => `${x}${u} ${y}${u}`).join(', ')})`

export default function Inicio({ go }: { go: (v: View, ref?: string) => void }) {
  const s = useStore(), g = useGym(), b = useBar(), now = useNow()
  const free = useMemo(() => freeBoard(s.bookings, s.singles)[0], [s.bookings, s.singles])
  const gym = nextGym(g, now)
  const cafe = b.products.find((p) => p.on && p.price > 0)
  const busy = useRef(false)

  /** El pico tocado crece hasta llenar la pantalla y ahí se abre la sección. */
  const open = (e: MouseEvent<HTMLAnchorElement>, i: number) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return
    e.preventDefault()
    if (busy.current) return
    const { to, foto, pts } = PICOS[i]
    if (reduced() || !document.body.animate) return go(to)
    busy.current = true
    const box = e.currentTarget.getBoundingClientRect(), from = e.currentTarget.querySelector('img')!
    const r = from.getBoundingClientRect(), W = innerWidth, H = innerHeight
    const over = document.createElement('div'), img = new Image()
    over.className = 'nxk-over'; over.setAttribute('aria-hidden', 'true'); img.src = foto
    Object.assign(img.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, objectPosition: getComputedStyle(from).objectPosition })
    over.append(img)
    ;(document.querySelector('.nx-inicio') ?? document.body).append(over)
    const px = pts.map(([x, y]): Pt => [box.left + box.width * x / 100, box.top + box.height * y / 100])
    const xs = px.map((p) => p[0]), cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = box.top + box.height * .8
    const big = px.map(([x, y]): Pt => [cx + (x - cx) * 26, cy + (y - cy) * 26])
    const k = Math.max(W / r.width, H / r.height) * 1.02
    const t = { duration: 460, easing: 'cubic-bezier(.6,0,.2,1)', fill: 'forwards' as const }
    img.animate([{ transform: 'none' }, { transform: `translate(${(W - r.width * k) / 2 - r.left}px, ${(H - r.height * k) / 2 - r.top}px) scale(${k})` }], { ...t, duration: 340, easing: 'cubic-bezier(.3,.7,.2,1)' })
    const a = over.animate([{ clipPath: poly(px, 'px') }, { clipPath: poly(big, 'px') }], t)
    const root = document.documentElement
    let done = false
    const enter = () => {
      if (done) return
      done = true
      root.classList.add('nx-monte')
      go(to)
      setTimeout(() => { root.classList.remove('nx-monte'); over.remove(); busy.current = false }, 1200)
    }
    a.onfinish = enter
    setTimeout(enter, 700) // con la pestaña en segundo plano la animación no termina
  }

  const names: Record<Place, [string, string]> = {
    home: ['Canchas', `${COURTS.length} de pádel`], gimnasio: ['Gimnasio', 'De 8 a 22'], confiteria: ['Confitería', 'La carta'],
  }
  return (
    <div className="nx nx-inicio">
      <section className="nxk">
        <h1><span>Pádel, gimnasio</span> <span>y confitería</span></h1>
        <div className="nxk-m">
          {PICOS.map((p, i) => (
            <a key={p.to} href={`#${HASH[p.to]}`} className={`nxk-p nxk-${i}`} style={{ clipPath: poly(p.pts) }} onClick={(e) => open(e, i)}>
              <img src={p.foto} alt="" {...(i === 1 ? { fetchpriority: 'high' } : {})} />
              <span className="nxk-t"><strong>{names[p.to][0]}</strong><small>{names[p.to][1]}</small></span>
            </a>
          ))}
          {/* Las caras verdes del logo, sobre el filo izquierdo de cada cumbre */}
          <svg className="nxk-f" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
            <path d="M50 3 L37 30 L41.5 27.5 L43 31 L47.5 17 Z" /><path d="M20 40 L12 54 L15 52.6 L16.4 54.5 L18.6 47 Z" /><path d="M82 35 L74.6 46 L77.6 45 L78.8 47 L80.8 41 Z" />
          </svg>
        </div>
        <div className="nxk-go"><Go to="book" go={go} className="nx-cta"><span>Reservar cancha</span><ArrowRight size={22} aria-hidden /></Go></div>
      </section>

      <section className="nxh"><div>
        <h2>Ahora en Nexo</h2>
        <ul>
          {free && <li><Go to="book" go={go} sub={free.courtId ? `${free.courtId}-${free.wd}-${free.time.replace(':', '')}` : undefined}>
            <strong>{cap(free.day)} {free.time}</strong><span>{free.court} libre como turno fijo</span><ArrowRight size={26} aria-hidden /></Go></li>}
          <li><Go to="gimnasio" go={go}><strong>{gym ? `${gym.day} de ${slotText(gym.slot)}` : 'De 8 a 22'}</strong><span>{gym ? `${plural(gym.left, 'lugar', 'lugares')} en el gimnasio` : 'Sin lugares en el gimnasio por ahora'}</span><ArrowRight size={26} aria-hidden /></Go></li>
          <li><Go to="confiteria" go={go}><strong>{cafe ? `${cafe.name} ${money(cafe.price)}` : 'La carta'}</strong><span>Lo pedís en la barra</span><ArrowRight size={26} aria-hidden /></Go></li>
        </ul>
      </div></section>

      <section className="nxg"><img src={amigos} alt="Cuatro amigos se ríen con las paletas en la mano" loading="lazy" /><p>Vení a jugar. Quedate un rato.</p></section>
      <Cierre />
    </div>
  )
}

const cap = (d: string) => d.charAt(0).toUpperCase() + d.slice(1).toLowerCase()
function Go({ to, go, sub, className, children }: { to: keyof typeof HASH; go: (v: View, ref?: string) => void; sub?: string; className?: string; children: ReactNode }) {
  return <a className={className} href={`#${HASH[to]}${sub ? `-${sub}` : ''}`} onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); go(to, sub) }}>{children}</a>
}
