import { useMemo, useState } from 'react'
import { Banknote, CircleAlert, MessageCircle, RotateCcw, CalendarDays, TrendingUp, HelpCircle } from 'lucide-react'
import {
  COURTS, POLICIES, WEEK_ORDER, actions, addDays, fmtDay, fromIso, money, occurrencesInWeek, paidCount, payKey, share, startOfWeek, useStore,
  TIMES, iso, type UnpaidPolicy,
} from '../store'
import { CountUp, Ring, initials, useReveal, waLink } from '../ui'

export default function Admin() {
  const { bookings, payments, settings } = useStore()
  const [tab, setTab] = useState<'deben' | 'agenda' | 'ajustes'>('deben')
  const ref = useReveal<HTMLDivElement>([tab])
  const each = share(settings)
  const ws = startOfWeek()
  const today = new Date()

  const data = useMemo(() => {
    const occ = bookings.flatMap((b) => occurrencesInWeek(b, ws).map((date) => ({ b, date, n: paidCount(payments, b, date) })))
    const collected = occ.reduce((s, o) => s + o.n * each, 0)
    const expected = occ.length * 4 * each
    const debtors = occ
      .filter((o) => fromIso(o.date) <= today)
      .flatMap((o) => o.b.players.map((p, i) => ({ ...o, p, i })).filter((x) => !payments[payKey(x.b.id, x.date, x.i)]))
    const slotsWeek = COURTS.length * TIMES.length * 7
    return { occ, collected, expected, debtors, complete: occ.filter((o) => o.n === 4).length, occupancy: Math.round((occ.length / slotsWeek) * 100) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookings, payments, each])

  const fmtMoney = useMemo(() => (n: number) => money(n), [])
  const fmtPct = useMemo(() => (n: number) => `${n}%`, [])
  const fmtInt = useMemo(() => (n: number) => `${n}`, [])

  return (
    <div ref={ref} className="view admin">
      <header className="view-head" data-anim>
        <h1 className="view-title">Panel de Vivi</h1>
        <p className="muted">Semana del {fmtDay(iso(ws))} al {fmtDay(iso(addDays(ws, 6)))}</p>
      </header>

      <div className="kpis" data-anim>
        <div className="kpi kpi-main">
          <small>Cobrado esta semana</small>
          <strong><CountUp value={data.collected} format={fmtMoney} /></strong>
          <div className="bar"><span style={{ width: `${(data.collected / Math.max(1, data.expected)) * 100}%` }} /></div>
          <small className="muted">de {money(data.expected)} esperados</small>
        </div>
        <div className="kpi">
          <CircleAlert size={18} />
          <strong><CountUp value={data.debtors.length * each} format={fmtMoney} /></strong>
          <small>Deuda vencida</small>
        </div>
        <div className="kpi">
          <CalendarDays size={18} />
          <strong><CountUp value={data.complete} format={fmtInt} />/{data.occ.length}</strong>
          <small>Turnos con los 4 pagos</small>
        </div>
        <div className="kpi">
          <TrendingUp size={18} />
          <strong><CountUp value={data.occupancy} format={fmtPct} /></strong>
          <small>Ocupación con turnos fijos</small>
        </div>
      </div>

      <div className="tabs" role="tablist" data-anim>
        {(['deben', 'agenda', 'ajustes'] as const).map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>
            {t === 'deben' ? `Quién debe (${data.debtors.length})` : t === 'agenda' ? 'Agenda' : 'Ajustes'}
          </button>
        ))}
      </div>

      {tab === 'deben' && (
        <section data-anim>
          {data.debtors.length === 0 ? (
            <p className="empty">Nadie debe nada. Semana perfecta.</p>
          ) : (
            <ul className="debtors">
              {data.debtors.map((d) => (
                <li key={`${d.b.id}${d.date}${d.i}`} className="card">
                  <span className="avatar" data-i={d.i}>{initials(d.p.name)}</span>
                  <div className="pname">
                    <strong>{d.p.name}</strong>
                    <small>{d.b.group}, {fmtDay(d.date)} a las {d.b.time}</small>
                  </div>
                  <strong className="owe">{money(each)}</strong>
                  <div className="row-actions">
                    <a className="icon-btn wa" target="_blank" rel="noreferrer" aria-label={`Recordar por WhatsApp a ${d.p.name}`}
                      href={waLink(d.p.phone, `Hola ${d.p.name.split(' ')[0]}, te recordamos que quedó pendiente tu parte del turno del ${fmtDay(d.date)} (${money(each)}). ¡Gracias!`)}>
                      <MessageCircle size={18} />
                    </a>
                    <button className="btn btn-sm btn-ghost-dark" onClick={() => actions.pay(d.b.id, d.date, d.i, 'efectivo')}>
                      <Banknote size={16} /> Cobré en efectivo
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {tab === 'agenda' && (
        <section data-anim className="agenda">
          {WEEK_ORDER.map((wd) => {
            const date = iso(addDays(ws, (wd + 6) % 7))
            const items = data.occ.filter((o) => o.date === date).sort((a, b) => a.b.time.localeCompare(b.b.time))
            if (!items.length) return null
            return (
              <div key={wd} className="agenda-day">
                <h3>{fmtDay(date)}</h3>
                {items.map((o) => (
                  <div key={o.b.id} className="agenda-item card">
                    <span className="time">{o.b.time}</span>
                    <div className="pname">
                      <strong>{o.b.group}</strong>
                      <small>{COURTS.find((c) => c.id === o.b.courtId)!.name}</small>
                    </div>
                    <div className="mini-players">
                      {o.b.players.map((p, i) => (
                        <span key={i} className={`dot ${payments[payKey(o.b.id, o.date, i)] ? 'ok' : ''}`} title={p.name} />
                      ))}
                    </div>
                    <Ring n={o.n} size={44} />
                  </div>
                ))}
              </div>
            )
          })}
        </section>
      )}

      {tab === 'ajustes' && (
        <section data-anim className="settings">
          <label className="field">
            <span>Precio del turno (90 minutos)</span>
            <input type="number" inputMode="numeric" min={0} step={1000} value={settings.pricePerSlot}
              onChange={(e) => actions.settings({ pricePerSlot: Math.max(0, Number(e.target.value) || 0) })} />
            <em className="hint">Cada jugador paga {money(each)}.</em>
          </label>

          <fieldset className="policy">
            <legend>Si alguno no paga a tiempo…</legend>
            {(Object.keys(POLICIES) as UnpaidPolicy[]).map((k) => (
              <label key={k} className={`policy-opt ${settings.policy === k ? 'on' : ''}`}>
                <input type="radio" name="policy" checked={settings.policy === k} onChange={() => actions.settings({ policy: k })} />
                <div><strong>{POLICIES[k].title}</strong><small>{POLICIES[k].desc}</small></div>
              </label>
            ))}
          </fieldset>

          <label className="field">
            <span>Plazo para pagar</span>
            <select value={settings.deadlineHours} onChange={(e) => actions.settings({ deadlineHours: Number(e.target.value) })}>
              {[2, 6, 12, 24, 48].map((h) => <option key={h} value={h}>Hasta {h} horas antes del turno</option>)}
            </select>
          </label>

          <div className="note card">
            <HelpCircle size={20} />
            <p><strong>Para charlar con Vivi:</strong> qué pasa cuando uno de los 4 no paga. Dejamos las tres opciones listas para que elija la que prefiera.</p>
          </div>

          <button className="btn btn-ghost-dark" onClick={() => actions.reset()}><RotateCcw size={16} /> Reiniciar datos de la demo</button>
        </section>
      )}
    </div>
  )
}

