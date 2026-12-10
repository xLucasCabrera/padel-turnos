import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { ArrowRight, Check } from 'lucide-react'
import { Flap, PLAYER_COLORS } from '../fx'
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
        .from('.arena', { rotateX: 30, y: 120, opacity: 0, duration: 1.8 }, 0.2)
        .from('.glass', { scaleY: 0, duration: 1.1, stagger: 0.08 }, 0.9)
        .from('.h-sub, .h-cta', { y: 24, opacity: 0, duration: 0.9, stagger: 0.08 }, 0.7)

      /* 2 · Pelota: pica en el piso, rebota en el vidrio del fondo y vuelve */
      const arenaEl = root.current!.querySelector('.arena') as HTMLElement
      const W = () => arenaEl.offsetWidth
      const H = () => arenaEl.offsetHeight
      const ball = gsap.timeline({ repeat: -1, delay: 1.6, defaults: { ease: 'none' } })
      ball
        .set(['.ball3', '.shadow3'], { x: () => W() * 0.5, y: () => H() * 0.85 })
        .set('.ball3', { z: 90 })
        // saque hacia el fondo, pica en el piso
        .to(['.ball3', '.shadow3'], { y: () => H() * 0.28, x: () => W() * 0.35, duration: 1.1 })
        .to('.ball3', { z: 4, duration: 1.1, ease: 'power2.in' }, '<')
        // sube y va contra el vidrio del fondo
        .to(['.ball3', '.shadow3'], { y: () => H() * 0.02, x: () => W() * 0.3, duration: 0.45 })
        .to('.ball3', { z: 70, duration: 0.45, ease: 'power2.out' }, '<')
        .to('.glass-back', { '--hit': 1, duration: 0.1, yoyo: true, repeat: 1 }, '>-0.08')
        // vuelve a la otra punta
        .to(['.ball3', '.shadow3'], { y: () => H() * 0.85, x: () => W() * 0.5, duration: 1.5, ease: 'power1.inOut' })
        .to('.ball3', { z: 90, duration: 1.5, ease: 'sine.out' }, '<')

      /* 3 · Parallax con el dedo o el mouse: la cancha se inclina */
      const arena = root.current!.querySelector('.arena-tilt') as HTMLElement
      const rx = gsap.quickTo(arena, 'rotationX', { duration: 0.9, ease: 'power3.out' })
      const rz = gsap.quickTo(arena, 'rotationZ', { duration: 0.9, ease: 'power3.out' })
      const onMove = (e: PointerEvent) => {
        rz((e.clientX / innerWidth - 0.5) * -12)
        rx(-(e.clientY / innerHeight - 0.5) * 8)
      }
      window.addEventListener('pointermove', onMove)
      gsap.to('.arena-tilt', { rotationZ: '+=6', duration: 6, ease: 'sine.inOut', yoyo: true, repeat: -1 })

      /* 4 · Historia con scroll: un turno, cuatro jugadores, cuatro pagos */
      const st = gsap.timeline({
        scrollTrigger: { trigger: '.story', start: 'top top', end: '+=2200', scrub: 0.6, pin: true, anticipatePin: 1 },
        defaults: { ease: 'none' },
      })
      st.fromTo('.story-court', { rotateX: 55, rotateZ: -30, scale: 0.75 }, { rotateX: 0, rotateZ: 0, scale: 1, duration: 1 })
        .fromTo('.story-line-1', { opacity: 0, y: 40 }, { opacity: 1, y: 0, duration: 0.5 }, 0)
        .to('.story-line-1', { opacity: 0, y: -40, duration: 0.4 }, 1.1)
        .fromTo('.story-line-2', { opacity: 0, y: 40 }, { opacity: 1, y: 0, duration: 0.4 }, 1.3)
      const counter = { n: 0 }
      const countEl = root.current!.querySelector('.story-count') as HTMLElement
      SQUAD.forEach((_, i) => {
        st.fromTo(`.sq-${i}`, { opacity: 0.18, scale: 0.85 }, { opacity: 1, scale: 1, duration: 0.3, ease: 'back.out(2)' }, 1.5 + i * 0.45)
          .fromTo(`.sq-${i} .sq-fill`, { scaleY: 0 }, { scaleY: 1, duration: 0.35, ease: 'power2.out' }, 1.55 + i * 0.45)
          .fromTo(`.sq-${i} .sq-pay`, { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.25 }, 1.7 + i * 0.45)
          .to(counter, { n: i + 1, duration: 0.2, onUpdate: () => { countEl.textContent = `${Math.round(counter.n)}` } }, 1.7 + i * 0.45)
      })
      st.to('.story-line-2', { opacity: 0, y: -40, duration: 0.3 }, 3.6)
        .fromTo('.story-line-3', { opacity: 0, scale: 0.85 }, { opacity: 1, scale: 1, duration: 0.4 }, 3.8)
        .to('.story-court', { '--glow': 1, duration: 0.4 }, 3.8)
        .to({}, { duration: 0.6 })

      /* 5 · Pasos: aparecen una sola vez */
      gsap.from('.step', { y: 60, opacity: 0, duration: 0.9, ease: 'expo.out', stagger: 0.08, scrollTrigger: { trigger: '.steps-grid', start: 'top 85%' } })

      return () => window.removeEventListener('pointermove', onMove)
    })
    return () => mm.revert()
  }, [])

  const [day, time] = BOARD[k]

  return (
    <div ref={root} className="home">
      {/* ───────── PORTADA ───────── */}
      <section className="hero">
        <div className="hero-floodlights" aria-hidden><i /><i /></div>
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
            <button className="btn btn-ghost btn-lg" onClick={() => go('pay')}>Pagar mi parte</button>
          </div>
        </div>

        <div className="arena-stage" aria-hidden>
          <div className="arena-tilt">
            <div className="arena">
              <div className="cl cl-out" />
              <div className="cl cl-svc1" />
              <div className="cl cl-svc2" />
              <div className="cl cl-ctr" />
              <div className="net" />
              <div className="glass glass-back" />
              <div className="glass glass-front" />
              <div className="glass glass-side glass-l1" />
              <div className="glass glass-side glass-r1" />
              <div className="glass glass-side glass-l2" />
              <div className="glass glass-side glass-r2" />
              <div className="mesh mesh-l" />
              <div className="mesh mesh-r" />
              <div className="shadow3" />
              <div className="ball3" />
            </div>
          </div>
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
        <div className="finale-board"><Flap text="NOS VEMOS" size="sm" /><Flap text="EN LA CANCHA" size="sm" /></div>
        <button className="btn btn-ball btn-lg" onClick={() => go('book')}>
          Ver horarios libres <ArrowRight size={20} />
        </button>
        <p className="finale-more">En el club también hay gimnasio y cafetería.</p>
      </section>
    </div>
  )
}
