import logoDark from '../assets/logo-dark.webp'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { ArrowRight, Check, GraduationCap } from 'lucide-react'
import { Flap, PLAYER_COLORS } from '../fx'
import { lazy, Suspense } from 'react'
const Court3D = lazy(() => import('../Court3D'))
import { useStore, share, money, slotOwner, iso, CLASSES, COURTS, WEEK_ORDER, WEEKDAYS_LONG, type FixedBooking, type Single } from '../store'
import { reduced } from '../ui'
import type { View } from '../App'

gsap.registerPlugin(ScrollTrigger)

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

const SQUAD = ['Martín', 'Juan', 'Nico', 'Fede']

// La entrada larga de la portada pasa una vez; al volver a Inicio es corta
let heroSeen = false

export default function Home({ go }: { go: (v: View, ref?: string) => void }) {
  const { settings, bookings, singles } = useStore()
  const board = useMemo(() => freeBoard(bookings, singles), [bookings, singles])
  const boardLen = useRef(board.length); boardLen.current = board.length
  const root = useRef<HTMLDivElement>(null)
  const [k, setK] = useState(0)
  const [shot, setShot] = useState('Cámara 1 · General')
  // La entrada larga pasa una vez; al volver a Inicio es corta (se decide al montar, no en cada render)
  const [again] = useState(() => heroSeen)
  /* PR9-01 · Arranque sin corte. Si la portada es lo primero que se abre (el logo de carga de index.html todavía está),
   * el logo se queda hasta que la cancha 3D pinta su primer cuadro ('court-ready'): la traba de armar la escena pasa
   * debajo del logo. Dos cuadros después se funde el logo sobre la cancha ya dibujada y entran, en orden, el zócalo
   * EN VIVO, el letrero y el botón (p9-arranque.css). Si la cancha no llega (sin WebGL, red lenta), sigue a los 4 s. */
  const [boot, setBoot] = useState<'' | 'hold' | 'go'>(() => {
    const b = document.getElementById('boot')
    return !heroSeen && b && getComputedStyle(b).visibility !== 'hidden' ? 'hold' : ''
  })
  /* PR10-01 · Primera ida a Inicio desde otra pestaña. La portada se arma en ese toque y la cancha 3D, que se armaba
   * ~0,4 s después, trababa la página ~1,1 s justo cuando entraban el texto y el botón (la entrada larga, con demoras de
   * hasta 0,5 s): el botón y el texto de abajo aparecían ~1,2 s tarde. Ahora en ese caso el texto entra con la cortina
   * (la entrada corta de .hero-again, la misma de cada vuelta: todo a la vista en ~0,45 s) y la cancha se empieza a armar
   * recién cuando el texto ya está quieto; mientras tanto se baja su código. La traba queda sobre la portada ya armada. */
  const [late] = useState(() => !heroSeen && boot === '')
  const [courtOn, setCourtOn] = useState(() => !late || reduced())
  useEffect(() => {
    if (courtOn) return
    void import('../Court3D') // el código de la cancha llega mientras pasa la cortina
    const t = window.setTimeout(() => setCourtOn(true), 520)
    return () => clearTimeout(t)
  }, [courtOn])
  useEffect(() => {
    const el = root.current
    if (boot !== 'hold' || !el) return
    let r1 = 0, r2 = 0
    const go = () => { clearTimeout(t); el.removeEventListener('court-ready', on); setBoot('go') }
    const on = () => { r1 = requestAnimationFrame(() => { r2 = requestAnimationFrame(go) }) }
    const t = window.setTimeout(go, 4000)
    el.addEventListener('court-ready', on)
    return () => { clearTimeout(t); cancelAnimationFrame(r1); cancelAnimationFrame(r2); el.removeEventListener('court-ready', on) }
  }, [boot])

  // Cartel de transmisión: muestra la cámara activa y pasa una cortina en cada corte.
  // PR1-02 · Una sola cadencia: el marcador (día, hora y cancha) gira en el mismo instante del corte de cámara,
  // cuando la cortina tapa la imagen. Sin cancha 3D (sin WebGL) gira solo, al mismo ritmo que tendrían los cortes.
  useEffect(() => {
    const el = root.current
    if (!el) return
    const wipe = el.querySelector('.cut-wipe')
    const cam = el.querySelector('.bug-cam')
    let t: gsap.core.Tween | undefined
    let label: gsap.core.Tween | undefined
    let current = 'Cámara 1 · General'
    let courtAlive = false // la cancha 3D avisa su primera cámara apenas arranca
    // PR1-07 · La cortina espera fuera de cuadro. Antes, por el sesgo, asomaba una franja lima arriba a la izquierda
    // (tapando "TU CANCHA") y, después del primer corte, otra a la derecha que quedaba quieta sobre la cancha.
    gsap.set(wipe, { x: 0, xPercent: -260 })
    const turn = () => setK((x) => (x + 1) % boardLen.current)
    const on = (e: Event) => {
      courtAlive = true
      const name = (e as CustomEvent<string>).detail
      // Si la cámara no cambia (el aviso inicial) no hay cortina: cortina = corte
      if (name === current) return
      current = name
      // Con menos movimiento la cámara cambia con cuadros quietos y el marcador queda fijo
      if (reduced()) { setShot(name); return }
      t?.kill(); label?.kill()
      t = gsap.fromTo(wipe, { x: 0, xPercent: -260 }, { xPercent: 480, duration: 0.46, ease: 'power2.inOut' })
      // El nombre y el marcador cambian cuando la cortina tapa la imagen, igual que la cámara (0,22 s)
      label = gsap.delayedCall(0.22, () => {
        setShot(name)
        turn()
        label = gsap.fromTo(cam, { opacity: 0.2 }, { opacity: 1, duration: 0.22, ease: 'power2.out', clearProps: 'opacity' })
      })
    }
    el.addEventListener('shot', on)
    // Respaldo sin 3D: solo mientras la portada está a la vista (4,8 s, el mismo ritmo de los cortes de Court3D)
    const hero = el.querySelector('.hero')
    let id = 0
    const io = hero && !reduced() ? new IntersectionObserver(([e]) => {
      clearInterval(id)
      if (e.isIntersecting) id = window.setInterval(() => { if (!courtAlive) turn() }, 4800)
    }) : undefined
    if (hero) io?.observe(hero)
    return () => { el.removeEventListener('shot', on); t?.kill(); label?.kill(); io?.disconnect(); clearInterval(id) }
  }, [])

  useLayoutEffect(() => {
    const el = root.current
    if (!el) return
    const mm = gsap.matchMedia()
    mm.add('(prefers-reduced-motion: no-preference)', () => {
      /* 1 · PR1-03 La entrada de la portada ya no espera a la cancha 3D: el texto entra con animaciones CSS
             (premium-portada.css), que corren aparte del hilo principal y no se traban mientras arranca el 3D.
             La cancha llega después con su propio fundido y su barrido de cámara. */
      heroSeen = true
      /* 4 · Historia con scroll: un turno, cuatro jugadores, cuatro pagos */
      const st = gsap.timeline({
        scrollTrigger: { trigger: '.story', start: 'top top', end: '+=120%', scrub: 0.4, pin: true, anticipatePin: 1 },
        defaults: { ease: 'none' },
      })
      // PR8-04 · "Un turno. Una cancha." ya está escrito cuando la historia entra a la pantalla (antes arrancaba invisible y
      // al bajar desde la portada se veía una franja negra vacía de ~350 px hasta que el scroll la encendía)
      st.fromTo('.story-court', { rotateX: 55, rotateZ: -30, scale: 0.75 }, { rotateX: 0, rotateZ: 0, scale: 1, duration: 1 })
        .to('.story-line-1', { opacity: 0, y: -40, duration: 0.4 }, 1.1)
        .fromTo('.story-line-2', { opacity: 0, y: 40 }, { opacity: 1, y: 0, duration: 0.4 }, 1.3)
      const counter = { n: 0 }
      const countEl = el.querySelector('.story-count') as HTMLElement
      SQUAD.forEach((_, i) => {
        st.fromTo(`.sq-${i}`, { opacity: 0.18, scale: 0.85 }, { opacity: 1, scale: 1, duration: 0.3, ease: 'power3.out' }, 1.5 + i * 0.45)
          .fromTo(`.sq-${i} .sq-fill`, { scaleY: 0 }, { scaleY: 1, duration: 0.35, ease: 'power2.out' }, 1.55 + i * 0.45)
          .fromTo(`.sq-${i} .sq-pay`, { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.25 }, 1.7 + i * 0.45)
          .to(counter, { n: i + 1, duration: 0.2, onUpdate: () => { countEl.textContent = `${Math.round(counter.n)}` } }, 1.7 + i * 0.45)
      })
      st.to('.story-line-2', { opacity: 0, y: -40, duration: 0.3 }, 3.6)
        .fromTo('.story-line-3', { opacity: 0, scale: 0.85 }, { opacity: 1, scale: 1, duration: 0.4 }, 3.8)
        .to('.story-court', { '--glow': 1, duration: 0.4 }, 3.8)
        .to({}, { duration: 0.25 })

      /* 5 · Pasos: aparecen una sola vez */
      gsap.from('.step', { y: 28, opacity: 0, duration: 0.5, ease: 'power3.out', stagger: 0.06, scrollTrigger: { trigger: '.steps-grid', start: 'top 85%' } })

    })
    // Con movimiento reducido la historia se muestra completa: el contador también (decía 0/4 con todos pagos)
    mm.add('(prefers-reduced-motion: reduce)', () => {
      const c = el.querySelector('.story-count')
      if (c) c.textContent = '4'
    })
    return () => mm.revert()
  }, [])

  const slot = board[k % board.length]
  const day = slot.day.padEnd(9, ' '), time = slot.time
  // PR6-02 · El botón cumple lo que promete el cartel: llega a Reservar con esa cancha, ese día y esa hora ya elegidos
  const toBook = () => (slot.courtId ? go('book', `${slot.courtId}-${slot.wd}-${slot.time.replace(':', '')}`) : go('book'))

  return (
    <div ref={root} className={`home${again || late ? ' hero-again' : ''}${late ? ' p10-late' : ''}${boot ? ` p9-${boot}` : ''}`}>
      {/* ───────── PORTADA ───────── */}
      <section className="hero pr1-hero">
        <div className="hero-veil" aria-hidden />
        <div className="hero-copy">
          <h1 className="h-kicker">
            <span>Tu cancha,</span> <span>todos los</span>
          </h1>
          <div className="h-board">
            <Flap text={day} />
            <div className="h-board-row">
              <span className="h-board-at">a las</span>
              <Flap text={time} />
            </div>
            <p className="h-free" aria-live="off"><i aria-hidden /> Libre para turno fijo{slot.court ? ` · ${slot.court}` : ''}</p>
          </div>
          <p className="h-sub">
            Reservás una vez y el turno es tuyo todas las semanas. Pagás el turno entero o lo dividen entre los cuatro desde el celular.
          </p>
          <div className="h-cta">
            <button className="btn btn-ball btn-lg" onClick={toBook}>
              Reservar turno fijo <ArrowRight size={20} />
            </button>
            {/* PR12-03 · Clases desde la portada: acción secundaria, subordinada al botón (enlace con filete, sin caja) */}
            <a className="p12-clases" href="#clases" onClick={(e) => { e.preventDefault(); go('clases') }}>
              <GraduationCap size={20} aria-hidden /><span>Clases con profe</span><ArrowRight size={18} aria-hidden />
            </a>
          </div>
        </div>

        {courtOn ? <Suspense fallback={<div className="court3d" />}><Court3D scrollTrigger=".hero" /></Suspense> : <div className="court3d" />}
        <div className="cut-wipe" aria-hidden />
        <div className="bug" aria-hidden>
          <span className="bug-live"><i /> En vivo</span>
          {/* PR1-04 · El sello muestra la misma cancha que el marcador */}
          <span className="bug-court">{slot.court || 'Cancha 1'}</span>
          {/* PR8-02 · Franja de cámara como grafismo de TV: número de cámara en su ficha, nombre del plano y una regla
              lima que se llena durante el plano (key: vuelve a empezar en cada corte) */}
          <span className="bug-cam">
            <b className="bug-cam-n">{shot.split(' · ')[0].replace('Cámara', 'Cám')}</b>
            <span className="bug-cam-name">{shot.split(' · ')[1] ?? ''}</span>
            <i key={shot} className="bug-cam-run" />
          </span>
        </div>
      </section>

      {/* ───────── HISTORIA CON SCROLL ───────── */}
      <section className="story">
        <div className="story-text">
          <p className="story-line story-line-1">Un turno.<br />Una cancha.</p>
          <p className="story-line story-line-2">Cuatro jugadores.<br />Cada uno paga su parte.</p>
          <p className="story-line story-line-3">Pagaron los cuatro.<br /><em>Turno confirmado.</em></p>
        </div>
        <div className="story-stage">
          <div className="story-court">
            {SQUAD.map((n, i) => (
              <div key={n} className={`sq sq-${i}`} style={{ ['--c' as string]: PLAYER_COLORS[i] }}>
                <span className="sq-fill" />
                <span className="sq-av">{n[0]}</span>
                <strong>{n}</strong>
                <span className="sq-pay"><Check size={14} /> Pagó</span>
              </div>
            ))}
            <div className="sc-net" />
            <div className="sc-line sc-l1" /><div className="sc-line sc-l2" /><div className="sc-line sc-c" />
          </div>
        </div>
        <div className="story-counter"><span className="story-count">0</span>/4 pagaron</div>
      </section>

      {/* ───────── PASOS ───────── */}
      <section className="steps">
        <h2 className="section-title">Cómo funciona</h2>
        <ol className="steps-grid">
          <li className="step">
            <span className="step-n">1</span>
            <h3>Elegí día y hora</h3>
            <p>Uno o varios días por semana, cada uno con su horario. Queda reservado para tu grupo.</p>
          </li>
          <li className="step">
            <span className="step-n">2</span>
            <h3>Sumá a tu grupo</h3>
            <p>Te damos un código. Lo pasás por WhatsApp y cada jugador entra con él.</p>
          </li>
          <li className="step">
            <span className="step-n">3</span>
            <h3>Se paga turno por turno</h3>
            <p>{money(settings.pricePerSlot)} el turno de una hora y media. Lo paga entero el titular o {money(share(settings))} cada uno, con Mercado Pago.</p>
          </li>
          <li className="step">
            <span className="step-n">4</span>
            <h3>Se repite solo</h3>
            <p>El turno queda a nombre del titular todas las semanas, mientras se vaya pagando antes de cada fecha.</p>
          </li>
        </ol>
      </section>

      <section className="finale">
        <img className="finale-logo" src={logoDark} alt="Nexo 46" width={340} height={149} loading="lazy" />
        <div className="finale-board"><Flap text="NOS VEMOS" size="sm" className="accent" /><Flap text="EN LA CANCHA" size="sm" className="accent" /></div>
        <button className="btn btn-ball btn-lg" onClick={toBook}>
          Ver horarios libres <ArrowRight size={20} />
        </button>
        <p className="finale-more">En el club también hay gimnasio y cafetería.</p>
      </section>
    </div>
  )
}
