import { useMemo, useState } from 'react'
import { AlertCircle, Banknote, CalendarDays, ChevronDown, ChevronLeft, ChevronRight, Flame, HelpCircle, ListChecks, MessageCircle, RotateCcw, Settings2, Users, Wallet } from 'lucide-react'
import {
  POLICIES, actions, addDays, fmtDay, money, occurrencesInWeek, paidCount, payKey, share, shareOn, startOfWeek, useStore,
  iso, isOverdue, paidAmount, type UnpaidPolicy,
  playerAt,
} from '../store'
import { WeekPicker } from '../WeekPicker'
import { CountUp, initials, useReveal, waLink } from '../ui'
import { Groups, Movements } from './AdminLists'
import { Agenda, CashDay, Occupancy } from './AdminOps'

type Tab = 'deben' | 'agenda' | 'caja' | 'movimientos' | 'grupos' | 'ocupacion' | 'ajustes'
type Debt = { bookingId: string; group: string; date: string; time: string; i: number }
type Debtor = { name: string; phone: string; i: number; debts: Debt[] }

export default function Admin() {
  const store = useStore()
  const { bookings, payments, settings } = store
  // Secciones abiertas: se recuerdan en este dispositivo
  const [openSet, setOpenSet] = useState<Tab[]>(() => { try { const v = JSON.parse(localStorage.getItem('nexo46-panel') || '["deben"]'); return Array.isArray(v) ? v.filter((x): x is Tab => typeof x === 'string') : ['deben'] } catch { return ['deben'] } })
  const isOpen = (t: Tab) => openSet.includes(t)
  const toggle = (t: Tab) => setOpenSet((s) => { const n = s.includes(t) ? s.filter((x) => x !== t) : [...s, t]; try { localStorage.setItem('nexo46-panel', JSON.stringify(n)) } catch {} ; return n })
  const [week, setWeek] = useState(0)
  const [open, setOpen] = useState<string | null>(null)
  const ref = useReveal<HTMLDivElement>([])
  const each = share(settings)
  const ws = addDays(startOfWeek(), week * 7)

  const data = useMemo(() => {
    const occ = bookings.flatMap((b) => occurrencesInWeek(b, ws).map((date) => ({ b, date, n: paidCount(payments, b, date) })))
    const collected = occ.reduce((s, o) => s + o.b.players.reduce((t, _, i) => t + paidAmount(payments[payKey(o.b.id, o.date, i)], settings), 0), 0)
    // Turnos sueltos de la semana
    const wEnd = iso(addDays(ws, 6)), wStart = iso(ws)
    const weekSingles = store.singles.filter((x) => x.date >= wStart && x.date <= wEnd)
    const singlesCollected = weekSingles.reduce((n, x) => n + (x.payment ? x.payment.amount ?? x.price : 0), 0)
    const expected = occ.reduce((n, o) => n + 4 * shareOn(settings, o.date), 0) + weekSingles.reduce((n, x) => n + x.price, 0)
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
    const debtTotal = debtors.reduce((n, d) => n + d.debts.reduce((t, x) => t + shareOn(settings, x.date), 0), 0)
    return { occ, collected: collected + singlesCollected, expected, weekSingles, debtors, debtCount, debtTotal, complete: occ.filter((o) => o.n === 4).length }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookings, payments, settings, week, store.subs, store.freed, store.singles, store.blocks])

  const today = useMemo(() => {
    const t = iso(new Date())
    let cash = 0, mp = 0
    const add = (p?: { paidAt: string; method: string; amount?: number }, fallback = 0) => {
      if (!p || iso(new Date(p.paidAt)) !== t) return
      if (p.method === 'efectivo') cash += p.amount ?? fallback; else mp += p.amount ?? fallback
    }
    Object.values(payments).forEach((p) => add(p, each))
    store.singles.forEach((x) => add(x.payment, x.price))
    return { cash, mp }
  }, [payments, store.singles, each])

  const fmtMoney = useMemo(() => (n: number) => money(n), [])
  const fmtInt = useMemo(() => (n: number) => `${n}`, [])
  const weekLabel = week === 0 ? 'Esta semana' : week === -1 ? 'Semana pasada' : week === 1 ? 'Semana que viene' : `Semana del ${fmtDay(iso(ws))}`

  return (
    <div ref={ref} className="view admin">
      <header className="admin-bar" data-anim>
        <div>
          <h1 className="view-title" tabIndex={-1}>Panel</h1>
          <p className="muted">Del {fmtDay(iso(ws))} al {fmtDay(iso(addDays(ws, 6)))}</p>
        </div>
        <div className="week-nav compact">
          <button className="icon-btn" onClick={() => setWeek((w) => w - 1)} aria-label="Semana anterior"><ChevronLeft /></button>
          <WeekPicker week={week} onChange={setWeek} />
          <button className="icon-btn" onClick={() => setWeek((w) => w + 1)} aria-label="Semana siguiente"><ChevronRight /></button>
        </div>
      </header>

      <div className="kpis" data-anim>
        <div className="kpi kpi-main">
          <small>Cobrado</small>
          <strong><CountUp value={data.collected} format={fmtMoney} /></strong>
          <div className="bar"><span style={{ width: `${(data.collected / Math.max(1, data.expected)) * 100}%` }} /></div>
          <small className="muted">de {money(data.expected)} esperados</small>
        </div>
        <div className={`kpi ${data.debtTotal ? 'kpi-bad' : ''}`}>
          <strong><CountUp value={data.debtTotal} format={fmtMoney} /></strong>
          <small>Deuda vencida</small>
        </div>
        <div className="kpi">
          <strong><CountUp value={data.complete} format={fmtInt} /><span className="kpi-of">/{data.occ.length}</span></strong>
          <small>Turnos fijos confirmados</small>
        </div>
        <div className="kpi">
          <strong><CountUp value={bookings.length} format={fmtInt} /></strong>
          <small>Grupos con turno fijo</small>
        </div>
      </div>

      <div className="acc-list">
        <Section id="deben" icon={AlertCircle} title="Quién debe" tone={data.debtors.length ? 'bad' : 'ok'} open={isOpen('deben')} onToggle={() => toggle('deben')}
          summary={data.debtors.length ? `${data.debtors.length} ${data.debtors.length === 1 ? 'persona' : 'personas'} · ${money(data.debtTotal)} vencido` : 'Nadie debe esta semana'}>
          {data.debtors.length === 0 ? (
            <p className="empty">Nadie debe nada esta semana.</p>
          ) : (
            <ul className="debtors">
              {data.debtors.map((d) => {
                const k = `${d.name}|${d.phone}`
                const total = d.debts.reduce((t, x) => t + shareOn(settings, x.date), 0)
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
                            <button className="btn btn-sm btn-ghost-dark" onClick={() => actions.pay(x.bookingId, x.date, x.i, 'efectivo')}>Cobrar {money(shareOn(settings, x.date))}</button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </Section>

        <Section id="agenda" icon={CalendarDays} title="Agenda" open={isOpen('agenda')} onToggle={() => toggle('agenda')}
          summary={`${data.occ.length + data.weekSingles.length} turnos · ${weekLabel.toLowerCase()}`}>
          <Agenda ws={ws} occ={data.occ} />
        </Section>

        <Section id="caja" icon={Wallet} title="Caja del día" open={isOpen('caja')} onToggle={() => toggle('caja')}
          summary={`Hoy: ${money(today.cash)} en efectivo · ${money(today.cash + today.mp)} en total`}>
          <CashDay />
        </Section>

        <Section id="movimientos" icon={ListChecks} title="Movimientos" open={isOpen('movimientos')} onToggle={() => toggle('movimientos')}
          summary="Todo lo que pasó, con buscador, filtros y descarga">
          <Movements />
        </Section>

        <Section id="grupos" icon={Users} title="Grupos" open={isOpen('grupos')} onToggle={() => toggle('grupos')}
          summary={`${bookings.length} grupos con turno fijo`}>
          <Groups />
        </Section>

        <Section id="ocupacion" icon={Flame} title="Ocupación" open={isOpen('ocupacion')} onToggle={() => toggle('ocupacion')}
          summary="Qué horarios se llenan y cuáles quedan vacíos">
          <Occupancy />
        </Section>

        <Section id="ajustes" icon={Settings2} title="Ajustes" open={isOpen('ajustes')} onToggle={() => toggle('ajustes')}
          summary={`${money(settings.pricePerSlot)} el turno · ${POLICIES[settings.policy].title.toLowerCase()}`}>
          <div className="settings">
          <label className="field">
            <span>Precio del turno (90 minutos)</span>
            <PriceInput key={settings.pricePerSlot} value={settings.pricePerSlot} />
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
          </div>
        </Section>
      </div>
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
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => { if (!err && n !== value) actions.settings({ pricePerSlot: n }) }}
        onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }} />
      {err && <em className="field-err" id="err-price">{err}</em>}
    </>
  )
}

function Section({ id, icon: Icon, title, summary, tone, open, onToggle, children }: {
  id: string; icon: typeof AlertCircle; title: string; summary: string; tone?: 'bad' | 'ok'; open: boolean; onToggle: () => void; children: React.ReactNode
}) {
  return (
    <section className={`acc card ${open ? 'open' : ''} ${tone ?? ''}`} data-anim>
      <h2 className="acc-h">
        <button id={`acc-btn-${id}`} aria-expanded={open} aria-controls={`acc-${id}`} onClick={onToggle}>
          <span className="acc-icon" aria-hidden><Icon size={20} /></span>
          <span className="acc-title"><strong>{title}</strong><small>{summary}</small></span>
          <ChevronDown className="acc-chev" size={22} aria-hidden />
        </button>
      </h2>
      <div className="acc-body" id={`acc-${id}`} role="region" aria-labelledby={`acc-btn-${id}`} hidden={!open}>
        {open && children}
      </div>
    </section>
  )
}
