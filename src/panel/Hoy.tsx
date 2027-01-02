import { useMemo, useState } from 'react'
import { ArrowRight, Check, ChevronRight } from 'lucide-react'
import { COURTS, WEEKDAYS, WEEKDAYS_LONG, addDays, fmtDay, fromIso, iso, money, monthName, slotLive, slotOver } from '../store'
import { capDe, closedFor, currentSlot, profesCon, slotsProfe, slotOnAt, slotText, takenAt, type Gym } from '../nexo/gym'
import { openCaja, ordersOf, type Bar } from '../nexo/bar'
import { today } from '../nexo/persist'
import { Tabs, plural } from '../nexo/bits'
import { LUGARES, lineaDe, salidas, type Club, type Estado, type Hueco, type Pago, type Tarea } from './datos'
import { ICONOS, Tareas } from './Tareas'
import { aHash, type Ir, type Ruta } from './ruta'

const suma = (v: number[]) => v.reduce((n, x) => n + x, 0)
const corto = (n: number) => n >= 1e6 ? `${(n / 1e6).toLocaleString('es-AR', { maximumFractionDigits: 1 })} M` : n ? `${Math.round(n / 1000)} mil` : '0'
export const claseDe = (x: Hueco) => `h-${x.tipo}${x.est ? ` e-${x.est}` : ''}`
export const link = (ir: Ir, r: Ruta) => ({ href: aHash(r), onClick: (e: React.MouseEvent) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); ir(r) } })

/** Hoy tiene dos solapas: el resumen y la lista entera de lo que falta resolver. */
export function CabHoy({ sec, n, now, ir }: { sec: 'hoy' | 'pendientes'; n: number; now: Date; ir: Ir }) {
  const t = today(now), f = fromIso(t)
  return <><header className="pn-cab"><h1>Hoy</h1><p>{WEEKDAYS_LONG[f.getDay()]} {f.getDate()} de {monthName(t.slice(0, 7))}</p></header>
    <Tabs items={[{ id: 'hoy', label: 'Resumen' }, { id: 'pendientes', label: 'Pendientes', badge: n }]} value={sec} onChange={(x) => ir({ sec: x }, true)} /></>
}
export function Hoy({ s, g, b, c, now, lista, pagos, ir }: { s: Estado; g: Gym; b: Bar; c: Club; now: Date; lista: Tarea[]; pagos: Pago[]; ir: Ir }) {
  const t = today(now), [dia, setDia] = useState<string | null>(null)
  const dias = useMemo(() => {
    const by = new Map<string, number[]>(Array.from({ length: 7 }, (_, i) => [iso(addDays(fromIso(t), i - 6)), [0, 0, 0]]))
    for (const p of pagos) { const v = by.get(iso(new Date(p.at))); if (v) v[p.lugar] += p.monto }
    return [...by].map(([d, v]) => ({ d, v }))
  }, [pagos, t])
  const hoy = dias[6], top = Math.max(1, ...dias.map((x) => suma(x.v))), ve = dias.find((x) => x.d === dia) ?? hoy
  const salio = suma(salidas(s, b, t, t).map((x) => x.monto))
  const conElla = profesCon(g).flatMap((p) => slotsProfe(g, p.id).filter((x) => slotOnAt(t, x, now) && !closedFor(g, t, x)).map((x) => `${takenAt(g, t, x)} de ${capDe(g, x)} con ${p.name.split(' ')[0]}`))
  const slot = g.settings.days.includes(now.getDay()) ? currentSlot(now) : null, caja = openCaja(b), esperan = ordersOf(b).filter((o) => o.state === 'nuevo').length, listos = ordersOf(b).filter((o) => o.state === 'listo').length
  return <>
    <div className="pn-hoy">
      <section className="pn-urge" aria-labelledby="pn-urge">
        <header><h2 id="pn-urge">Lo más urgente</h2>{lista.length > 3 && <a {...link(ir, { sec: 'pendientes' })}>Ver las {lista.length}<ArrowRight size={18} aria-hidden /></a>}</header>
        {lista.length ? <Tareas lista={lista.slice(0, 3)} c={c} now={now} ir={ir} /> : <p className="pn-nada"><Check size={26} aria-hidden /><span><strong>Está todo al día</strong><small>No queda nada por cobrar, avisar ni resolver.</small></span></p>}
      </section>
      <section className="pn-ahora" aria-labelledby="pn-ahora">
        <h2 id="pn-ahora">Ahora y lo que sigue</h2>
        <ul>
          {COURTS.map((k) => { const x = lineaDe(s, k.id, now), a = x.ahora?.x, sig = x.sigue; return (
            <li key={k.id}><a {...link(ir, { sec: 'agenda', q: t })}>
              <strong>{k.name}</strong>
              <span className="pn-ahora-t"><b className={a && a.tipo !== 'libre' ? `${claseDe(a)} on` : ''}>{!a ? (x.sigue ? 'Libre' : 'Terminó por hoy') : a.tipo === 'libre' ? 'Libre ahora' : a.tipo === 'cerrada' ? `Cerrada, ${a.sub.toLowerCase()}` : `${a.quien}, hasta las ${x.hasta}`}</b>
                <small>{sig ? `Sigue ${sig.h}, ${sig.x.tipo === 'cerrada' ? 'cerrada' : sig.x.quien}` : 'No queda nada anotado para hoy'}</small></span>
              <span className="pn-tira" aria-hidden>{x.l.map((y) => <i key={y.h} className={`${claseDe(y.x)}${slotOver(t, y.h, 90, now) ? ' ya' : ''}${slotLive(t, y.h, 90, now) ? ' on' : ''}`} />)}</span>
              <ChevronRight size={18} aria-hidden /></a></li>) })}
          <li><a {...link(ir, { sec: 'gimnasio' })}><strong>Gimnasio</strong><span className="pn-ahora-t">{slot ? <><b>{takenAt(g, t, slot)} de {g.settings.capacity}</b><small>{slotOnAt(t, slot, now) ? 'Ahora' : 'Sigue'}, de {slotText(slot)}{conElla.length ? `. Además, ${conElla.join(' y ')}` : ''}</small></> : <b>{g.settings.days.includes(now.getDay()) ? 'Terminó por hoy' : 'Hoy no abre'}</b>}</span>
            <span className="pn-tira is-cupo" aria-hidden>{slot && <i style={{ transform: `scaleX(${Math.min(1, takenAt(g, t, slot) / g.settings.capacity)})` }} />}</span><ChevronRight size={18} aria-hidden /></a></li>
          <li><a {...link(ir, { sec: 'confiteria', sub: esperan || listos ? 'pedidos' : 'vender' })}><strong>Confitería</strong><span className="pn-ahora-t"><b>{esperan ? plural(esperan, 'pedido para preparar', 'pedidos para preparar') : listos ? plural(listos, 'pedido para entregar', 'pedidos para entregar') : caja ? 'Sin pedidos en espera' : 'Caja cerrada'}</b>
            <small>{b.tabs.length ? plural(b.tabs.length, 'cuenta abierta', 'cuentas abiertas') : 'Sin cuentas abiertas'}</small></span><span className="pn-tira is-nada" aria-hidden /><ChevronRight size={18} aria-hidden /></a></li>
        </ul>
      </section>
      <section className="pn-entro" aria-labelledby="pn-entro">
        <h2 id="pn-entro">Entró hoy</h2>
        <b className="pn-total">{money(suma(hoy.v))}</b>
        <div className="pn-reparto" aria-hidden>{hoy.v.map((y, i) => y > 0 && <i key={i} className={`c${i}`} style={{ flexGrow: y }} />)}</div>
        <ul>{hoy.v.map((y, i) => { const I = ICONOS[i]; return <li key={i}><a {...link(ir, { sec: 'plata', q: `${t}|${i}` })}><i className={`c${i}`} aria-hidden /><I size={18} />{LUGARES[i]}<b>{money(y)}</b></a></li> })}</ul>
        <p>{salio ? `Salieron ${money(salio)} entre gastos y devoluciones. ` : ''}Ayer entraron {money(suma(dias[5].v))} en todo el día.</p>
      </section>
      <section className="pn-semana" aria-labelledby="pn-semana">
        <h2 id="pn-semana">Últimos 7 días</h2>
        <div role="group" aria-label="Elegí un día">{dias.map((x) => { const sm = suma(x.v); return (
          <button key={x.d} type="button" aria-pressed={x === ve} aria-label={`${x.d === t ? 'Hoy' : fmtDay(x.d)}, ${money(sm)}`} onClick={() => setDia(x.d)}>
            <small>{corto(sm)}</small><span><i style={{ height: `${(sm / top) * 100}%` }}>{x.v.map((y, i) => y > 0 && <u key={i} className={`c${i}`} style={{ flexGrow: y }} />)}</i></span><b>{x.d === t ? 'Hoy' : WEEKDAYS[fromIso(x.d).getDay()]}</b>
          </button>) })}</div>
        <a className="pn-dia" aria-live="polite" {...link(ir, { sec: 'plata', q: ve.d })}><strong>{ve.d === t ? 'Hoy' : fmtDay(ve.d)}</strong><b>{money(suma(ve.v))}</b><ChevronRight size={18} aria-hidden /></a>
      </section>
    </div>
  </>
}
