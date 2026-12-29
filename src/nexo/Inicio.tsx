import { useMemo, useState, type ReactNode } from 'react'
import { ArrowRight } from 'lucide-react'
import remate from '../assets/foto-remate.webp'
import canchas from '../assets/panel-semana.webp'
import fotoPesas from '../assets/gimnasio-pesas.webp'
import fotoGym from '../assets/gimnasio.webp'
import fotoBar from '../assets/confiteria.webp'
import profe from '../assets/clases-profe.webp'
import logo from '../assets/logo-dark.webp'
import { COURTS, addDays, classPrice, fromIso, iso, money, share, useStore } from '../store'
import { freeBoard } from '../views/Home'
import { ClubContact } from '../views/Club'
import type { View } from '../App'
import { SLOTS, closedFor, leftAt, slotStart, slotText, useGym, type Gym } from './gym'
import { useBar, type Product } from './bar'
import { today, useNow } from './persist'
import { dayLabel, plural } from './bits'

/** Los próximos turnos del gimnasio que todavía no empezaron, de hoy en adelante, con lo que queda en cada uno. */
export function nextGym(g: Gym, now: Date, n: number) {
  const out: Nexo['slots'] = []
  for (let d = 0; d < 14 && out.length < n; d++) {
    const date = iso(addDays(fromIso(today(now)), d))
    for (const slot of SLOTS) if (out.length < n && slotStart(date, slot) > now && !closedFor(g, date, slot)) {
      const left = leftAt(g, date, slot)
      out.push({ id: `${date}${slot}`, day: dayLabel(date), slot, left, note: left ? plural(left, 'lugar', 'lugares') : 'Completo' })
    }
  }
  return out
}

type Free = ReturnType<typeof freeBoard>[number]
type Nexo = {
  free: Free[]; slots: { id: string; day: string; slot: string; left: number; note: string }[]; capacity: number
  menu: Product[]; from: number; court: number; each: number; clase: number; turn: number; month: number
  go: (v: View, ref?: string) => void
}
export type Portada = 'a' | 'b' | 'c'
const PORTADAS: { id: Portada; name: string }[] = [{ id: 'a', name: 'Cortes' }, { id: 'b', name: 'Afiche' }, { id: 'c', name: 'Tablero' }]
const asked = new URLSearchParams(location.search).get('portada') as Portada | null
/** Mientras Lucas elige: la barrita de versiones sale solo con ?portada= en la dirección o en la demo para elegir. */
const CHOOSING = !!asked || import.meta.env.VITE_ELEGIR === '1'

export default function Inicio({ go }: { go: (v: View, ref?: string) => void }) {
  const s = useStore(), g = useGym(), b = useBar(), now = useNow()
  const [kind, setKind] = useState<Portada>(PORTADAS.some((p) => p.id === asked) ? asked! : 'a')
  const free = useMemo(() => freeBoard(s.bookings, s.singles), [s.bookings, s.singles])
  const on = b.products.filter((p) => p.on && p.price > 0)
  // De cada sección un producto, y se sigue por la segunda vuelta: la muestra de la carta no es toda café
  const menu = [0, 1].flatMap((i) => b.cats.map((c) => on.filter((p) => p.cat === c)[i])).filter(Boolean).slice(0, 5)
  const x: Nexo = {
    free, capacity: g.settings.capacity, menu, from: on.length ? Math.min(...on.map((p) => p.price)) : 0, go,
    slots: nextGym(g, now, 5),
    court: s.settings.pricePerSlot, each: share(s.settings), clase: classPrice(s.settings), turn: g.settings.priceTurn, month: g.settings.priceMonth,
  }
  return (
    <div className={`nx nx-inicio nx-p-${kind}`} key={kind}>
      {CHOOSING && (
        <div className="nx-choose" role="group" aria-label="Versión de la portada">
          {PORTADAS.map((p) => <button key={p.id} type="button" aria-pressed={kind === p.id} onClick={() => { setKind(p.id); scrollTo(0, 0) }}><b>{p.id.toUpperCase()}</b> {p.name}</button>)}
        </div>
      )}
      {kind === 'a' ? <Cortes {...x} /> : kind === 'b' ? <Afiche {...x} /> : <Tablero {...x} />}
      <footer className="nx-end">
        <img src={logo} alt="Nexo 46" width={340} height={149} loading="lazy" />
        <ClubContact text="Hola, tengo una consulta sobre Nexo 46." />
      </footer>
    </div>
  )
}

/* ── Piezas que comparten las tres ── */
const HASH = { home: 'canchas', gimnasio: 'gimnasio', confiteria: 'confiteria', clases: 'clases', book: 'book' } as const
function Go({ to, go, className, children }: { to: keyof typeof HASH; go: Nexo['go']; className?: string; children: ReactNode }) {
  return <a className={className} href={`#${HASH[to]}`} onClick={(e) => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); go(to) }}>{children}</a>
}
const Cta = ({ to, go, line, children }: { to: keyof typeof HASH; go: Nexo['go']; line?: boolean; children: ReactNode }) => <Go to={to} go={go} className={`nx-cta${line ? ' is-line' : ''}`}><span>{children}</span><ArrowRight size={22} aria-hidden /></Go>
const low = (d: string) => d.charAt(0) + d.slice(1).toLowerCase()

/** Un horario libre por día para turno fijo: al tocarlo, Reservar abre con ese horario puesto. */
function Libres({ free, go, n }: Pick<Nexo, 'free' | 'go'> & { n: number }) {
  return <ul className="nx-libres" aria-label="Horarios libres para turno fijo">{free.slice(0, n).map((f) => (
    <li key={`${f.wd}${f.time}`}><button type="button" onClick={() => go('book', f.courtId ? `${f.courtId}-${f.wd}-${f.time.replace(':', '')}` : undefined)}><span>{low(f.day)}<small>{f.court}</small></span><b>{f.time}</b></button></li>))}</ul>
}
/** Los próximos turnos: cuánto lugar queda en cada uno. */
function Turnos({ slots, capacity, go }: Pick<Nexo, 'slots' | 'capacity' | 'go'>) {
  return <ul className="nx-tira">{slots.map((s) => (
    <li key={s.id}><Go to="gimnasio" go={go} className={s.left ? '' : 'is-off'}><b><small>{s.day}</small>{slotText(s.slot)}</b><i aria-hidden><i style={{ transform: `scaleX(${s.left / capacity})` }} /></i><small>{s.note}</small></Go></li>))}</ul>
}
const Carta = ({ menu }: Pick<Nexo, 'menu'>) => <ul className="nx-menu">{menu.map((p) => <li key={p.id}><span>{p.name}</span><b>{money(p.price)}</b></li>)}</ul>
function Precios({ court, each, clase, turn, month, from }: Nexo) {
  const rows: [string, [string, number][]][] = [['Canchas', [['Turno de 1 h 30', court], ['Cada uno, si son cuatro', each], ['Clase con profe, por persona', clase]]], ['Gimnasio', [['Un turno de 2 horas', turn], ['El mes', month]]], ['Confitería', [['La carta, desde', from]]]]
  return <section className="nx-precios"><div><h2>Precios</h2>{rows.map(([t, l]) => <div key={t}><h3>{t}</h3><dl>{l.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{money(v)}</dd></div>)}</dl></div>)}</div></section>
}

/* ───────── A · Cortes: las tres puertas, y después cada negocio con su franja diagonal ───────── */
function Cortes(x: Nexo) {
  const { free, slots, capacity, go } = x, open = slots.find((s) => s.left)
  const doors = [
    { to: 'home', name: 'Canchas', live: `Turno fijo libre: ${low(free[0].day).toLowerCase()} ${free[0].time}`, foto: remate },
    { to: 'gimnasio', name: 'Gimnasio', live: open ? `${plural(open.left, 'lugar', 'lugares')} ${open.day.toLowerCase()} de ${slotText(open.slot)}` : 'Sin lugares por ahora', foto: fotoPesas },
    { to: 'confiteria', name: 'Confitería', live: x.from ? `Desde ${money(x.from)}` : 'Ver la carta', foto: fotoBar },
  ] as const
  return <>
    <section className="nxa" aria-label="Nexo 46">
      <h1 className="nx-sr">Nexo 46: canchas de pádel, gimnasio y confitería</h1>
      {doors.map((d, i) => (
        <Go key={d.to} to={d.to} go={go} className={`nxa-d nxa-${i + 1}`}>
          <span className="nxa-ph" aria-hidden><img src={d.foto} alt="" {...(i === 0 ? { fetchpriority: 'high' } : {})} /></span>
          <span className="nxa-t"><em className="nx-live">{d.live}</em><strong>{d.name}</strong></span>
          <span className="nxa-go" aria-hidden><ArrowRight size={26} /></span>
        </Go>
      ))}
    </section>
    <section className="nxs nxs-1">
      <div className="nxs-ph" aria-hidden><img src={canchas} alt="" loading="lazy" /></div>
      <div className="nxs-t"><h2>Tu horario, todas las semanas</h2><p>Reservás una vez y queda para tu grupo. Son {COURTS.length} canchas y cada turno dura 1 h 30.</p>
        <Libres free={free} go={go} n={4} />
        <Cta to="book" go={go}>Reservar turno fijo</Cta><Go to="clases" go={go} className="nx-more">Clases con profe <ArrowRight size={18} aria-hidden /></Go></div>
    </section>
    <section className="nxs nxs-2">
      <div className="nxs-ph" aria-hidden><img src={fotoGym} alt="" loading="lazy" /></div>
      <div className="nxs-t"><h2>Dos horas para entrenar tranquilo</h2><p>Entran {capacity} personas por turno. Estos son los próximos:</p>
        <Turnos slots={slots} capacity={capacity} go={go} />
        <Cta to="gimnasio" go={go} line>Sacar turno</Cta></div>
    </section>
    <section className="nxs nxs-3">
      <div className="nxs-ph" aria-hidden><img src={fotoBar} alt="" loading="lazy" /></div>
      <div className="nxs-t"><h2>Después, algo rico</h2><p>Pedís en la barra.</p><Carta menu={x.menu} />
        <Go to="confiteria" go={go} className="nx-more">Ver toda la carta <ArrowRight size={18} aria-hidden /></Go></div>
    </section>
  </>
}

/* ───────── B · Afiche: un afiche a pantalla completa por negocio, y los precios en papel ───────── */
function Afiche(x: Nexo) {
  const { free, slots, capacity, go } = x, open = slots.find((s) => s.left)
  const posters = [
    { to: 'home', word: 'Jugá.', foto: canchas, line: `${COURTS.length} canchas de pádel con luz de noche.`, facts: [[money(x.each), 'cada uno'], ['1 h 30', 'el turno'], [free[0].time, `libre los ${low(free[0].day).toLowerCase()}`]], cta: 'Ver canchas' },
    { to: 'gimnasio', word: 'Entrená.', foto: fotoPesas, line: 'Turnos de 2 horas, de 8 a 22.', facts: [[String(capacity), 'personas como máximo'], [money(x.turn), 'el turno'], open ? [String(open.left), `${open.left === 1 ? 'lugar' : 'lugares'} ${open.day.toLowerCase()} de ${slotText(open.slot)}`] : ['0', 'lugares por ahora']], cta: 'Sacar turno' },
    { to: 'confiteria', word: 'Quedate.', foto: fotoBar, line: 'Café, algo fresco y para comer.', facts: x.menu.slice(0, 3).map((p) => [money(p.price), p.name.toLowerCase()]), cta: 'Ver la carta' },
  ] as const
  return <>
    <section className="nxb">
      <div className="nxb-ph" aria-hidden><img src={remate} alt="" /></div>
      <h1><span>Jugá.</span><span>Entrená.</span><span className="nxb-band"><span>Quedate.</span></span></h1>
      <p>Pádel, gimnasio y confitería en el mismo lugar.</p>
      <div className="nxb-go"><Cta to="book" go={go}>Reservar cancha</Cta><Go to="gimnasio" go={go} className="nx-more">Turno de gimnasio <ArrowRight size={18} aria-hidden /></Go></div>
    </section>
    {posters.map((p, i) => (
      <section key={p.to} className={`nxp nxp-${i + 1}`}>
        <img src={p.foto} alt="" loading="lazy" />
        <div><h2>{p.word}</h2><p>{p.line}</p>
          <dl>{p.facts.map(([v, k]) => <div key={k}><dd>{v}</dd><dt>{k}</dt></div>)}</dl>
          <Cta to={p.to} go={go} line>{p.cta}</Cta></div>
      </section>
    ))}
    <Precios {...x} />
  </>
}

/* ───────── C · Tablero: se elige y se reserva desde la portada ───────── */
const TABS = [{ id: 'home', name: 'Cancha' }, { id: 'gimnasio', name: 'Gimnasio' }, { id: 'confiteria', name: 'Carta' }] as const
function Tablero(x: Nexo) {
  const [tab, setTab] = useState<typeof TABS[number]['id']>('home')
  const foto = tab === 'home' ? remate : tab === 'gimnasio' ? fotoPesas : fotoBar
  return <>
    <section className="nxc">
      <div className={`nxc-ph is-${tab}`} aria-hidden key={tab}><img src={foto} alt="" /></div>
      <div className="nxc-in">
        <h1>¿Qué hacemos hoy?</h1>
        <div className="nxc-tabs" role="group" aria-label="Qué querés ver">{TABS.map((t) => <button key={t.id} type="button" aria-pressed={tab === t.id} onClick={() => setTab(t.id)}>{t.name}</button>)}</div>
        <div className="nxc-box">
          {tab === 'home' && <><p>Turnos fijos libres. Tocá uno para reservarlo.</p><Libres free={x.free} go={x.go} n={6} /><Cta to="book" go={x.go}>Ver todos los horarios</Cta></>}
          {tab === 'gimnasio' && <><p>Próximos turnos y lugares que quedan.</p><Turnos slots={x.slots} capacity={x.capacity} go={x.go} /><Cta to="gimnasio" go={x.go}>Sacar turno</Cta></>}
          {tab === 'confiteria' && <><p>Se pide en la barra.</p><Carta menu={x.menu} /><Cta to="confiteria" go={x.go}>Ver toda la carta</Cta></>}
        </div>
      </div>
    </section>
    <section className="nxm" aria-label="El lugar">
      <Go to="home" go={x.go}><img src={canchas} alt="" loading="lazy" /><strong>Canchas</strong></Go>
      <Go to="gimnasio" go={x.go}><img src={fotoGym} alt="" loading="lazy" /><strong>Gimnasio</strong></Go>
      <Go to="confiteria" go={x.go}><img src={fotoBar} alt="" loading="lazy" /><strong>Confitería</strong></Go>
      <Go to="clases" go={x.go}><img src={profe} alt="" loading="lazy" /><strong>Clases</strong></Go>
    </section>
    <Precios {...x} />
    <section className="nxq"><h2>Antes de venir</h2>
      <details><summary>¿Qué es un turno fijo?</summary><p>Un día y una hora que quedan para tu grupo todas las semanas. Se paga turno por turno, entero o cada uno su parte.</p></details>
      <details><summary>¿Cómo pago el gimnasio?</summary><p>En la recepción, cuando venís. Puede ser un turno suelto o el mes.</p></details>
      <details><summary>¿Y si no puedo ir al gimnasio?</summary><p>Cancelás tu lugar desde esta web, antes de que empiece el turno, y lo usa otra persona.</p></details>
      <details><summary>¿Hay que reservar en la confitería?</summary><p>No. Mirás la carta y pedís en la barra.</p></details>
    </section>
  </>
}

/** Un lugar por raya. En el panel el lima es lo ocupado; con `free` (lo que ve la gente), lo libre. */
export function Meter({ n, of, free }: { n: number; of: number; free?: boolean }) {
  return <i className={`nx-meter${free ? ' is-free' : ''}`} aria-hidden>{Array.from({ length: of }, (_, i) => <i key={i} className={i < n ? 'on' : ''} />)}</i>
}
