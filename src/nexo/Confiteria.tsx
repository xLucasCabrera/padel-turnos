import { useEffect, useRef, useState } from 'react'
import foto from '../assets/confiteria.webp'
import { money } from '../store'
import { reduced } from '../ui'
import { useBar } from './bar'

const slug = (c: string) => `carta-${c.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '')}`
export default function Confiteria() {
  const b = useBar()
  const cats = b.cats.filter((c) => b.products.some((p) => p.cat === c))
  const [at, setAt] = useState(cats[0])
  const nav = useRef<HTMLElement>(null)
  // La sección que se está leyendo queda marcada arriba
  useEffect(() => {
    if (!('IntersectionObserver' in window)) return
    const io = new IntersectionObserver((es) => { const e = es.find((x) => x.isIntersecting); if (e) setAt((e.target as HTMLElement).dataset.cat!) }, { rootMargin: '-25% 0px -65% 0px' })
    document.querySelectorAll('.nx-carta section').forEach((s) => io.observe(s))
    return () => io.disconnect()
  }, [cats.join('|')]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const n = nav.current, el = n?.querySelector<HTMLElement>('[aria-current]'); if (n && el) n.scrollTo({ left: el.offsetLeft - 18, behavior: reduced() ? 'auto' : 'smooth' }) }, [at])
  return (
    <div className="nx nx-pub">
      <header className="nx-hero">
        <img src={foto} alt="" width={1400} height={1050} />
        <div><h1>Confitería</h1><p>Mirá la carta y pedí en la barra.</p></div>
      </header>
      {cats.length > 1 && <nav className="nx-cats" aria-label="Secciones de la carta" ref={nav}>
        {cats.map((c) => <button key={c} type="button" aria-current={at === c ? 'true' : undefined} onClick={() => document.getElementById(slug(c))?.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth' })}>{c}</button>)}
      </nav>}
      <div className="nx-carta">
        {cats.map((c) => (
          <section key={c} id={slug(c)} data-cat={c}>
            <h2>{c}</h2>
            <ul>{b.products.filter((p) => p.cat === c).map((p) => (
              <li key={p.id} className={p.on ? '' : 'is-out'}><span><strong>{p.name}</strong>{p.desc && <small>{p.desc}</small>}</span><b>{p.on ? money(p.price) : 'Hoy no hay'}</b></li>
            ))}</ul>
          </section>
        ))}
        {!cats.length && <p className="nx-empty">Estamos armando la carta.</p>}
      </div>
    </div>
  )
}
