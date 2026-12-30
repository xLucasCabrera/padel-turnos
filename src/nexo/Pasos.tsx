import './pasos.css'

/** "Cómo funciona": va arriba en todas las pantallas, antes de elegir nada (Lucas, 30/12). Corto, para no alejar lo que se vino a hacer. */
export function Pasos({ pasos }: { pasos: [string, string][] }) {
  return (
    <section className="cf" aria-labelledby="cf-t">
      <h2 id="cf-t">Cómo funciona</h2>
      <ol>{pasos.map(([t, d]) => <li key={t}><div><h3>{t}</h3><p>{d}</p></div></li>)}</ol>
    </section>
  )
}
