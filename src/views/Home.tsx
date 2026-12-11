import logoDark from '../assets/logo-dark.webp'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { ArrowRight, Check } from 'lucide-react'
import { Flap, PLAYER_COLORS } from '../fx'
import { lazy, Suspense } from 'react'
const Court3D = lazy(() => import('../Court3D'))
import { useStore, share, money } from '../store'
import type { View } from '../App'

gsap.registerPlugin(ScrollTrigger)

const BOARD = [
  ['LUNES', '20:00'],
  ['JUEVES', '20:00'],
  ['MARTES', '18:30'],
  ['SÁBADO', '09:30'],
].map(([d, t]) => [d.padEnd(7, ' '), t])

const SQUAD = ['Martín', 'Juan', 'Nico', 'Fede']

export default function Home({ go }: { go: (v: View) => void }) {
  const { settings } = useStore()
  const root = useRef<HTMLDivElement>(null)
  const [k, setK] = useState(0)
  const [shot, setShot] = useState('Cámara 1 · General')

  // Cartel de transmisión: muestra la cámara activa y pasa una cortina en cada corte
  useEffect(() => {
    const el = root.current
    if (!el) return
    const wipe = el.querySelector('.cut-wipe')
    let t: gsap.core.Tween | undefined
    const on = (e: Event) => {
      setShot((e as CustomEvent<string>).detail)
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
      t?.kill()
      t = gsap.fromTo(wipe, { xPercent: -120 }, { xPercent: 420, duration: 0.45, ease: 'power2.inOut' })
    }
    el.addEventListener('shot', on)
    return () => { el.removeEventListener('shot', on); t?.kill() }
  }, [])

  // El marcador va rotando días y horarios
  useEffect(() => {
    const id = setInterval(() => setK((x) => (x + 1) % BOARD.length), 3200)
    return () => clearInterval(id)
  }, [])

  useLayoutEffect(() => {
    if (!root.current) return
    const mm = gsap.matchMedia()
    mm.add('(prefers-reduced-motion: no-preference)', () => {
      /* 1 · Entrada orquestada de la portada */
      const tl = gsap.timeline({ defaults: { ease: 'expo.out' } })
      tl.from('.h-kicker > *', { y: 30, opacity: 0, duration: 0.9, stagger: 0.08 })
        .from('.h-board', { y: 40, opacity: 0, duration: 1 }, 0.15)
        .from('.court3d', { opacity: 0, duration: 1.6, ease: 'power2.out' }, 0)
        .from('.h-sub, .h-cta', { y: 24, opacity: 0, duration: 0.9, stagger: 0.08 }, 0.7)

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
      const countEl = root.current!.querySelector('.story-count') as HTMLElement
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
      gsap.from('.step', { y: 60, opacity: 0, duration: 0.9, ease: 'expo.out', stagger: 0.08, scrollTrigger: { trigger: '.steps-grid', start: 'top 85%' } })

    })
    return () => mm.revert()
  }, [])

  const [day, time] = BOARD[k]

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
          </div>
          <p className="h-sub">
            Reservás una vez y el turno es de tu grupo todas las semanas. Cada uno de los cuatro paga su parte desde el celular.
          </p>
          <div className="h-cta">
            <button className="btn btn-ball btn-lg" onClick={() => go('book')}>
              Reservar turno fijo <ArrowRight size={20} />
            </button>
            <button
              className="btn btn-ghost btn-lg"
              onClick={() => {
                const el = root.current?.querySelector('.story')
                const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
                if (el) window.scrollTo({ top: el.getBoundingClientRect().top + scrollY, behavior: reduce ? 'auto' : 'smooth' })
              }}
            >
              Cómo funciona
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
          <p className="story-line story-line-2">Cuatro jugadores.<br />Cuatro pagos de {money(share(settings))}.</p>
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
            <p>Uno o varios días por semana, siempre a la misma hora. Queda reservado para tu grupo.</p>
          </li>
          <li className="step">
            <span className="step-n">2</span>
            <h3>Cargá a los cuatro</h3>
            <p>Cada jugador recibe su propio link de pago por WhatsApp.</p>
          </li>
          <li className="step">
            <span className="step-n">3</span>
            <h3>Cada uno paga lo suyo</h3>
            <p>{money(share(settings))} por persona con Mercado Pago. Con los cuatro pagos, el turno se confirma.</p>
          </li>
          <li className="step">
            <span className="step-n">4</span>
            <h3>Se repite solo</h3>
            <p>Cada semana llegan los cobros nuevos. Ustedes solo se preocupan por jugar.</p>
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
