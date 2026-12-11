import { useMemo, useState } from 'react'
import { Banknote, ChevronLeft, ChevronRight, MessageCircle, RotateCcw, HelpCircle } from 'lucide-react'
import {
  COURTS, POLICIES, WEEK_ORDER, actions, addDays, fmtDay, money, occurrencesInWeek, paidCount, payKey, share, startOfWeek, useStore,
  iso, isOverdue, paidAmount, type UnpaidPolicy,
  playerAt,
} from '../store'
import { CountUp, initials, useReveal, waLink } from '../ui'
import { CourtProgress } from '../fx'
import { Groups, Movements } from './AdminLists'

type Tab = 'deben' | 'movimientos' | 'grupos' | 'agenda' | 'ajustes'
const TABS: Tab[] = ['deben', 'movimientos', 'grupos', 'agenda', 'ajustes']
type Debt = { bookingId: string; group: string; date: string; time: string; i: number }
type Debtor = { name: string; phone: string; i: number; debts: Debt[] }

export default function Admin() {
  const store = useStore()
  const { bookings, payments, settings } = store
  const [tab, setTab] = useState<Tab>('deben')
  const [week, setWeek] = useState(0)
  const [open, setOpen] = useState<string | null>(null)
  const ref = useReveal<HTMLDivElement>([tab, week])
  const each = share(settings)
  const ws = addDays(startOfWeek(), week * 7)

  const data = useMemo(() => {
    const occ = bookings.flatMap((b) => occurrencesInWeek(b, ws).map((date) => ({ b, date, n: paidCount(payments, b, date) })))
    const collected = occ.reduce((s, o) => s + o.b.players.reduce((t, _, i) => t + paidAmount(payments[payKey(o.b.id, o.date, i)], settings), 0), 0)
    const expected = occ.length * 4 * each
    // Deuda vencida: fechas cuyo plazo de pago ya pasó, agrupada por jugador
    const map = new Map<string, Debtor>()
    for (const o of occ) {
      if (!isOverdue(o.date, o.b.time, settings)) continue
      o.b.players.forEach((_, i) => {
        const p = playerAt(store, o.b, o.date, i)
        if (!p || payments[payKey(o.b.id, o.date, i)]) return
        const k = `${p.name}|${p.phone}`
        if (!map.has(k)) map.set(k, { name: p.name, phone: p.phone, i, debts: [] })
        map.get(k)!.debts.push({ bookingId: o.b.id, group: o.b.group, date: o.date, time: o.b.time, i })
      })
    }
    const debtors = [...map.values()].sort((a, b) => b.debts.length - a.debts.length)
    const debtCount = debtors.reduce((n, d) => n + d.debts.length, 0)
    return { occ, collected, expected, debtors, debtCount, complete: occ.filter((o) => o.n === 4).length }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookings, payments, settings, week, store.subs, store.freed])

  const fmtMoney = useMemo(() => (n: number) => money(n), [])
  const fmtInt = useMemo(() => (n: number) => `${n}`, [])
  const weekLabel = week === 0 ? 'Esta semana' : week === -1 ? 'Semana pasada' : week === 1 ? 'Semana que viene' : `Semana del ${fmtDay(iso(ws))}`

  return (
    <div ref={ref} className="view admin">
      <header className="view-head" data-anim>
        <h1 className="view-title">Panel de Nexo 46</h1>
        <p className="muted">Del {fmtDay(iso(ws))} al {fmtDay(iso(addDays(ws, 6)))}</p>
      </header>

      <div className="week-nav" data-anim>
        <button className="icon-btn" onClick={() => setWeek((w) => w - 1)} aria-label="Semana anterior"><ChevronLeft /></button>
        <strong aria-live="polite">{weekLabel}</strong>
        <button className="icon-btn" onClick={() => setWeek((w) => w + 1)} aria-label="Semana siguiente"><ChevronRight /></button>
      </div>

      <div className="kpis" data-anim>
        <div className="kpi kpi-main">
          <small>Cobrado</small>
          <strong><CountUp value={data.collected} format={fmtMoney} /></strong>
          <div className="bar"><span style={{ width: `${(data.collected / Math.max(1, data.expected)) * 100}%` }} /></div>
          <small className="muted">de {money(data.expected)} esperados</small>
        </div>
        <div className="kpi">
          <strong><CountUp value={data.debtCount * each} format={fmtMoney} /></strong>
          <small>Deuda vencida</small>
        </div>
        <div className="kpi">
          <strong><CountUp value={data.complete} format={fmtInt} /><span className="kpi-of">/{data.occ.length}</span></strong>
          <small>Turnos confirmados</small>
        </div>
        <div className="kpi">
          <strong><CountUp value={bookings.length} format={fmtInt} /></strong>
          <small>Grupos con turno fijo</small>
        </div>
      </div>

      <div className="tabs" role="tablist" aria-label="Secciones del panel" data-anim
        onKeyDown={(e) => {
          const order = TABS
          const L = order.length
          const i = order.indexOf(tab)
          const n = e.key === 'ArrowRight' ? (i + 1) % L : e.key === 'ArrowLeft' ? (i + L - 1) % L : e.key === 'Home' ? 0 : e.key === 'End' ? L - 1 : -1
          if (n < 0) return
          e.preventDefault()
          setTab(order[n])
          requestAnimationFrame(() => document.getElementById(`tab-${order[n]}`)?.focus())
        }}>
        {TABS.map((t) => (
          <button key={t} id={`tab-${t}`} role="tab" aria-selected={tab === t} aria-controls={`panel-${t}`} tabIndex={tab === t ? 0 : -1}
            onClick={(e) => { setTab(t); e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' }) }}>
            {t === 'deben' ? `Quién debe (${data.debtors.length})` : t === 'movimientos' ? 'Movimientos' : t === 'grupos' ? `Grupos (${bookings.length})` : t === 'agenda' ? 'Agenda' : 'Ajustes'}
          </button>
        ))}
      </div>

      {tab === 'deben' && (
        <section data-anim role="tabpanel" id="panel-deben" aria-labelledby="tab-deben">
          {data.debtors.length === 0 ? (
            <p className="empty">Nadie debe nada esta semana.</p>
          ) : (
            <ul className="debtors">
              {data.debtors.map((d) => {
                const k = `${d.name}|${d.phone}`
                const total = d.debts.length * each
                const fechas = d.debts.map((x) => fmtDay(x.date)).join(', ')
                return (
                  <li key={k} className="card">
                    <span className="avatar" data-i={d.i}>{initials(d.name)}</span>
                    <button className="pname debtor-toggle" aria-expanded={open === k} onClick={() => setOpen(open === k ? null : k)}>
                      <strong>{d.name}</strong>
                      <small>{d.debts.length === 1 ? `${d.debts[0].group}, ${fmtDay(d.debts[0].date)} ${d.debts[0].time}` : `${d.debts.length} fechas: ${fechas}`}</small>
                    </button>
                    <strong className="owe">{money(total)}</strong>
                    <div className="row-actions">
                      <a className="icon-btn wa" target="_blank" rel="noreferrer" aria-label={`Recordar por WhatsApp a ${d.name}`}
                        href={waLink(d.phone, `Hola ${d.name.split(' ')[0]}, te recordamos que quedó pendiente tu parte del turno (${fechas}): ${money(total)}. ¡Gracias!`)}>
                        <MessageCircle size={18} />
                      </a>
                      <button className="btn btn-sm btn-ghost-dark" onClick={() => d.debts.forEach((x) => actions.pay(x.bookingId, x.date, x.i, 'efectivo'))}>
                        <Banknote size={16} /> Cobré en efectivo
                      </button>
                    </div>
                    {open === k && d.debts.length > 1 && (
                      <ul className="debt-detail">
                        {d.debts.map((x) => (
                          <li key={x.bookingId + x.date}>
                            <span>{x.group} · {fmtDay(x.date)} {x.time}</span>
                            <button className="btn btn-sm btn-ghost-dark" onClick={() => actions.pay(x.bookingId, x.date, x.i, 'efectivo')}>Cobrar {money(each)}</button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      )}

      {tab === 'movimientos' && <Movements />}
      {tab === 'grupos' && <Groups />}

      {tab === 'agenda' && (
        <section data-anim className="agenda" role="tabpanel" id="panel-agenda" aria-labelledby="tab-agenda">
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
                    <CourtProgress paid={o.b.players.map((_, i) => !!payments[payKey(o.b.id, o.date, i)])} names={o.b.players.map((_, i) => { const p = playerAt(store, o.b, o.date, i); return p ? initials(p.name) : '?' })} size={40} />
                  </div>
                ))}
              </div>
            )
          })}
        </section>
      )}

      {tab === 'ajustes' && (
        <section data-anim className="settings" role="tabpanel" id="panel-ajustes" aria-labelledby="tab-ajustes">
          <label className="field">
            <span>Precio del turno (90 minutos)</span>
            <PriceInput value={settings.pricePerSlot} />
            <em className="hint">Cada jugador paga {money(each)}. Los pagos ya hechos mantienen su monto.</em>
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
            <p><strong>Para definir con el club:</strong> qué pasa cuando uno de los 4 no paga. Dejamos las tres opciones listas para que elija la que prefiera.</p>
          </div>

          <button className="btn btn-ghost-dark" onClick={() => actions.reset()}><RotateCcw size={16} /> Reiniciar datos de la demo</button>
        </section>
      )}
    </div>
  )
}


/** Precio con validación: se aplica recién cuando es un número razonable (múltiplo de 4 para dividir parejo). */
function PriceInput({ value }: { value: number }) {
  const [draft, setDraft] = useState(String(value))
  const n = Number(draft)
  const err = !Number.isFinite(n) || n < 1000 ? 'Ingresá un precio de al menos $1.000.' : n % 4 ? 'Usá un precio divisible por 4 para que la división sea pareja.' : ''
  return (
    <>
      <input type="number" inputMode="numeric" min={1000} step={1000} value={draft} aria-invalid={!!err} aria-describedby={err ? 'err-price' : undefined}
        onChange={(e) => {
          setDraft(e.target.value)
          const v = Number(e.target.value)
          if (Number.isFinite(v) && v >= 1000 && v % 4 === 0) actions.settings({ pricePerSlot: v })
        }} />
      {err && <em className="field-err" id="err-price">{err}</em>}
    </>
  )
}
