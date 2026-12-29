import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { ArrowRight, Check, ChevronRight } from 'lucide-react'
import noche from '../assets/capa-noche.webp'
import jugador from '../assets/capa-jugador.webp'
import aerea from '../assets/cancha-aerea.webp'
import { useStore, share, shareOn, money, classPrice, slotOwner, iso, fmtDay, lateTurns, madeHere, missingParts, startOfWeek, timeOn, slotDate, slotOver, turnDates, turnStatus, CLASSES, COURTS, WEEK_ORDER, WEEKDAYS_LONG, type FixedBooking, type Single } from '../store'
import type { View } from '../App'
import { ClubContact } from './Club'
import { Luces } from '../nexo/Cierre'
import { useEscenas } from '../nexo/escena'
import '../nexo/inicio.css'
import '../nexo/paginas.css'


/** Lo que muestra el marcador: un horario LIBRE para turno fijo por día (primero los de la tarde/noche, que son los más pedidos). */
const WANTED = ['20:00', '18:30', '21:30', '17:00', '09:30', '11:00', '15:30', '08:00', '12:30', '14:00']
// PR6-02 · Libre con la misma regla de Reservar (turno fijo, clase o turno suelto ya vendido ese día y hora): el cartel
// no puede ofrecer un horario que al tocar el botón aparece OCUPADO
export function freeBoard(bookings: FixedBooking[], singles: Single[]) {
  const today = iso(new Date())
  const out: { day: string; time: string; court: string; wd: number; courtId: string }[] = []
  WEEK_ORDER.forEach((wd, n) => {
    // Se va cambiando de horario de un día al otro para que el marcador no repita siempre el mismo
    const order = [...WANTED.slice(n % 3), ...WANTED.slice(0, n % 3)]
    for (const t of order) {
      const c = COURTS.find((x) => !slotOwner(bookings, x.id, wd, t) && !CLASSES.some((k) => k.courtId === x.id && k.weekday === wd && k.time === t)
        && !singles.some((y) => y.courtId === x.id && y.time === t && y.date >= today && new Date(`${y.date}T00:00`).getDay() === wd))
      if (c) { out.push({ day: WEEKDAYS_LONG[wd].toUpperCase(), time: t, court: c.name, wd, courtId: c.id }); break }
    }
  })
  return out.length ? out : [{ day: 'LUNES', time: '20:00', court: '', wd: 1, courtId: '' }]
}


/** Solo si este celular ya reservó: su próximo turno y si está pago. */
export function myTurn(s: ReturnType<typeof useStore>) {
  const now = new Date()
  const all = s.bookings.filter(madeHere).flatMap((b) => {
    const late = lateTurns(s, b, now)[0]
    const d = late ?? turnDates(b, startOfWeek(now), 5).find((x) => !slotOver(x, timeOn(b, x), 90, now) && ['open', 'confirmed'].includes(turnStatus(s, b, x, now)))
    if (!d) return []
    const miss = missingParts(s.payments, b, d).length
    return [{ code: b.code, group: b.group, at: slotDate(d, timeOn(b, d)), when: `${fmtDay(d).toLowerCase()} ${timeOn(b, d)}`, late: !!late,
      st: late ? `debés ${money(miss * shareOn(s.settings, d))}` : miss === 0 ? 'pagado' : miss === 4 ? 'sin pagar' : miss === 1 ? 'falta 1 parte' : `faltan ${miss} partes` }]
  })
  return all.sort((a, b) => Number(b.late) - Number(a.late) || +a.at - +b.at)[0] ?? null
}

export default function Home({ go }: { go: (v: View, ref?: string) => void }) {
  const store = useStore()
  const { settings, bookings, singles } = store
  const mine = myTurn(store)
  const board = useMemo(() => freeBoard(bookings, singles), [bookings, singles])
  const root = useRef<HTMLDivElement>(null)
  const slot = board[0]
  // El botón lleva a Reservar con un horario libre ya elegido (el primero del tablero)
  const toBook = (s = slot) => (s.courtId ? go('book', `${s.courtId}-${s.wd}-${s.time.replace(':', '')}`) : go('book'))

  useEscenas(root)
  useLayoutEffect(() => { const id = requestAnimationFrame(() => root.current?.classList.add('is-in')); return () => cancelAnimationFrame(id) }, [])

  // ED-02 · La cinta de horarios libres se frena cuando no se ve (no gasta batería fuera de pantalla)
  useEffect(() => {
    const tk = root.current?.querySelector('.ed-ticker')
    if (!tk || !('IntersectionObserver' in window)) return
    const io = new IntersectionObserver(([e]) => tk.classList.toggle('off', !e.isIntersecting))
    io.observe(tk)
    return () => io.disconnect()
  }, [])

  const tick = (k: number) => board.map((s, i) => (
    <a key={`${k}-${i}`} href="#book" tabIndex={k ? -1 : undefined}
      onClick={(e) => { e.preventDefault(); toBook(s) }}
      onFocus={(e) => { const a = e.currentTarget, tin = a.closest('.ed-ticker-in') as HTMLElement | null; if (!tin || !a.matches(':focus-visible')) return; tin.style.animation = 'none'; a.scrollIntoView({ block: 'nearest', inline: 'center' }) }}
      onBlur={(e) => { const tin = e.currentTarget.closest('.ed-ticker-in') as HTMLElement | null; if (tin) { tin.style.animation = ''; tin.parentElement!.scrollLeft = 0 } }}>
      Libre {s.day.charAt(0) + s.day.slice(1).toLowerCase()} {s.time} <b>{s.court}</b>
    </a>
  ))

  return (
    <div ref={root} className="home nx ld hm">
      {/* ───────── PORTADA ───────── el jugador en primer plano; la jugadora queda para la landing */}
      <section className="hm-hero" data-escena>
        <img className="hm-noche" src={noche} alt="" width={565} height={760} />
        <img className="hm-jug" src={jugador} alt="" width={900} height={1149} {...{ fetchpriority: 'high' }} />
        <div className="ld-t">
          <h1><span>Tu cancha,</span> <span>todos los</span> <span><b>días.</b></span></h1>
          {/* MJ1-clases-P1 · Lo que pregunta quien llega de Instagram: qué es y cuánto sale, sin bajar */}
          <dl className="hm-datos">
            <div><dd>{COURTS.length}</dd><dt>canchas</dt></div>
            <div><dd>1 h 30</dd><dt>cada turno</dt></div>
            <div><dd>{money(settings.pricePerSlot)}</dd><dt>{money(share(settings))} c/u</dt></div>
          </dl>
          {mine && (
            <a className={`r22-mine ${mine.late ? 'is-late' : ''}`} href={`#pay-${mine.code}`} onClick={(e) => { e.preventDefault(); go('pay', mine.code) }}>
              <span><b>{mine.group}</b> · {mine.when} · <em>{mine.st}</em></span><ChevronRight size={18} aria-hidden />
            </a>
          )}
          <button className="nx-cta" onClick={() => toBook()}><span>Reservar turno fijo</span><ArrowRight size={22} aria-hidden /></button>
          <p>Turno fijo: reservás una vez y el horario es de tu grupo todas las semanas.</p>
          <a className="ld-mas" href="#clases" onClick={(e) => { e.preventDefault(); go('clases') }}><b>Clases con profe</b><ChevronRight size={20} aria-hidden /></a>
        </div>
      </section>

      <nav className="ed-ticker" aria-label="Horarios libres para turno fijo">
        <div className="ed-ticker-in">
          <div className="ed-tk">{tick(0)}</div>
          <div className="ed-tk" aria-hidden>{tick(1)}</div>
        </div>
      </nav>

      {/* ───────── CÓMO FUNCIONA ───────── */}
      <section className="hm-como">
        <h2>Cómo funciona</h2>
        <ol>
          <li><b>Elegí día y horario</b><span>Uno o varios días por semana. El horario queda para tu grupo.</span><p className="hm-dias" aria-hidden>{'LMXJVSD'.split('').map((d, i) => <i key={d} className={[0, 2, 4].includes(i) ? 'on' : ''}>{d}</i>)}</p></li>
          <li><b>Pasá el código al grupo</b><span>Te damos un código. Lo mandás por WhatsApp y cada jugador entra con él.</span><p className="hm-chat" aria-hidden><i>Los lunes a las 20. Entrá con <b>K7P2QM</b></i></p></li>
          <li><b>Se paga turno por turno</b><span>Lo paga entero el titular, o cada uno su parte de {money(share(settings))} con el código. Lo que falte lo cubre el titular.</span><p className="hm-partes" aria-hidden>{[1, 1, 1, 0].map((on, i) => <i key={i} className={on ? 'on' : ''}>{on ? <Check size={20} /> : money(share(settings))}</i>)}</p></li>
          <li><b>Se repite solo</b><span>El horario sigue siendo tuyo cada semana. {settings.policy === 'release' ? `Si ${settings.deadlineHours} h antes nadie pagó nada, esa fecha se libera.` : `Lo que falte pagar ${settings.deadlineHours} h antes lo debe el titular.`}</span><p className="hm-repite" aria-hidden>{[0, 1, 2, 3].map((n) => { const d = new Date(); d.setDate(d.getDate() + ((8 - d.getDay()) % 7 || 7) + n * 7); return <i key={n}><small>Lun</small>{d.getDate()}</i> })}</p></li>
        </ol>
      </section>

      {/* El precio, en la cancha: cuatro luces, cuatro partes */}
      <section className="hm-precio" data-escena=".8">
        <div className="hm-precio-t"><h2>{money(settings.pricePerSlot)}</h2><p>El turno de 1 h 30. Entre cuatro, {money(share(settings))} cada uno.</p></div>
        <div className="hm-cancha" data-centro aria-hidden>
          <img src={aerea} alt="" width={650} height={941} loading="lazy" decoding="async" />
          {[0, 1, 2, 3].map((i) => <i key={i} />)}{[0, 1, 2, 3].map((i) => <b key={i}>{money(share(settings))}</b>)}
        </div>
      </section>

      {/* El cierre: el club de noche, qué hay y cómo llegar */}
      <section className="ld-fin hm-fin" data-escena=".5">
        <Luces />
        <div className="ld-t">
          <h2><span>{COURTS.length} canchas</span> <span>todo el año.</span></h2>
          <p>También hay clases con profe, de a 4: {money(classPrice(settings))}.</p>
          <button className="nx-cta" onClick={() => toBook()}><span>Ver horarios libres</span><ArrowRight size={22} aria-hidden /></button>
          <ClubContact text="Hola, quiero saber más sobre los turnos fijos." />
        </div>
      </section>
    </div>
  )
}
