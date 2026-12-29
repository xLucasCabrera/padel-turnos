import { useMemo, useState, type ReactNode, type TouchEvent } from 'react'
import { ArrowRight } from 'lucide-react'
import remate from '../assets/foto-remate.webp'
import fotoPesas from '../assets/gimnasio-pesas.webp'
import fotoGym from '../assets/gimnasio.webp'
import fotoBar from '../assets/confiteria.webp'
import amigos from '../assets/pagar-amigos.webp'
import { COURTS, addDays, fromIso, iso, money, useStore } from '../store'
import { freeBoard } from '../views/Home'
import type { View } from '../App'
import { SLOTS, closedFor, leftAt, slotStart, slotText, useGym, type Gym } from './gym'
import { useBar } from './bar'
import { today, useNow } from './persist'
import { dayLabel, plural } from './bits'
import { Cierre } from './Cierre'
import { poly, useAbrir, type Pt } from './abrir'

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
const NAMES: Record<Place, string> = { home: 'Canchas', gimnasio: 'Gimnasio', confiteria: 'Confitería' }
type Go = (v: View, ref?: string) => void
type Live = { to: Place; sub?: string; book?: boolean; big: string; small: string }
type X = { go: Go; live: Record<Place, Live> }

export type Portada = '1' | '2' | '3' | '4'
const PORTADAS: { id: Portada; name: string }[] = [{ id: '1', name: 'Tres picos' }, { id: '2', name: 'Cumbre' }, { id: '3', name: 'Noche' }, { id: '4', name: 'Capas' }]
const asked = new URLSearchParams(location.search).get('portada') as Portada | null
/** Mientras Lucas elige: la barra de versiones sale solo con ?portada= en la dirección o en la demo para elegir. */
const CHOOSING = !!asked || import.meta.env.VITE_ELEGIR === '1'
let chosen: Portada = PORTADAS.some((p) => p.id === asked) ? asked! : '1' // al volver de una sección sigue la misma

export default function Inicio({ go }: { go: Go }) {
  const s = useStore(), g = useGym(), b = useBar(), now = useNow()
  const [kind, setKind] = useState(chosen)
  const free = useMemo(() => freeBoard(s.bookings, s.singles)[0], [s.bookings, s.singles])
  const gym = nextGym(g, now)
  const cafe = b.products.find((p) => p.on && p.price > 0)
  const live: X['live'] = {
    home: free ? { to: 'home', book: true, sub: free.courtId ? `${free.courtId}-${free.wd}-${free.time.replace(':', '')}` : undefined, big: `${cap(free.day)} ${free.time}`, small: `${free.court} libre como turno fijo` }
      : { to: 'home', big: `${COURTS.length} canchas`, small: 'De pádel, con luz de noche' },
    gimnasio: { to: 'gimnasio', big: gym ? `${gym.day} de ${slotText(gym.slot)}` : 'De 8 a 22', small: gym ? `${plural(gym.left, 'lugar', 'lugares')} en el gimnasio` : 'Sin lugares en el gimnasio por ahora' },
    confiteria: { to: 'confiteria', big: cafe ? `${cafe.name} ${money(cafe.price)}` : 'La carta', small: 'Lo pedís en la barra' },
  }
  const x: X = { go, live }
  return (
    <div className={`nx nx-inicio${CHOOSING ? ' is-choosing' : ''}`} key={kind}>
      {CHOOSING && <div className="nx-choose" role="group" aria-label="Versión de la portada">{PORTADAS.map((p) => (
        <button key={p.id} type="button" aria-pressed={kind === p.id} onClick={() => { chosen = p.id; setKind(p.id); scrollTo(0, 0) }}><b>{p.id}</b> {p.name}</button>))}</div>}
      {kind === '1' ? <Picos {...x} /> : kind === '2' ? <Cumbre {...x} /> : kind === '3' ? <Noche {...x} /> : <Capas {...x} />}
      <Cierre />
    </div>
  )
}

const cap = (d: string) => d.charAt(0).toUpperCase() + d.slice(1).toLowerCase()
function Go({ to, go, sub, className, children }: { to: keyof typeof HASH; go: Go; sub?: string; className?: string; children: ReactNode }) {
  return <a className={className} href={`#${HASH[to]}${sub ? `-${sub}` : ''}`} onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); go(to, sub) }}>{children}</a>
}
const Cta = ({ to, go, children }: { to: keyof typeof HASH; go: Go; children: ReactNode }) => <Go to={to} go={go} className="nx-cta"><span>{children}</span><ArrowRight size={22} aria-hidden /></Go>

/** Qué hay ahora: una línea por lugar. En papel lleva la foto al costado. */
function Ahora({ go, live, claro }: X & { claro?: boolean }) {
  const fotos = { home: remate, gimnasio: fotoPesas, confiteria: fotoBar }
  return <section className={`nxh${claro ? ' is-claro' : ''}`}><div>
    <h2>Ahora en Nexo</h2>
    <ul>{(['home', 'gimnasio', 'confiteria'] as const).map((k) => live[k]).map((l) => (
      <li key={l.to}><Go to={l.book ? 'book' : l.to} go={go} sub={l.sub}>{claro && <img src={fotos[l.to]} alt="" loading="lazy" className={`is-${l.to}`} />}<strong>{l.big}</strong><span>{l.small}</span><ArrowRight size={26} aria-hidden /></Go></li>))}</ul>
  </div></section>
}
const Amigos = ({ children }: { children: ReactNode }) => <section className="nxg"><img src={amigos} alt="Cuatro amigos se ríen con las paletas en la mano" loading="lazy" /><p>{children}</p></section>

/* ───────── 1 · Tres picos: cielo de papel, un pico con foto por lugar ───────── */
const PICOS: { to: Place; foto: string; pts: Pt[] }[] = [
  { to: 'gimnasio', foto: fotoPesas, pts: [[0, 62], [8, 51], [12, 54], [20, 40], [25.4, 48], [32.3, 100], [0, 100]] },
  { to: 'home', foto: remate, pts: [[26, 47.5], [33, 27], [37, 30], [50, 3], [60, 21], [64, 18], [74, 45.5], [67.4, 100], [32.9, 100]] },
  { to: 'confiteria', foto: fotoBar, pts: [[74.6, 46], [82, 35], [87, 43], [91, 39], [100, 53], [100, 100], [68, 100]] },
]
const NOTE: Record<Place, string> = { home: `${COURTS.length} de pádel`, gimnasio: 'De 8 a 22', confiteria: 'La carta' }
function Picos(x: X) {
  const abrir = useAbrir(x.go)
  return <>
    <section className="nxk">
      <h1><span>Un club.</span> <span>Tres planes.</span></h1>
      <div className="nxk-m">
        {PICOS.map((p, i) => (
          <a key={p.to} href={`#${HASH[p.to]}`} className={`nxk-p nxk-${i}`} style={{ clipPath: poly(p.pts) }} onClick={(e) => abrir(e, p.to, p.pts, p.foto)}>
            <img src={p.foto} alt="" {...(i === 1 ? { fetchpriority: 'high' } : {})} />
            <span className="nxk-t"><strong>{NAMES[p.to]}</strong><small>{NOTE[p.to]}</small></span>
          </a>
        ))}
        {/* Las caras verdes del logo, sobre el filo izquierdo de cada cumbre */}
        <svg className="nxk-f" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          <path d="M50 3 L37 30 L41.5 27.5 L43 31 L47.5 17 Z" /><path d="M20 40 L12 54 L15 52.6 L16.4 54.5 L18.6 47 Z" /><path d="M82 35 L74.6 46 L77.6 45 L78.8 47 L80.8 41 Z" />
        </svg>
      </div>
      <div className="nxk-go"><Cta to="book" go={x.go}>Reservar cancha</Cta></div>
    </section>
    <Ahora {...x} />
    <Amigos>Vení a jugar. Quedate un rato.</Amigos>
  </>
}

/* ───────── 2 · Cumbre: cielo lima, una sola montaña cortada en tres alturas ───────── */
const NIVELES: { to: Place; foto: string; pts: Pt[] }[] = [
  { to: 'home', foto: remate, pts: [[53, 0], [66, 17], [70, 14.5], [90, 45], [78, 49.5], [64, 44], [48, 50], [33, 45.5], [12, 48.5], [32, 20], [37, 22.5]] },
  { to: 'gimnasio', foto: fotoGym, pts: [[11.4, 49.4], [33, 46.4], [48, 50.9], [64, 44.9], [78, 50.4], [90.4, 45.9], [100, 60], [100, 73], [84, 76.5], [68, 71.5], [50, 77], [30, 72], [14, 76], [0, 72.5], [0, 65]] },
  { to: 'confiteria', foto: fotoBar, pts: [[0, 73.4], [14, 76.9], [30, 72.9], [50, 77.9], [68, 72.4], [84, 77.4], [100, 73.9], [100, 100], [0, 100]] },
]
function Cumbre(x: X) {
  const abrir = useAbrir(x.go)
  return <>
    <section className="nxu">
      <h1>Todo en un mismo lugar</h1>
      <div className="nxu-m">
        {NIVELES.map((p, i) => (
          <a key={p.to} href={`#${HASH[p.to]}`} className={`nxk-p nxu-p nxu-${i}`} style={{ clipPath: poly(p.pts) }} onClick={(e) => abrir(e, p.to, p.pts, p.foto)}>
            <img src={p.foto} alt="" {...(i ? {} : { fetchpriority: 'high' })} /><span className="nxu-t"><strong>{NAMES[p.to]}</strong><small>{NOTE[p.to]}</small></span>
          </a>
        ))}
      </div>
      <div className="nxk-go"><Cta to="book" go={x.go}>Reservar cancha</Cta></div>
    </section>
    <Ahora {...x} />
  </>
}

/* ───────── 3 · Noche: la montaña es una ventana, y la pelota es la luna ───────── */
const VENTANA: Pt[] = [[0, 46], [9, 35], [13, 38], [22, 22], [31, 36], [35, 32], [52, 4], [62, 20], [66, 17], [75, 34], [83, 24], [90, 36], [94, 33], [100, 42], [100, 100], [0, 100]]
const PLANES: { to: Place; foto: string; title: string; cta: string; moon: Pt }[] = [
  { to: 'gimnasio', foto: fotoPesas, title: 'Hoy entreno.', cta: 'Sacar turno', moon: [14, 12] },
  { to: 'home', foto: remate, title: 'Hoy juego.', cta: 'Reservar cancha', moon: [69, 4] },
  { to: 'confiteria', foto: fotoBar, title: 'Hoy me quedo.', cta: 'Ver la carta', moon: [91, 16] },
]
function Noche(x: X) {
  const abrir = useAbrir(x.go)
  const [at, setAt] = useState(1), [from, setFrom] = useState(0)
  const p = PLANES[at], l = x.live[p.to]
  const swipe = { onTouchStart: (e: TouchEvent) => setFrom(e.touches[0].clientX), onTouchEnd: (e: TouchEvent) => { const d = e.changedTouches[0].clientX - from; if (Math.abs(d) > 45) setAt((n) => Math.min(2, Math.max(0, n + (d < 0 ? 1 : -1)))) } }
  return <>
    <section className="nxn">
      <h1 aria-live="polite" key={at}>{p.title}</h1>
      <div className="nxn-m" {...swipe}>
        <i className="nxn-luna" aria-hidden style={{ left: `${p.moon[0]}%`, top: `${p.moon[1]}%` }} />
        <a href={`#${HASH[p.to]}`} aria-label={`Entrar a ${NAMES[p.to]}`} className="nxk-p nxn-v" style={{ clipPath: poly(VENTANA) }} onClick={(e) => abrir(e, p.to, VENTANA, p.foto)}>
          {PLANES.map((q, i) => <img key={q.to} src={q.foto} alt="" className={`is-${q.to}${i === at ? ' is-on' : ''}`} />)}
        </a>
        <svg className="nxk-f nxn-l" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden><path d={`M${VENTANA.slice(0, 14).map((q) => q.join(' ')).join(' L')}`} /></svg>
      </div>
      <div className="nxn-b">
        <div className="nxn-tabs" role="group" aria-label="Elegí tu plan">{PLANES.map((q, i) => <button key={q.to} type="button" aria-pressed={i === at} onClick={() => setAt(i)}>{NAMES[q.to]}</button>)}</div>
        <p><strong>{l.big}</strong><span>{l.small}</span></p>
        <Cta to={p.to === 'home' ? 'book' : p.to} go={x.go}>{p.cta}</Cta>
      </div>
    </section>
    <Amigos>El mejor plan es entre amigos.</Amigos>
  </>
}

/* ───────── 4 · Capas: un afiche dibujado con los colores del logo, sin fotos arriba ───────── */
const CAPAS: { to: Place; pts: Pt[]; face: string }[] = [
  { to: 'home', pts: [[0, 40], [16, 20], [22, 25], [42, 0], [56, 19], [62, 14], [80, 34], [88, 28], [100, 40], [100, 100], [0, 100]], face: 'M42 0 L22 25 L30 22 L33 27 L39 14 Z' },
  { to: 'gimnasio', pts: [[0, 22], [10, 12], [18, 20], [34, 10], [50, 28], [58, 22], [78, 0], [92, 17], [100, 11], [100, 100], [0, 100]], face: 'M78 0 L58 22 L66 19 L69 24 L75 12 Z' },
  { to: 'confiteria', pts: [[0, 8], [12, 0], [30, 22], [38, 16], [54, 27], [74, 12], [84, 20], [100, 6], [100, 100], [0, 100]], face: 'M74 12 L54 27 L61 25 L64 29 L71 20 Z' },
]
const DATO: Record<Place, (l: Live) => string> = {
  home: (l) => (l.book ? `Turno fijo libre: ${l.big.toLowerCase()}` : l.big), gimnasio: (l) => `Turnos de 2 horas: ${l.big.toLowerCase()}`, confiteria: (l) => l.big,
}
function Capas(x: X) {
  const abrir = useAbrir(x.go)
  return <>
    <section className="nxl">
      <h1>¿Qué plan tenés hoy?</h1><i className="nxl-sol" aria-hidden />
      <div className="nxl-m">{CAPAS.map((c, i) => (
        <a key={c.to} href={`#${HASH[c.to]}`} className={`nxl-c nxl-${i}`} onClick={(e) => abrir(e, c.to, c.pts)}>
          <span className="nxl-s" style={{ clipPath: poly(c.pts) }}><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden><path d={c.face} /></svg></span>
          <span className="nxl-t"><strong>{NAMES[c.to]}</strong><small>{DATO[c.to](x.live[c.to])}<ArrowRight size={20} aria-hidden /></small></span>
        </a>))}</div>
    </section>
    <Ahora {...x} claro />
  </>
}
