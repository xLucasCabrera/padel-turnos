import { Cierre } from './Cierre'
import { useEffect, useRef, useState } from 'react'
import cafe from '../assets/capa-cafe.webp'
import vapor from '../assets/capa-vapor.webp'
import './inicio.css'
import './paginas.css'
import { money } from '../store'
import { reduced } from '../ui'
import { useBar } from './bar'

export default function Confiteria() {
  const b = useBar()
  const cats = b.cats.filter((c) => b.products.some((p) => p.cat === c))
  const [at, setAt] = useState(cats[0])
  const nav = useRef<HTMLElement>(null)
  // La sección que se está leyendo queda marcada arriba
  const fijo = useRef(0) // al tocar una pestaña manda ella, no lo que va pasando
  useEffect(() => {
    if (!('IntersectionObserver' in window)) return
    const io = new IntersectionObserver((es) => { if (Date.now() < fijo.current) return; const e = es.find((x) => x.isIntersecting); if (e) setAt((e.target as HTMLElement).dataset.cat!) }, { rootMargin: '-25% 0px -65% 0px' })
    document.querySelectorAll('.nx-carta section').forEach((s) => io.observe(s))
    return () => io.disconnect()
  }, [cats.join('|')]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const n = nav.current, el = n?.querySelector<HTMLElement>('[aria-current]'); if (n && el) n.scrollTo({ left: el.offsetLeft - 18, behavior: reduced() ? 'auto' : 'smooth' }) }, [at])
  return (
    <div className="nx nx-pub">
      <header className="pg-hero is-bar">
        <h1>Confitería</h1>
        <div className="pg-capa"><img src={cafe} alt="" width={704} height={493} /><i className="ld-vapor" aria-hidden><img src={vapor} alt="" /><img src={vapor} alt="" /></i></div>
        <p>Mirá la carta y pedí en la barra.</p>
      </header>
      {cats.length > 1 && <nav className="nx-cats" aria-label="Secciones de la carta" ref={nav}>
        {cats.map((c, i) => <button key={c} type="button" aria-current={at === c ? 'true' : undefined} onClick={() => { fijo.current = Date.now() + 900; setAt(c); document.getElementById(`carta-${i}`)?.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth' }) }}>{c}</button>)}
      </nav>}
      <div className="nx-carta">
        {cats.map((c, i) => (
          <section key={c} id={`carta-${i}`} data-cat={c}>
            <h2>{c}</h2>
            <ul>{b.products.filter((p) => p.cat === c).map((p) => (
              <li key={p.id} className={p.on ? '' : 'is-out'}><span><strong>{p.name}</strong>{p.desc && <small>{p.desc}</small>}</span><i aria-hidden /><b>{p.on ? money(p.price) : 'Hoy no hay'}</b></li>
            ))}</ul>
          </section>
        ))}
        {!cats.length && <p className="nx-empty">Estamos armando la carta.</p>}
      </div>
      <Cierre en="confiteria" />
    </div>
  )
}
