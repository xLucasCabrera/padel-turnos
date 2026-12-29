import { useLayoutEffect, useRef, type MouseEvent, type ReactNode } from 'react'
import { ArrowRight, ChevronRight } from 'lucide-react'
import remate from '../assets/foto-remate.webp'
import amigos from '../assets/pagar-amigos.webp'
import pesas from '../assets/gimnasio-pesas.webp'
import cafe from '../assets/confiteria.webp'
import noche from '../assets/panel-semana.webp'
import { CLASSES, COURTS, addDays, classPrice, fromIso, iso, money, share, useStore } from '../store'
import type { View } from '../App'
import { ClubContact } from '../views/Club'
import { freeBoard, myTurn } from '../views/Home'
import { SLOTS, closedFor, leftAt, slotStart, slotText, useGym, type Gym } from './gym'
import { useBar } from './bar'
import { today, useNow } from './persist'
import { dayLabel, plural } from './bits'
import { Meter } from './Cierre'
import { useNexo } from './linea'

/** El próximo turno del gimnasio con lugar, de hoy en adelante. */
function nextGym(g: Gym, now: Date) {
  for (let d = 0; d < 14; d++) {
    const date = iso(addDays(fromIso(today(now)), d))
    for (const slot of SLOTS) if (slotStart(date, slot) > now && !closedFor(g, date, slot)) {
      const left = leftAt(g, date, slot)
      if (left > 0) return { when: `${dayLabel(date)} de ${slotText(slot)}`, left }
    }
  }
}

/** Punto por donde pasa la línea lima (ver linea.ts), en % de la caja que lo contiene. */
const Paso = ({ x, y }: { x: number; y: number }) => <i data-paso aria-hidden style={{ left: `${x}%`, top: `${y}%` }} />

/* ───────── LANDING ─────────
 * Cada bloque hace una sola cosa (Lucas, 29/12): portada = ganas de venir; pádel = verte jugando; gimnasio = sacar la duda
 * de si hay lugar; confitería = quedarse un rato más; cierre = saber dónde y cuándo. Lo demás vive en la página de cada lugar. */
export default function Inicio({ go }: { go: (v: View, ref?: string) => void }) {
  const store = useStore(), g = useGym(), bar = useBar(), now = useNow()
  const root = useRef<HTMLDivElement>(null)
  useNexo(root)
  const mine = myTurn(store)
  const free = freeBoard(store.bookings, store.singles).filter((s) => s.courtId)
  const wd = now.getDay(), soon = [...free].sort((a, b) => ((a.wd - wd + 6) % 7) - ((b.wd - wd + 6) % 7)).slice(0, 3)
  const gym = nextGym(g, now)
  const carta = ['cafe', 'tost', 'cerv'].map((id) => bar.products.find((p) => p.id === id && p.on)).filter((p) => !!p)
  const menu = carta.length === 3 ? carta : bar.products.filter((p) => p.on).slice(0, 3)

  useLayoutEffect(() => { const id = requestAnimationFrame(() => root.current?.classList.add('is-in')); return () => cancelAnimationFrame(id) }, [])

  const link = (v: View, ref?: string) => ({
    href: `#${ref ? `${v}-${ref}` : v === 'home' ? 'canchas' : v}`,
    onClick: (e: MouseEvent) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); go(v, ref) },
  })
  const Ir = ({ to, line, children }: { to: View; line?: boolean; children: ReactNode }) =>
    <a className={`nx-cta${line ? ' is-line' : ''}`} {...link(to)}><span>{children}</span><ArrowRight size={22} aria-hidden /></a>

  return (
    <div ref={root} className="nx ld">
      <svg className="ld-linea" aria-hidden><path /><circle r="7" /></svg>

      <section className="ld-hero">
        <div className="ld-foto"><img src={remate} alt="" width={780} height={978} {...{ fetchpriority: 'high' }} decoding="async" /><Paso x={43.9} y={9.5} /></div>
        <div className="ld-t">
          <h1><span>Nos</span> <span>vemos</span> <span className="ld-en">en <b>Nexo 46</b></span></h1>
          <p>Pádel, gimnasio y confitería.</p>
          {mine && <a className={`r22-mine ${mine.late ? 'is-late' : ''}`} {...link('pay', mine.code)}><span><b>{mine.group}</b> · {mine.when} · <em>{mine.st}</em></span><ChevronRight size={18} aria-hidden /></a>}
          <div className="ld-dos"><Ir to="home">Quiero jugar</Ir><Ir to="gimnasio" line>Quiero entrenar</Ir></div>
        </div>
        <Paso x={97.6} y={64} />
      </section>

      <section className="ld-padel">
        <div className="ld-foto"><img src={amigos} alt="Cuatro amigos se ríen y juntan las palas en la cancha" width={640} height={464} loading="lazy" decoding="async" /></div>
        <div className="ld-t">
          <h2>Armá el partido.</h2>
          <p>{COURTS.length} canchas de pádel. Partidos de una hora y media, {money(share(store.settings))} cada uno.</p>
          {soon.length > 0 && <div className="ld-libres"><h3>Libres para tu grupo, todas las semanas</h3><ul>{soon.map((s) => (
            <li key={s.wd}><a {...link('book', `${s.courtId}-${s.wd}-${s.time.replace(':', '')}`)}><span>{s.day.charAt(0) + s.day.slice(1).toLowerCase()}</span><b>{s.time}</b></a></li>))}</ul></div>}
          <Ir to="home">Ver las canchas</Ir>
          {CLASSES.length > 0 && <a className="ld-mas" {...link('clases')}><span><b>¿Nunca jugaste?</b> Clases con profe, {money(classPrice(store.settings))}</span><ChevronRight size={20} aria-hidden /></a>}
        </div>
      </section>

      <section className="ld-gym">
        <Paso x={97.6} y={-5.5} /><span className="ld-cel"><Paso x={2.3} y={2} /><Paso x={2.3} y={38} /></span><span className="ld-compu"><Paso x={51} y={9} /><Paso x={51} y={36} /></span>
        <div className="ld-foto"><img src={pesas} alt="Un hombre levanta una barra con discos" width={1280} height={960} loading="lazy" decoding="async" /><Paso x={72} y={70} /></div>
        <div className="ld-t">
          <h2>Entrená sin hacer fila.</h2>
          <p>Turnos de dos horas para {g.settings.capacity} personas, no más.</p>
          {gym && <div className="ld-lugar"><span>{gym.when}</span><b>{plural(gym.left, 'lugar', 'lugares')}</b><Meter n={g.settings.capacity - gym.left} of={g.settings.capacity} free /></div>}
          <Ir to="gimnasio">Sacar turno</Ir>
        </div>
        <span className="ld-cel"><Paso x={97.6} y={70} /></span>
      </section>

      <section className="ld-bar">
        <Paso x={97.6} y={3} />
        <div className="ld-foto"><div><img src={cafe} alt="Un café y una medialuna sobre la barra" width={1280} height={960} loading="lazy" decoding="async" /><Paso x={64} y={57} /></div></div>
        <div className="ld-t">
          <h2>El tercer tiempo.</h2>
          <p>Después de jugar o entrenar, quedate a tomar algo.</p>
          <ul>{menu.map((p) => <li key={p.id}><span>{p.name}</span><b>{money(p.price)}</b></li>)}</ul>
          <a className="ld-mas" {...link('confiteria')}><b>Ver la carta</b><ChevronRight size={20} aria-hidden /></a>
        </div>
      </section>

      <section className="ld-fin">
        <Paso x={2.3} y={62} />
        <img src={noche} alt="" width={820} height={461} loading="lazy" decoding="async" />
        <div className="ld-t">
          <h2>Estamos acá.</h2>
          <ClubContact text="Hola, tengo una consulta sobre Nexo 46." />
        </div>
      </section>
    </div>
  )
}
