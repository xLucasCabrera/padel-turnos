import { useState } from 'react'
import { Lock, RotateCcw } from 'lucide-react'
import { actions, fmtDay, iso, money, ymOf } from '../store'
import { MoneyInput } from '../ui'
import { today } from '../nexo/persist'
import { DayNav, Sure, dayLabel, hhmm, notify } from '../nexo/bits'
import { Cierre, Salidas, TieneQueHaber } from '../nexo/Cajon'
import { recepcionDe, type Club, type Estado, type Pago } from './datos'

/** La caja de recepción: canchas y gimnasio en el mismo cajón. Funciona igual que la de la barra. */
export function CajaRecepcion({ s, c, pagos }: { s: Estado; c: Club; pagos: Pago[] }) {
  const t = today(), [date, setDate] = useState(t)
  const x = recepcionDe(s, pagos, date), info = s.cash?.[date], mesCerrado = !!c.meses[ymOf(date)]
  const [abre, setAbre] = useState<number | ''>('')
  const past = [...s.closes].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 10), otro = !!x.cierre && x.cierre.expected !== x.debe
  return <>
    <DayNav date={date} max={t} onChange={(d) => { setDate(d); setAbre('') }} />
    <div className="nx-cols" key={date}>
      <div>
        <TieneQueHaber total={x.debe} visto={!!x.cierre} pie={x.otros ? `Por otros medios entraron ${money(x.otros)}: no están en el cajón.` : ''} filas={[['Arrancó con', x.abre], ['Canchas en efectivo', x.canchas], ['Gimnasio en efectivo', x.gym], ['Ingresos', x.entra], ['Gastos', -x.gasto], ['Retiros', -x.retiro], ['Devoluciones en efectivo', -x.devuelto]]} />
        {!x.cierre && !mesCerrado && <form className="nx-box pc-abre" onSubmit={(e) => { e.preventDefault(); if (abre === '') return; actions.cashInfo(date, { open: abre }); setAbre(''); notify(`La caja arrancó con ${money(abre)}`) }}>
          <label className="nx-f"><span>{info?.open === undefined ? 'Efectivo para arrancar' : `Arrancó con ${money(info.open)}. ¿Era otro monto?`}</span><MoneyInput value={abre} onChange={setAbre} placeholder="0" /></label>
          <button type="submit" className="nx-btn" disabled={abre === ''}>Guardar</button></form>}
        {!x.cierre && !mesCerrado && <Salidas hay={x.debe} moves={info?.moves ?? []} anotar={(kind, amount, text) => { actions.addCashMove(date, { kind, amount, text }); return true }} quitar={(id) => actions.removeCashMove(date, id)} />}
      </div>
      <div>
        {x.cierre ? <section className="nx-box pc-cerrada"><h2><Lock size={22} aria-hidden /> Caja cerrada</h2>
          <p>{hhmm(x.cierre.closedAt)} h. Contaron {money(x.cierre.counted)}{x.cierre.counted === x.cierre.expected ? ' y dio justo.' : `: ${x.cierre.counted > x.cierre.expected ? 'sobraron' : 'faltaron'} ${money(Math.abs(x.cierre.counted - x.cierre.expected))}.`}</p>
          {info?.note && <p className="nx-sub">{info.note}</p>}
          {otro && <p className="nx-err">Después del cierre cambió el efectivo: ahora tendría que haber {money(x.debe)}. Reabrila y contá de nuevo.</p>}
          {mesCerrado ? <p className="nx-sub">El mes ya está cerrado: esta caja no se puede tocar.</p> : <Sure className="nx-btn" yes="¿Reabrir la caja? Sí" onYes={() => { actions.openCash(date); notify('La caja quedó abierta') }}><RotateCcw size={18} aria-hidden /> Reabrir la caja</Sure>}</section>
          : mesCerrado ? <section className="nx-box pc-cerrada"><h2><Lock size={22} aria-hidden /> Mes cerrado</h2><p>Este día quedó sin cerrar la caja y el mes ya se cerró. Para cambiarlo, abrí el mes en El mes.</p></section>
          : <Cierre debe={x.debe} cerrar={(n, nota) => { actions.closeCash(date, x.debe, n, x.gym); if (nota) actions.cashInfo(date, { note: nota }); notify('Caja cerrada', () => { actions.openCash(date); notify('La caja sigue abierta') }) }} />}
        <section className="nx-box"><h2>Cierres anteriores</h2>{!past.length && <p className="nx-empty">Todavía no se cerró ninguna.</p>}
          <ul className="nx-list is-tight">{past.map((y) => { const d = y.counted - y.expected; return <li key={y.date}><span><strong>{dayLabel(y.date) === fmtDay(y.date) ? fmtDay(y.date) : `${dayLabel(y.date)}, ${fmtDay(y.date).toLowerCase()}`}</strong><small>Cerró {iso(new Date(y.closedAt)) === y.date ? '' : `el ${fmtDay(iso(new Date(y.closedAt))).toLowerCase()} `}a las {hhmm(y.closedAt)}</small></span><span className="nx-r"><b>{money(y.counted)}</b><small className={d ? 'is-bad' : ''}>{d ? `${d > 0 ? 'Sobraron' : 'Faltaron'} ${money(Math.abs(d))}` : 'Dio justo'}</small></span></li> })}</ul></section>
      </div>
    </div>
  </>
}
