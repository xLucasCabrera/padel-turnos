import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import gsap from 'gsap'
import { AlertCircle, Banknote, CalendarDays, ChevronDown, ChevronLeft, ChevronRight, Flame, HelpCircle, ListChecks, MessageCircle, RotateCcw, Settings2, Users, Wallet } from 'lucide-react'
import {
  POLICIES, actions, addDays, fmtDay, money, occurrencesInWeek, paidCount, payKey, share, shareOn, startOfWeek, useStore,
  iso, paidAmount, addMonths, ymOf, monthDue, monthOverdue, monthName, type UnpaidPolicy,
  playerAt,
} from '../store'
import { WeekPicker } from '../WeekPicker'
import { CountUp, initials, reduced, useReveal, waLink } from '../ui'
import { Groups, Movements } from './AdminLists'
import { Agenda, CashDay, Occupancy } from './AdminOps'

type Tab = 'deben' | 'agenda' | 'caja' | 'movimientos' | 'grupos' | 'ocupacion' | 'ajustes'
type Debt = { bookingId: string; group: string; ym: string; i: number; amount: number; count: number }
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
    // Deuda vencida: cuotas de meses cuyo plazo ya pasó (vence antes del primer turno del mes), agrupada por jugador
    const map = new Map<string, Debtor>()
    const months = [...new Set([addMonths(ymOf(iso(ws)), -1), ymOf(iso(ws)), ymOf(iso(addDays(ws, 6)))])]
    for (const b of bookings) for (const ym of months) {
      if (!monthOverdue(b, ym, settings)) continue
      b.players.forEach((_, i) => {
        const due = monthDue(store, b, ym, i)
        if (!due.length) return
        const p = playerAt(store, b, due[0], i)
        if (!p) return
        const k = `${p.name}|${p.phone}`
        if (!map.has(k)) map.set(k, { name: p.name, phone: p.phone, i, debts: [] })
        map.get(k)!.debts.push({ bookingId: b.id, group: b.group, ym, i, count: due.length, amount: due.reduce((t, d) => t + shareOn(settings, d), 0) })
      })
    }
    const debtors = [...map.values()].sort((a, b) => b.debts.length - a.debts.length)
    const debtCount = debtors.reduce((n, d) => n + d.debts.length, 0)
    const debtTotal = debtors.reduce((n, d) => n + d.debts.reduce((t, x) => t + x.amount, 0), 0)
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
          summary={data.debtors.length ? `${data.debtors.length} ${data.debtors.length === 1 ? 'persona' : 'personas'} · ${money(data.debtTotal)} vencido` : 'Nadie debe cuotas vencidas'}>
          {data.debtors.length === 0 ? (
            <p className="empty">Nadie debe cuotas vencidas.</p>
          ) : (
            <ul className="debtors">
              {data.debtors.map((d) => {
                const k = `${d.name}|${d.phone}`
                const total = d.debts.reduce((t, x) => t + x.amount, 0)
                const fechas = d.debts.map((x) => `${monthName(x.ym)}${d.debts.length > 1 ? ` (${x.group})` : ''}`).join(', ')
                return (
                  <li key={k} className="card">
                    <span className="avatar" data-i={d.i}>{initials(d.name)}</span>
                    <button className="pname debtor-toggle" aria-expanded={open === k} onClick={() => setOpen(open === k ? null : k)}>
                      <strong>{d.name}</strong>
                      <small>{d.debts.length === 1 ? `${d.debts[0].group} · cuota de ${monthName(d.debts[0].ym)} (${d.debts[0].count} turnos)` : `${d.debts.length} cuotas: ${fechas}`}</small>
                    </button>
                    <strong className="owe">{money(total)}</strong>
                    <div className="row-actions">
                      <a className="icon-btn wa" target="_blank" rel="noreferrer" aria-label={`Recordar por WhatsApp a ${d.name}`}
                        href={waLink(d.phone, `Hola ${d.name.split(' ')[0]}, te recordamos que quedó pendiente tu cuota de ${fechas}: ${money(total)}. ¡Gracias!`)}>
                        <MessageCircle size={18} />
                      </a>
                      <button className="btn btn-sm btn-ghost-dark" onClick={() => d.debts.forEach((x) => actions.payMonth(x.bookingId, x.ym, x.i, 'efectivo'))}>
                        <Banknote size={16} /> Cobré en efectivo
                      </button>
                    </div>
                    {open === k && d.debts.length > 1 && (
                      <ul className="debt-detail">
                        {d.debts.map((x) => (
                          <li key={x.bookingId + x.ym}>
                            <span>{x.group} · {monthName(x.ym)} · {x.count} turnos</span>
                            <button className="btn btn-sm btn-ghost-dark" onClick={() => actions.payMonth(x.bookingId, x.ym, x.i, 'efectivo')}>Cobrar {money(x.amount)}</button>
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
            <em className="hint">Cada jugador paga {money(each)} por turno, todo el mes junto (ej. 8 turnos = {money(each * 8)}). Los pagos ya hechos mantienen su monto.</em>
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
              {[2, 6, 12, 24, 48].map((h) => <option key={h} value={h}>Hasta {h} horas antes del primer turno del mes</option>)}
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
  // El contenido se queda montado mientras se cierra, y la altura se anima (sin saltos de lo que está abajo)
  const [mounted, setMounted] = useState(open)
  const body = useRef<HTMLDivElement>(null)
  const first = useRef(true)
  useLayoutEffect(() => {
    if (first.current) { first.current = false; return }
    if (open) setMounted(true)
  }, [open])
  useLayoutEffect(() => {
    const el = body.current
    if (!el || first.current) return
    if (reduced()) { if (!open) setMounted(false); return }
    if (open && mounted) {
      const t = gsap.fromTo(el, { height: 0, opacity: 0.4, overflow: 'hidden' }, { height: 'auto', opacity: 1, duration: 0.32, ease: 'power3.out', clearProps: 'height,opacity,overflow' })
      return () => { t.kill() }
    }
    if (!open && mounted) {
      const t = gsap.to(el, { height: 0, opacity: 0, overflow: 'hidden', duration: 0.22, ease: 'power3.inOut', onComplete: () => { setMounted(false); gsap.set(el, { clearProps: 'height,opacity,overflow' }) } })
      return () => { t.kill() }
    }
  }, [open, mounted])
  return (
    <section className={`acc card ${open ? 'open' : ''} ${tone ?? ''}`} data-anim>
      <h2 className="acc-h">
        <button id={`acc-btn-${id}`} aria-expanded={open} aria-controls={`acc-${id}`} onClick={onToggle}>
          <span className="acc-icon" aria-hidden><Icon size={20} /></span>
          <span className="acc-title"><strong>{title}</strong><small>{summary}</small></span>
          <ChevronDown className="acc-chev" size={22} aria-hidden />
        </button>
      </h2>
      <div ref={body} className="acc-body" id={`acc-${id}`} role="region" aria-labelledby={`acc-btn-${id}`} hidden={!open && !mounted}>
        {(open || mounted) && children}
      </div>
    </section>
  )
}
