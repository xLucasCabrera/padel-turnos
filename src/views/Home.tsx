import logoDark from '../assets/logo-dark.webp'
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { ArrowRight } from 'lucide-react'
import foto from '../assets/foto-remate.webp'
import { useStore, share, money, classPrice, slotOwner, iso, CLASSES, COURTS, WEEK_ORDER, WEEKDAYS_LONG, type FixedBooking, type Single } from '../store'
import type { View } from '../App'


/** Lo que muestra el marcador: un horario LIBRE para turno fijo por día (primero los de la tarde/noche, que son los más pedidos). */
const WANTED = ['20:00', '18:30', '21:30', '17:00', '09:30', '11:00', '15:30', '08:00', '12:30', '14:00']
// PR6-02 · Libre con la misma regla de Reservar (turno fijo, clase o turno suelto ya vendido ese día y hora): el cartel
// no puede ofrecer un horario que al tocar el botón aparece OCUPADO
function freeBoard(bookings: FixedBooking[], singles: Single[]) {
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


export default function Home({ go }: { go: (v: View, ref?: string) => void }) {
  const { settings, bookings, singles } = useStore()
  const board = useMemo(() => freeBoard(bookings, singles), [bookings, singles])
  const root = useRef<HTMLDivElement>(null)
  const slot = board[0]
  // El botón lleva a Reservar con un horario libre ya elegido (el primero del tablero)
  const toBook = (s = slot) => (s.courtId ? go('book', `${s.courtId}-${s.wd}-${s.time.replace(':', '')}`) : go('book'))

  // ED-01 · La entrada: foto, título y franja lima, una sola vez por carga (CSS en ed-portada.css)
  useLayoutEffect(() => {
    const el = root.current
    if (!el) return
    const id = requestAnimationFrame(() => el.classList.add('ed-in'))
    return () => cancelAnimationFrame(id)
  }, [])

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
      onFocus={(e) => { const tin = e.currentTarget.closest('.ed-ticker-in') as HTMLElement | null; if (tin) tin.style.transform = `translateX(${Math.min(0, 18 - e.currentTarget.offsetLeft)}px)` }}
      onBlur={(e) => { const tin = e.currentTarget.closest('.ed-ticker-in') as HTMLElement | null; if (tin) tin.style.transform = '' }}>
      Libre {s.day.charAt(0) + s.day.slice(1).toLowerCase()} {s.time} <b>{s.court}</b>
    </a>
  ))

  return (
    <div ref={root} className="home ed-home">
      {/* ───────── PORTADA (Editorial noche) ───────── */}
      <section className="ed-hero">
        <div className="ed-art" aria-hidden>
          <img className="ed-foto" src={foto} alt="" width={780} height={978} {...{ fetchpriority: "high" }} decoding="async" />
        </div>
        <div className="ed-copy">
          <h1 className="ed-title">
            <span className="ed-t1">Tu cancha,</span>
            <span className="ed-t2">todos los</span>
            <span className="ed-band"><span>días.</span></span>
          </h1>
          {/* MJ1-clases-P1 · Lo que pregunta quien llega de Instagram: qué es y cuánto sale, sin bajar */}
          <p className="ed-slot"><i aria-hidden />Pádel en Nexo 46 · {COURTS.length} canchas · turnos de 1 h 30 · {money(settings.pricePerSlot)} el turno ({money(share(settings))} c/u entre 4)</p>
          <p className="ed-lead">Turno fijo: reservás una vez y el horario es de tu grupo todas las semanas.</p>
          <div className="ed-actions">
            <button className="ed-cta" onClick={() => toBook()}>
              <span>Reservar turno fijo</span> <ArrowRight size={22} aria-hidden />
            </button>
            <a className="ed-sec" href="#clases" onClick={(e) => { e.preventDefault(); go('clases') }}>
              <span>Clases con profe</span> <ArrowRight size={20} aria-hidden />
            </a>
          </div>
        </div>
      </section>

      <nav className="ed-ticker" aria-label="Horarios libres para turno fijo">
        <div className="ed-ticker-in">
          <div className="ed-tk">{tick(0)}</div>
          <div className="ed-tk" aria-hidden>{tick(1)}</div>
        </div>
      </nav>

      {/* ───────── CÓMO FUNCIONA ───────── */}
      <section className="ed-how">
        <h2>Cómo funciona</h2>
        <ol>
          <li><b>Elegí día y horario</b><span>Un día por semana, siempre a la misma hora. Queda para tu grupo.</span></li>
          <li><b>Pasá el código al grupo</b><span>Te damos un código. Lo mandás por WhatsApp y cada jugador entra con él.</span></li>
          <li><b>Se paga turno por turno</b><span>Lo paga entero el titular, o cada uno su parte de {money(share(settings))} con el código. Lo que falte lo cubre el titular.</span></li>
          <li><b>Se repite solo</b><span>El horario sigue siendo tuyo cada semana. {settings.policy === 'release' ? `Si ${settings.deadlineHours} h antes nadie pagó nada, esa fecha se libera.` : `Lo que falte pagar ${settings.deadlineHours} h antes lo debe el titular.`}</span></li>
        </ol>
      </section>

      <section className="ed-price">
        <div className="ed-p-big"><b>{money(settings.pricePerSlot)}</b><span>el turno de 1 h 30</span></div>
        <div className="ed-p-split"><i /><i /><i /><i /><span><b>{money(share(settings))}</b> cada uno si lo dividen entre cuatro</span></div>
      </section>

      <section className="ed-finale">
        <img className="finale-logo" src={logoDark} alt="Nexo 46" width={340} height={149} loading="lazy" />
        <button className="ed-cta" onClick={() => toBook()}><span>Ver horarios libres</span> <ArrowRight size={22} aria-hidden /></button>
        <p className="finale-more">También hay clases con profe ({money(classPrice(settings))}, de a 4), gimnasio y cafetería.</p>
      </section>
    </div>
  )
}
