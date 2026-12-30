import { useMemo, useState } from 'react'
import { ArrowRight, Check, ChevronRight } from 'lucide-react'
import fotoCanchas from '../assets/canchas-piso.webp'
import fotoGym from '../assets/acceso-gym.webp'
import fotoBar from '../assets/capa-taza.webp'
import { WEEKDAYS, WEEKDAYS_LONG, addDays, buildReport, countText, dayCount, debtsOf, fmtDay, fromIso, iso, money, monthName, useStore } from '../store'
import type { View } from '../App'
import { currentSlot, gymDebts, gymTotal, slotOnAt, slotText, useGym, visitsAt } from './gym'
import { barTotal, live, openCaja, ordersOf, salesOn, sum, useBar } from './bar'
import { today, useNow } from './persist'
import { plural } from './bits'

const LUGARES = ['Canchas', 'Gimnasio', 'Confitería']
const suma = (v: number[]) => v.reduce((n, x) => n + x, 0)
const corto = (n: number) => n >= 1e6 ? `${(n / 1e6).toLocaleString('es-AR', { maximumFractionDigits: 1 })} M` : n ? `${Math.round(n / 1000)} mil` : '0'

/** Lo que mira Vivi primero: cuánto entró hoy, cómo viene cada lugar, quién falta pagar y cómo viene la semana.
 *  Cada renglón lleva justo a la pantalla donde se resuelve. */
export default function PanelGeneral({ go }: { go: (v: View, ref?: string) => void }) {
  const s = useStore(), g = useGym(), b = useBar(), now = useNow(), t = today(now)
  const [dia, setDia] = useState<string | null>(null)
  const days = useMemo(() => {
    const cour = new Map([t, iso(addDays(fromIso(t), -6))].flatMap((d) => buildReport(s, 'semana', d, now).days.map((x) => [x.date, x.cash + x.mp] as const)))
    return Array.from({ length: 7 }, (_, i) => { const d = iso(addDays(fromIso(t), i - 6)); return { d, v: [cour.get(d) ?? 0, gymTotal(g, d), barTotal(b, d)] } })
  }, [s, g, b, t, now])
  const hoy = days[6], total = suma(hoy.v), top = Math.max(1, ...days.map((x) => suma(x.v))), ve = days.find((x) => x.d === dia) ?? hoy
  const slot = currentSlot(now), caja = openCaja(b), nuevos = ordersOf(b).filter((o) => o.state === 'nuevo').length, ventas = salesOn(b, t).filter(live).length, fecha = fromIso(t)
  const areas: { view: View; foto: string; now: string }[] = [
    { view: 'admin', foto: fotoCanchas, now: `${countText(dayCount(s, t))}` },
    { view: 'adminGym', foto: fotoGym, now: slot ? `${slotOnAt(t, slot, now) ? 'Ahora' : `De ${slotText(slot)}`}: ${visitsAt(g, t, slot).length} de ${g.settings.capacity}` : 'Terminó por hoy' },
    { view: 'adminBar', foto: fotoBar, now: nuevos ? plural(nuevos, 'pedido para preparar', 'pedidos para preparar') : caja ? plural(ventas, 'venta hoy', 'ventas hoy') : 'Caja cerrada' },
  ]
  const deben = debtsOf(s, now), gd = gymDebts(g)
  const falta = [
    { i: 0, view: 'admin' as View, ref: 'cobrar', n: deben.length, que: plural(deben.length, 'pago vencido', 'pagos vencidos'), $: suma(deben.map((d) => d.amount)) },
    { i: 1, view: 'adminGym' as View, ref: 'cobros', n: gd.length, que: plural(gd.length, 'turno sin pagar', 'turnos sin pagar'), $: suma(gd.map((v) => v.price)) },
    { i: 2, view: 'adminBar' as View, ref: 'cuentas', n: b.tabs.length, que: plural(b.tabs.length, 'cuenta abierta', 'cuentas abiertas'), $: suma(b.tabs.map((y) => sum(y.lines))) },
  ].filter((x) => x.n > 0)
  const link = (v: View, ref?: string) => ({ href: `#${ref ? `${v}-${ref}` : v}`, onClick: (e: React.MouseEvent) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); go(v, ref) } })
  const nombre = (d: string) => d === t ? 'Hoy' : fmtDay(d)
  return (
    <div className="nx nx-panel nx-gral">
      <header className="nx-ph"><h1>Hoy en Nexo 46</h1><p>{WEEKDAYS_LONG[fecha.getDay()]} {fecha.getDate()} de {monthName(t.slice(0, 7))}</p></header>
      <section className="gr-total" aria-label="Lo que entró hoy">
        <p>Entró hoy</p>
        <b className="nx-huge">{money(total)}</b>
        <div className="gr-reparto" aria-hidden>{hoy.v.map((y, i) => y > 0 && <i key={i} className={`c${i}`} style={{ flexGrow: y }} />)}</div>
        <small>Ayer entraron {money(suma(days[5].v))} en todo el día</small>
      </section>
      <nav className="gr-lugares" aria-label="Paneles">
        {areas.map((a, i) => (
          <a key={a.view} className={`nx-area is-${i}`} {...link(a.view)}>
            <i className="gr-foto" aria-hidden><img src={a.foto} alt="" /></i>
            <span className="nx-area-t"><strong>{LUGARES[i]}</strong><small>{a.now}</small></span>
            <span className="nx-area-n"><b><i className={`gr-c c${i}`} aria-hidden />{money(hoy.v[i])}</b></span>
            <ArrowRight size={22} aria-hidden />
          </a>
        ))}
      </nav>
      <section className={`gr-falta${falta.length ? '' : ' is-nada'}`}>
        {falta.length ? <>
          <header><h2>Falta cobrar</h2><b>{money(suma(falta.map((x) => x.$)))}</b></header>
          <ul>{falta.map((x) => <li key={x.i}><a {...link(x.view, x.ref)}><span><strong>{LUGARES[x.i]}</strong><small>{x.que}</small></span><b>{money(x.$)}</b><ChevronRight size={20} aria-hidden /></a></li>)}</ul>
        </> : <p><Check size={24} aria-hidden /><span><strong>Está todo cobrado</strong><small>No queda nada pendiente en los tres lugares.</small></span></p>}
      </section>
      <section className="nx-box gr-semana"><h2>Últimos 7 días</h2>
        <div className="gr-dias" role="group" aria-label="Elegí un día para ver el detalle">{days.map((x) => { const sm = suma(x.v); return (
          <button key={x.d} type="button" aria-pressed={x === ve} aria-label={`${nombre(x.d)}, ${money(sm)}`} onClick={() => setDia(x.d)}>
            <small>{corto(sm)}</small><span><i style={{ height: `${(sm / top) * 100}%` }}>{x.v.map((y, i) => y > 0 && <u key={i} className={`c${i}`} style={{ flexGrow: y }} />)}</i></span><b>{x.d === t ? 'Hoy' : WEEKDAYS[fromIso(x.d).getDay()]}</b>
          </button>) })}</div>
        <div className="gr-detalle" aria-live="polite">
          <p><strong>{nombre(ve.d)}</strong><b>{money(suma(ve.v))}</b></p>
          <dl>{ve.v.map((y, i) => <div key={i}><dt><i className={`gr-c c${i}`} aria-hidden />{LUGARES[i]}</dt><dd>{money(y)}</dd></div>)}</dl>
        </div>
      </section>
    </div>
  )
}
