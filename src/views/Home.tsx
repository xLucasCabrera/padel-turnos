import logoDark from '../assets/logo-dark.webp'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { ArrowRight, Check } from 'lucide-react'
import { Flap, PLAYER_COLORS } from '../fx'
import { lazy, Suspense } from 'react'
const Court3D = lazy(() => import('../Court3D'))
import { useStore, share, money, slotOwner, CLASSES, COURTS, WEEK_ORDER, WEEKDAYS_LONG, type FixedBooking } from '../store'
import { reduced } from '../ui'
import type { View } from '../App'

gsap.registerPlugin(ScrollTrigger)

/** Lo que muestra el marcador: un horario LIBRE para turno fijo por día (primero los de la tarde/noche, que son los más pedidos). */
const WANTED = ['20:00', '18:30', '21:30', '17:00', '09:30', '11:00', '15:30', '08:00', '12:30', '14:00']
function freeBoard(bookings: FixedBooking[]) {
  const out: { day: string; time: string; court: string }[] = []
  WEEK_ORDER.forEach((wd, n) => {
    // Se va cambiando de horario de un día al otro para que el marcador no repita siempre el mismo
    const order = [...WANTED.slice(n % 3), ...WANTED.slice(0, n % 3)]
    for (const t of order) {
      const c = COURTS.find((x) => !slotOwner(bookings, x.id, wd, t) && !CLASSES.some((k) => k.courtId === x.id && k.weekday === wd && k.time === t))
      if (c) { out.push({ day: WEEKDAYS_LONG[wd].toUpperCase(), time: t, court: c.name }); break }
    }
  })
  return out.length ? out : [{ day: 'LUNES', time: '20:00', court: '' }]
}

const SQUAD = ['Martín', 'Juan', 'Nico', 'Fede']

// La entrada larga de la portada pasa una vez; al volver a Inicio es corta
let heroSeen = false

export default function Home({ go }: { go: (v: View) => void }) {
  const { settings, bookings } = useStore()
  const board = useMemo(() => freeBoard(bookings), [bookings])
  const boardLen = useRef(board.length); boardLen.current = board.length
  const root = useRef<HTMLDivElement>(null)
  const [k, setK] = useState(0)
  const [shot, setShot] = useState('Cámara 1 · General')

  // Cartel de transmisión: muestra la cámara activa y pasa una cortina en cada corte
  useEffect(() => {
    const el = root.current
    if (!el) return
    const wipe = el.querySelector('.cut-wipe')
    const cam = el.querySelector('.bug-cam')
    let t: gsap.core.Tween | undefined
    let label: gsap.core.Tween | undefined
    let current = 'Cámara 1 · General'
    const on = (e: Event) => {
      const name = (e as CustomEvent<string>).detail
      // Si la cámara no cambia (el aviso inicial) no hay cortina: cortina = corte
      if (name === current) return
      current = name
      if (reduced()) { setShot(name); return }
      t?.kill(); label?.kill()
      t = gsap.fromTo(wipe, { xPercent: -120 }, { xPercent: 420, duration: 0.42, ease: 'power2.inOut' })
      // El nombre cambia cuando la cortina tapa la imagen, igual que la cámara (0,22 s)
      label = gsap.delayedCall(0.22, () => {
        setShot(name)
        label = gsap.fromTo(cam, { opacity: 0.2 }, { opacity: 1, duration: 0.22, ease: 'power2.out', clearProps: 'opacity' })
      })
    }
    el.addEventListener('shot', on)
    return () => { el.removeEventListener('shot', on); t?.kill(); label?.kill() }
  }, [])

  // El marcador va rotando días y horarios: solo mientras la portada está a la vista,
  // y queda fijo si la persona pidió menos movimiento
  useEffect(() => {
    const hero = root.current?.querySelector('.hero')
    if (!hero || reduced()) return
    let id = 0
    const io = new IntersectionObserver(([e]) => {
      clearInterval(id)
      if (e.isIntersecting) id = window.setInterval(() => setK((x) => (x + 1) % boardLen.current), 3200)
    })
    io.observe(hero)
    return () => { io.disconnect(); clearInterval(id) }
  }, [])

  useLayoutEffect(() => {
    const el = root.current
    if (!el) return
    const mm = gsap.matchMedia()
    mm.add('(prefers-reduced-motion: no-preference)', () => {
      /* 1 · Entrada de la portada: espera a que la cancha 3D tenga su primer cuadro (si no, el arranque
             del 3D congela la página y la entrada se pierde). Al volver a Inicio es más corta. */
      const again = heroSeen
      const tl = gsap.timeline({ paused: true, defaults: { ease: 'power4.out' }, onComplete: () => { heroSeen = true } })
      tl.from('.h-kicker > *', { y: again ? 12 : 24, opacity: 0, duration: again ? 0.35 : 0.7, stagger: again ? 0.03 : 0.07 })
        .from('.h-board', { y: again ? 12 : 28, opacity: 0, duration: again ? 0.35 : 0.8 }, again ? 0.04 : 0.12)
        .from('.h-sub, .h-cta', { y: again ? 10 : 16, opacity: 0, duration: again ? 0.35 : 0.6, stagger: 0.06 }, again ? 0.08 : 0.42)
      // Arranca cuando la página ya responde: dos cuadros seguidos a ritmo normal (o 0,6 s como tope)
      let raf = 0, asked = false
      const play = () => {
        if (asked) return
        asked = true
        const t0 = performance.now()
        let last = t0, calm = 0
        const check = (now: number) => {
          calm = now - last < 40 ? calm + 1 : 0
          last = now
          if (calm >= 2 || now - t0 > 600) tl.play()
          else raf = requestAnimationFrame(check)
        }
        raf = requestAnimationFrame(check)
      }
      // Al volver a Inicio no se espera a la cancha: el texto entra enseguida
      if (again) tl.play()
      el.addEventListener('court-ready', play, { once: true })
      const safety = gsap.delayedCall(0.9, play) // sin WebGL, o si tarda demasiado
      /* 4 · Historia con scroll: un turno, cuatro jugadores, cuatro pagos */
      const st = gsap.timeline({
        scrollTrigger: { trigger: '.story', start: 'top top', end: '+=120%', scrub: 0.4, pin: true, anticipatePin: 1 },
        defaults: { ease: 'none' },
      })
      st.fromTo('.story-court', { rotateX: 55, rotateZ: -30, scale: 0.75 }, { rotateX: 0, rotateZ: 0, scale: 1, duration: 1 })
        .fromTo('.story-line-1', { opacity: 0, y: 40 }, { opacity: 1, y: 0, duration: 0.5 }, 0)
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

      return () => { el.removeEventListener('court-ready', play); safety.kill(); cancelAnimationFrame(raf) }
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

  return (
    <div ref={root} className="home">
      {/* ───────── PORTADA ───────── */}
      <section className="hero">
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
            <button className="btn btn-ball btn-lg" onClick={() => go('book')}>
              Reservar turno fijo <ArrowRight size={20} />
            </button>
          </div>
        </div>

        <Suspense fallback={<div className="court3d" />}><Court3D scrollTrigger=".hero" /></Suspense>
        <div className="cut-wipe" aria-hidden />
        <div className="bug" aria-hidden>
          <span className="bug-live"><i /> En vivo</span>
          <span className="bug-court">Cancha 1</span>
          <span className="bug-cam">{shot}</span>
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
        <button className="btn btn-ball btn-lg" onClick={() => go('book')}>
          Ver horarios libres <ArrowRight size={20} />
        </button>
        <p className="finale-more">En el club también hay gimnasio y cafetería.</p>
      </section>
    </div>
  )
}
