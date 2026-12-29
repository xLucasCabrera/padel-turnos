import { useMemo, useState } from 'react'
import { ArrowRight } from 'lucide-react'
import remate from '../assets/foto-remate.webp'
import canchas from '../assets/panel-semana.webp'
import fotoGym from '../assets/gimnasio.webp'
import fotoBar from '../assets/confiteria.webp'
import { COURTS, addDays, fromIso, iso, money, share, useStore } from '../store'
import { freeBoard } from '../views/Home'
import { ClubContact } from '../views/Club'
import type { View } from '../App'
import { SLOTS, closedFor, leftAt, slotStart, slotText, useGym, type Gym } from './gym'
import { useBar } from './bar'
import { today, useNow } from './persist'
import { dayLabel, plural } from './bits'

/** El próximo turno del gimnasio con lugar (hoy o en los días que siguen). */
export function nextGym(g: Gym, now: Date) {
  for (let d = 0; d < 14; d++) {
    const date = iso(addDays(fromIso(today(now)), d))
    const slot = SLOTS.find((s) => slotStart(date, s) > now && !closedFor(g, date, s) && leftAt(g, date, s) > 0)
    if (slot) return { date, slot, left: leftAt(g, date, slot) }
  }
  return null
}

type Door = { view: View; name: string; line: string; live: string; foto: string; cta: string }
export type Portada = 'a' | 'b' | 'c'
const PORTADAS: { id: Portada; name: string }[] = [{ id: 'a', name: 'Cortes' }, { id: 'b', name: 'Afiche' }, { id: 'c', name: 'Tablero' }]
const asked = new URLSearchParams(location.search).get('portada') as Portada | null
/** Mientras Lucas elige: la barrita de versiones sale solo con ?portada= en la dirección o en la demo para elegir. */
const CHOOSING = !!asked || import.meta.env.VITE_ELEGIR === '1'

export default function Inicio({ go }: { go: (v: View, ref?: string) => void }) {
  const s = useStore(), g = useGym(), b = useBar(), now = useNow()
  const [kind, setKind] = useState<Portada>(PORTADAS.some((p) => p.id === asked) ? asked! : 'a')
  const free = useMemo(() => freeBoard(s.bookings, s.singles), [s.bookings, s.singles])
  const gy = nextGym(g, now)
  const cafe = b.products.filter((p) => p.on && p.price > 0).sort((x, y) => x.price - y.price)[0]
  const slot = free[0]
  const doors: Door[] = [
    { view: 'home', name: 'Canchas', line: `${COURTS.length} canchas de pádel, ${money(share(s.settings))} por jugador`, live: slot ? `Turno fijo libre: ${slot.day.toLowerCase()} ${slot.time}` : 'Turnos fijos', foto: remate, cta: 'Reservar cancha' },
    { view: 'gimnasio', name: 'Gimnasio', line: `Turnos de 2 horas, ${g.settings.capacity} personas como máximo`, live: gy ? `${plural(gy.left, 'lugar', 'lugares')} ${dayLabel(gy.date).toLowerCase()} de ${slotText(gy.slot)}` : 'Sin lugares por ahora', foto: fotoGym, cta: 'Sacar turno' },
    { view: 'confiteria', name: 'Confitería', line: 'La carta con precios. Se pide en la barra', live: cafe ? `Desde ${money(cafe.price)}` : 'Ver la carta', foto: fotoBar, cta: 'Ver la carta' },
  ]
  const link = (d: Door) => ({ href: `#${d.view === 'home' ? 'canchas' : d.view}`, onClick: (e: React.MouseEvent) => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); go(d.view) } })

  return (
    <div className={`nx nx-inicio nx-p-${kind}`} key={kind}>
      {CHOOSING && (
        <div className="nx-choose" role="group" aria-label="Versión de la portada">
          {PORTADAS.map((p) => <button key={p.id} type="button" aria-pressed={kind === p.id} onClick={() => { setKind(p.id); scrollTo(0, 0) }}><b>{p.id.toUpperCase()}</b> {p.name}</button>)}
        </div>
      )}
      {kind === 'a' && (
        <section className="nxa" aria-label="Nexo 46">
          <h1 className="nx-sr">Nexo 46: canchas de pádel, gimnasio y confitería</h1>
          {doors.map((d, i) => (
            <a key={d.view} className={`nxa-d nxa-${i + 1}`} {...link(d)}>
              <span className="nxa-ph" aria-hidden><img src={d.foto} alt="" {...(i === 0 ? { fetchpriority: 'high' } : {})} /></span>
              <span className="nxa-t">
                <em className="nx-live">{d.live}</em>
                <strong>{d.name}</strong>
                <small>{d.line}</small>
              </span>
              <span className="nxa-go" aria-hidden><ArrowRight size={26} /></span>
            </a>
          ))}
        </section>
      )}

      {kind === 'b' && (
        <section className="nxb">
          <div className="nxb-ph" aria-hidden><img src={remate} alt="" /></div>
          <h1><span>Jugá.</span><span>Entrená.</span><span className="nxb-band"><span>Quedate.</span></span></h1>
          <nav aria-label="Qué hay en Nexo 46">
            {doors.map((d) => (
              <a key={d.view} className="nxb-d" {...link(d)}>
                <img src={d.view === 'home' ? canchas : d.foto} alt="" />
                <span><strong>{d.name}</strong><em className="nx-live">{d.live}</em></span>
                <ArrowRight size={24} aria-hidden />
              </a>
            ))}
          </nav>
        </section>
      )}

      {kind === 'c' && (
        <section className="nxc">
          <h1>Ahora en Nexo 46</h1>
          <article className="nxc-d nxc-1">
            <img src={canchas} alt="" />
            <div className="nxc-h"><h2>Canchas</h2><p>{doors[0].line}</p></div>
            <p className="nx-live">Turnos fijos libres</p>
            <ul aria-label="Horarios libres para turno fijo">
              {free.slice(0, 3).map((f) => <li key={`${f.wd}${f.time}`}><button type="button" onClick={() => go('book', f.courtId ? `${f.courtId}-${f.wd}-${f.time.replace(':', '')}` : undefined)}><small>{f.day.slice(0, 3)}</small><b>{f.time}</b><small>{f.court}</small></button></li>)}
            </ul>
            <a className="nx-cta" {...link(doors[0])}><span>{doors[0].cta}</span><ArrowRight size={22} aria-hidden /></a>
          </article>
          <article className="nxc-d nxc-2">
            <img src={fotoGym} alt="" />
            <div className="nxc-h"><h2>Gimnasio</h2><p>{gy ? `${dayLabel(gy.date)} de ${slotText(gy.slot)}` : 'Sin lugares por ahora'}</p></div>
            {gy && <div className="nxc-n"><b>{gy.left}</b><span>{gy.left === 1 ? 'lugar libre' : 'lugares libres'}<Meter free n={g.settings.capacity - gy.left} of={g.settings.capacity} /></span></div>}
            <a className="nx-cta is-line" {...link(doors[1])}><span>{doors[1].cta}</span><ArrowRight size={22} aria-hidden /></a>
          </article>
          <article className="nxc-d nxc-3">
            <img src={fotoBar} alt="" />
            <div className="nxc-h"><h2>Confitería</h2><p>Se pide en la barra</p></div>
            <ul className="nxc-m">{b.products.filter((p) => p.on).slice(0, 3).map((p) => <li key={p.id}><span>{p.name}</span><b>{money(p.price)}</b></li>)}</ul>
            <a className="nx-cta is-line" {...link(doors[2])}><span>{doors[2].cta}</span><ArrowRight size={22} aria-hidden /></a>
          </article>
        </section>
      )}

      <footer className="nx-foot"><ClubContact text="Hola, tengo una consulta sobre Nexo 46." /></footer>
    </div>
  )
}

/** Un lugar por raya. En el panel el lima es lo ocupado; con `free` (lo que ve la gente), lo libre. */
export function Meter({ n, of, free }: { n: number; of: number; free?: boolean }) {
  return <i className={`nx-meter${free ? ' is-free' : ''}`} aria-hidden>{Array.from({ length: of }, (_, i) => <i key={i} className={i < n ? 'on' : ''} />)}</i>
}
