import { useMemo } from 'react'
import { ArrowRight } from 'lucide-react'
import canchas from '../assets/panel-semana.webp'
import fotoGym from '../assets/gimnasio.webp'
import fotoBar from '../assets/confiteria.webp'
import { WEEKDAYS, addDays, buildReport, debtsOf, fmtDay, fromIso, iso, money, useStore } from '../store'
import type { View } from '../App'
import { currentSlot, gymDebts, gymTotal, slotOnAt, slotText, useGym, visitsAt } from './gym'
import { barTotal, live, openCaja, salesOn, sum, useBar } from './bar'
import { today, useNow } from './persist'
import { plural } from './bits'

/** Lo que mira Vivi primero: cuánto entró hoy en los tres negocios y qué hay para resolver. */
export default function PanelGeneral({ go }: { go: (v: View) => void }) {
  const s = useStore(), g = useGym(), b = useBar(), now = useNow(), t = today(now)
  const days = useMemo(() => {
    const cour = new Map([t, iso(addDays(fromIso(t), -6))].flatMap((d) => buildReport(s, 'semana', d, now).days.map((x) => [x.date, x.cash + x.mp] as const)))
    return Array.from({ length: 7 }, (_, i) => { const d = iso(addDays(fromIso(t), i - 6)); return { d, v: [cour.get(d) ?? 0, gymTotal(g, d), barTotal(b, d)] } })
  }, [s, g, b, t, now])
  const hoy = days[6], total = hoy.v.reduce((n, x) => n + x, 0), top = Math.max(1, ...days.map((x) => x.v.reduce((n, y) => n + y, 0)))
  const owe = debtsOf(s, now).reduce((n, d) => n + d.amount, 0), gd = gymDebts(g), slot = currentSlot(now), caja = openCaja(b), n = salesOn(b, t).filter(live).length
  const inside = slot ? visitsAt(g, t, slot).length : 0
  const areas: { view: View; name: string; foto: string; now: string; todo?: string }[] = [
    { view: 'admin', name: 'Canchas', foto: canchas, now: owe ? 'Hay turnos vencidos' : 'Todo cobrado', todo: owe ? `${money(owe)} por cobrar` : undefined },
    { view: 'adminGym', name: 'Gimnasio', foto: fotoGym, now: slot ? `${slotOnAt(t, slot, now) ? 'Ahora' : 'Sigue'} ${slotText(slot)}: ${inside} de ${g.settings.capacity}` : 'Terminó por hoy', todo: gd.length ? `${money(gd.reduce((x, v) => x + v.price, 0))} por cobrar` : undefined },
    { view: 'adminBar', name: 'Confitería', foto: fotoBar, now: caja ? plural(n, 'venta hoy', 'ventas hoy') : 'Caja cerrada', todo: b.tabs.length ? `${plural(b.tabs.length, 'cuenta abierta', 'cuentas abiertas')}, ${money(b.tabs.reduce((x, y) => x + sum(y.lines), 0))}` : undefined },
  ]
  return (
    <div className="nx nx-panel nx-gral">
      <header className="nx-ph"><h1>Hoy en Nexo 46</h1></header>
      <p className="nx-day">Entró entre los tres</p>
      <b className="nx-huge">{money(total)}</b>
      <nav className="nx-areas" aria-label="Paneles">
        {areas.map((a, i) => (
          <a key={a.view} href={`#${a.view}`} className="nx-area" onClick={(e) => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); go(a.view) }}>
            <img src={a.foto} alt="" /><span className="nx-area-t"><strong>{a.name}</strong><small>{a.now}</small>{a.todo && <em>{a.todo}</em>}</span>
            <span className="nx-area-n"><b>{money(hoy.v[i])}</b><ArrowRight size={22} aria-hidden /></span>
          </a>
        ))}
      </nav>
      <section className="nx-box nx-week"><h2>Últimos 7 días</h2>
        <ul className="nx-legend" aria-hidden><li>Canchas</li><li>Gimnasio</li><li>Confitería</li></ul>
        <div className="nx-bars" aria-hidden>{days.map((x) => { const sm = x.v.reduce((q, y) => q + y, 0); return (
          <div key={x.d} className={x.d === t ? 'is-today' : ''} title={`${fmtDay(x.d)}: ${money(sm)}`}><small>{sm >= 1e6 ? `${(sm / 1e6).toLocaleString('es-AR', { maximumFractionDigits: 1 })} M` : `${Math.round(sm / 1000)} mil`}</small>
            <span style={{ height: `${(sm / top) * 100}%` }}>{x.v.map((y, i) => y > 0 && <i key={i} className={`c${i}`} style={{ flexGrow: y }} />)}</span><b>{x.d === t ? 'Hoy' : WEEKDAYS[fromIso(x.d).getDay()]}</b></div>) })}</div>
        <div className="nx-scroll"><table><caption className="nx-sr">Entró por día</caption><thead><tr><th scope="col">Día</th><th scope="col">Total</th><th scope="col">Canchas</th><th scope="col">Gimnasio</th><th scope="col">Confitería</th></tr></thead>
          <tbody>{[...days].reverse().map((x) => <tr key={x.d}><th scope="row">{x.d === t ? 'Hoy' : fmtDay(x.d)}</th><td><b>{money(x.v.reduce((q, y) => q + y, 0))}</b></td>{x.v.map((y, i) => <td key={i}>{money(y)}</td>)}</tr>)}</tbody></table></div>
      </section>
    </div>
  )
}
