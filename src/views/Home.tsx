import { useLayoutEffect, useRef } from 'react'
import gsap from 'gsap'
import { ArrowRight, CalendarCheck2, Users, Wallet, Repeat2 } from 'lucide-react'
import { reduced } from '../ui'
import { useStore, share, money } from '../store'
import type { View } from '../App'

export default function Home({ go }: { go: (v: View) => void }) {
  const { settings } = useStore()
  const root = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    if (!root.current || reduced()) return
    const ctx = gsap.context(() => {
      const tl = gsap.timeline({ defaults: { ease: 'expo.out' } })
      tl.from('.hero-line > span', { yPercent: 110, duration: 1.1, stagger: 0.09 })
        .from('.hero-sub, .hero-cta', { y: 20, opacity: 0, duration: 0.8, stagger: 0.08 }, '-=0.7')
        .from('.court', { rotateX: 75, y: 60, opacity: 0, duration: 1.4 }, 0.1)
        .from('.court-line', { scaleX: 0, duration: 0.9, stagger: 0.05, transformOrigin: 'center' }, 0.5)

      // Pelota rebotando de un lado al otro de la cancha
      const ball = gsap.timeline({ repeat: -1, delay: 1.1 })
      ball
        .to('.ball', { x: () => window.innerWidth < 700 ? 110 : 170, duration: 1.1, ease: 'none' })
        .to('.ball', { y: -70, duration: 0.55, ease: 'power2.out', yoyo: true, repeat: 1 }, 0)
        .to('.ball-shadow', { scale: 0.45, opacity: 0.15, duration: 0.55, ease: 'power2.out', yoyo: true, repeat: 1 }, 0)
        .to('.ball-shadow', { x: () => window.innerWidth < 700 ? 110 : 170, duration: 1.1, ease: 'none' }, 0)
        .to(['.ball', '.ball-shadow'], { x: 0, duration: 1.1, ease: 'none' })
        .to('.ball', { y: -70, duration: 0.55, ease: 'power2.out', yoyo: true, repeat: 1 }, '<')
        .to('.ball-shadow', { scale: 0.45, opacity: 0.15, duration: 0.55, ease: 'power2.out', yoyo: true, repeat: 1 }, '<')

      gsap.to('.glow', { scale: 1.15, opacity: 0.85, duration: 3, ease: 'sine.inOut', yoyo: true, repeat: -1 })

    }, root)
    return () => ctx.revert()
  }, [])

  return (
    <div ref={root} className="home">
      <section className="hero">
        <div className="glow" aria-hidden />
        <div className="hero-copy">
                    <h1>
            <span className="hero-line"><span>Tu cancha.</span></span>
            <span className="hero-line"><span>Tu horario.</span></span>
            <span className="hero-line"><span>Cada semana.</span></span>
          </h1>
          <p className="hero-sub">
            Reservá un turno fijo con tus 3 compañeros y cada uno paga su parte desde el celular.
            Sin perseguir a nadie por la plata.
          </p>
          <div className="hero-cta">
            <button className="btn btn-primary btn-lg" onClick={() => go('book')}>
              Reservar turno fijo <ArrowRight size={20} />
            </button>
            <button className="btn btn-ghost btn-lg" onClick={() => go('pay')}>Pagar mi parte</button>
          </div>
        </div>

        <div className="court-stage" aria-hidden>
          <div className="court">
            <div className="court-line l-net" />
            <div className="court-line l-mid" />
            <div className="court-line l-s1" />
            <div className="court-line l-s2" />
            <div className="ball-shadow" />
            <div className="ball" />
          </div>
        </div>
      </section>

      <section className="steps">
        <h2 className="section-title">Así de simple</h2>
        <div className="steps-grid">
          <article className="step">
            <span className="step-n">01</span>
            <CalendarCheck2 size={28} />
            <h3>Elegí día y hora</h3>
            <p>Por ejemplo, todos los lunes y jueves a las 20:00. Queda reservado para tu grupo todas las semanas.</p>
          </article>
          <article className="step">
            <span className="step-n">02</span>
            <Users size={28} />
            <h3>Sumá a los 4</h3>
            <p>Cargás a tus compañeros y cada uno recibe su propio link de pago por WhatsApp.</p>
          </article>
          <article className="step">
            <span className="step-n">03</span>
            <Wallet size={28} />
            <h3>Cada uno paga lo suyo</h3>
            <p>{money(share(settings))} por persona con Mercado Pago. Cuando pagan los 4, el turno queda confirmado.</p>
          </article>
          <article className="step">
            <span className="step-n">04</span>
            <Repeat2 size={28} />
            <h3>Se repite solo</h3>
            <p>Cada semana se generan los cobros nuevos. Vos solo te preocupás por jugar.</p>
          </article>
        </div>
        <button className="btn btn-primary btn-lg btn-block-m" onClick={() => go('book')}>
          Ver horarios disponibles <ArrowRight size={20} />
        </button>
      </section>
    </div>
  )
}
