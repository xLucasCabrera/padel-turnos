import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import gsap from 'gsap'
import { Flip } from 'gsap/Flip'
import { AlertCircle, Banknote, CalendarCheck, CalendarDays, ChevronDown, ChevronLeft, ChevronRight, Check, Flame, HelpCircle, ListChecks, MessageCircle, RotateCcw, Settings2, Users, Wallet } from 'lucide-react'
import {
  POLICIES, actions, addDays, fmtDay, money, occurrencesInWeek, paidCount, payKey, share, shareOn, startOfWeek, useStore,
  iso, paidAmount, addMonths, ymOf, debtsOf, debtText, turnStatus, normPhone, classPrice, type Debt, type UnpaidPolicy,
} from '../store'
import { WeekPicker } from '../WeekPicker'
import { CountUp, MoneyInput, shieldTaps, initials, reduced, useReveal, waLink } from '../ui'
import { Groups, Movements } from './AdminLists'
import { Agenda, CashDay, ConfirmButton, Occupancy } from './AdminOps'

gsap.registerPlugin(Flip)
/* PR5-01 En escritorio el Panel va en dos columnas (premium-escritorio.css PR4-04): al abrir o cerrar una tarjeta, todas
 * viajan a su lugar nuevo con GSAP Flip en vez de saltar. En el celular (una columna) sigue el despliegue de alto. */
const DESK = '(min-width: 900px)'
const flipMode = () => matchMedia(DESK).matches && !reduced()

type Tab = 'deben' | 'agenda' | 'caja' | 'movimientos' | 'grupos' | 'ocupacion' | 'ajustes'
type Debtor = { name: string; phone: string; i: number; debts: Debt[] }

export default function Admin() {
  const store = useStore()
  const { bookings, payments, settings } = store
  // Secciones abiertas: se recuerdan en este dispositivo
  const [openSet, setOpenSet] = useState<Tab[]>(() => { try { const v = JSON.parse(localStorage.getItem('nexo46-panel') || '["deben"]'); return Array.isArray(v) ? v.filter((x): x is Tab => typeof x === 'string') : ['deben'] } catch { return ['deben'] } })
  const isOpen = (t: Tab) => openSet.includes(t)
  const list = useRef<HTMLDivElement>(null)
  const flip = useRef<{ state: ReturnType<typeof Flip.getState>; h: number } | null>(null)
  const flipTl = useRef<gsap.core.Timeline | null>(null)
  const toggle = (t: Tab) => {
    const el = list.current
    if (el && flipMode()) {
      flipTl.current?.progress(1).kill() // un toque durante el viaje: termina el anterior y arranca desde ahí
      flip.current = { state: Flip.getState(el.querySelectorAll(':scope > .acc')), h: el.offsetHeight }
    }
    setOpen2(t)
  }
  useLayoutEffect(() => {
    const f = flip.current, el = list.current
    flip.current = null
    if (!f || !el) return
    el.classList.add('flipping')
    // Mientras viajan, las tarjetas van "sueltas" (absolute): la lista guarda el alto mayor para que la página no salte
    gsap.set(el, { minHeight: Math.max(f.h, el.offsetHeight) })
    const tl = Flip.from(f.state, {
      targets: el.querySelectorAll(':scope > .acc'), absolute: true, scale: false, duration: 0.46, ease: 'power2.inOut',
      onComplete: () => { gsap.set(el, { clearProps: 'minHeight' }); el.classList.remove('flipping') },
    })
    flipTl.current = tl
  }, [openSet])
  useEffect(() => () => { flipTl.current?.kill() }, [])
  const setOpen2 = (t: Tab) => setOpenSet((s) => { const n = s.includes(t) ? s.filter((x) => x !== t) : [...s, t]; try { localStorage.setItem('nexo46-panel', JSON.stringify(n)) } catch {} ; return n })
  const [week, setWeek] = useState(0)
  // Con el Panel abierto, el tiempo corre: vencimientos, turnos liberados y el día de la caja se actualizan solos
  const [tick, setTick] = useState(0)
  useEffect(() => { const id = window.setInterval(() => setTick((t) => t + 1), 60_000); return () => clearInterval(id) }, [])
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
    // Un turno liberado no se espera cobrar (si se vende, entra como turno suelto)
    const live = occ.filter((o) => turnStatus(store, o.b, o.date) !== 'released')
    const expected = live.reduce((n, o) => n + 4 * shareOn(settings, o.date), 0) + weekSingles.reduce((n, x) => n + x.price, 0)
    return { occ, live, collected: collected + singlesCollected, expected, weekSingles, complete: live.filter((o) => o.n === 4).length }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookings, payments, settings, week, store.subs, store.freed, store.singles, store.blocks, tick])

  // Quién debe: siempre al día de hoy (no cambia con la semana que se esté mirando)
  const debt = useMemo(() => {
    const map = new Map<string, Debtor>()
    for (const d of debtsOf(store)) {
      // La misma persona aunque su WhatsApp esté escrito distinto
      const k = normPhone(d.phone) ?? `${d.name}|${d.phone}`
      if (!map.has(k)) map.set(k, { name: d.name, phone: d.phone, i: d.i, debts: [] })
      map.get(k)!.debts.push(d)
    }
    const debtors = [...map.values()].sort((a, b) => b.debts.reduce((t, x) => t + x.amount, 0) - a.debts.reduce((t, x) => t + x.amount, 0))
    return { debtors, total: debtors.reduce((n, d) => n + d.debts.reduce((t, x) => t + x.amount, 0), 0) }
  }, [store, tick])
  // Cobro en efectivo: la fila muestra "Cobrado" un momento y recién después sale (así no queda otro botón bajo el dedo)
  const [paidRow, setPaidRow] = useState<string | null>(null)
  /* PR5-04 Durante ese momento los totales ya muestran la cuenta nueva, marcados como pendientes (se registra al
   * salir la fila). Antes quedaban ~1 s con el número viejo, como si el toque no hubiera hecho nada. */
  const [pend, setPend] = useState<{ amount: number; people: number } | null>(null)
  const collect = (k: string, debts: Debt[]) => {
    if (paidRow) return
    setPaidRow(k)
    setPend({ amount: debts.reduce((t, x) => t + x.amount, 0), people: 1 })
    if (navigator.vibrate && !reduced()) try { navigator.vibrate(10) } catch {}
    window.setTimeout(() => { debts.forEach((x) => actions.collect(x)); setPaidRow(null); setPend(null) }, reduced() ? 500 : 1100)
  }
  const debtShown = debt.total - (pend?.amount ?? 0)
  const debtorsShown = debt.debtors.length - (pend?.people ?? 0)

  const today = useMemo(() => {
    const t = iso(new Date())
    let cash = 0, mp = 0
    const add = (p?: { paidAt: string; method: string; amount?: number }, fallback = 0) => {
      if (!p || iso(new Date(p.paidAt)) !== t) return
      if (p.method === 'efectivo') cash += p.amount ?? fallback; else mp += p.amount ?? fallback
    }
    Object.values(payments).forEach((p) => add(p, each))
    store.singles.forEach((x) => add(x.payment, x.price))
    Object.values(store.signups).forEach((l) => l.forEach((x) => add(x.payment, x.payment?.amount ?? 0)))
    return { cash, mp }
  }, [payments, store.singles, store.signups, each])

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
          {/* P3-01 Porcentaje cobrado, como marcador */}
          <span className="kpi-pct" aria-hidden>{Math.min(100, Math.round((data.collected / Math.max(1, data.expected)) * 100))}<small>%</small></span>
          <div className="bar"><span style={{ width: `${(data.collected / Math.max(1, data.expected)) * 100}%` }} /></div>
          <small className="muted">de {money(data.expected)} esperados</small>
        </div>
        <div className={`kpi ${debt.total ? 'kpi-bad' : ''} ${pend ? 'is-pending' : ''}`}>
          <strong><CountUp value={debtShown} format={fmtMoney} /></strong>
          <small>Deuda vencida{pend && <span className="pend-tag" role="status">Registrando cobro</span>}</small>
        </div>
        <div className="kpi">
          <strong><CountUp value={data.complete} format={fmtInt} /><span className="kpi-of">/{data.live.length}</span></strong>
          <small>Turnos fijos confirmados</small>
          {/* P4-06 Ícono de celda, como marcador */}
          <span className="kpi-ico" aria-hidden><CalendarCheck size={18} /></span>
          {/* P3-02 Filete de avance: cuántos de los turnos fijos ya están confirmados */}
          <div className="bar kpi-line" aria-hidden><span style={{ width: `${(data.complete / Math.max(1, data.live.length)) * 100}%` }} /></div>
        </div>
        <div className="kpi">
          <strong><CountUp value={bookings.length} format={fmtInt} /></strong>
          <small>Grupos con turno fijo</small>
          <span className="kpi-ico" aria-hidden><Users size={18} /></span>
        </div>
      </div>

      <div className="acc-list" ref={list}>
        <Section id="deben" icon={AlertCircle} title="Quién debe" tone={debt.debtors.length ? 'bad' : 'ok'} open={isOpen('deben')} onToggle={() => toggle('deben')}
          summary={debtorsShown > 0 ? <span className={pend ? 'is-pending' : undefined}><b>{debtorsShown}</b> {debtorsShown === 1 ? 'persona' : 'personas'} · <b>{money(debtShown)}</b> vencido</span> : 'Nada vencido al día de hoy'}>
          {debt.debtors.length === 0 ? (
            <p className="empty">Nadie debe nada vencido al día de hoy.</p>
          ) : (
            <ul className={`debtors ${paidRow ? 'busy' : ''}`}>
              {debt.debtors.map((d) => {
                const k = `${d.name}|${d.phone}`
                const total = d.debts.reduce((t, x) => t + x.amount, 0)
                const one = d.debts.length === 1 ? d.debts[0] : null
                const detalle = d.debts.map((x) => `${debtText(x)}${d.debts.length > 1 && x.kind !== 'suelto' ? ` de ${x.group}` : ''}`).join(', ')
                const done = paidRow === k
                return (
                  <li key={k} className={`card ${done ? 'collected' : ''}`}>
                    <span className="avatar" data-i={d.i}>{initials(d.name)}</span>
                    <button className="pname debtor-toggle" aria-expanded={open === k} onClick={() => setOpen(open === k ? null : k)}>
                      <strong>{d.name}</strong>
                      <small>{one ? `${one.group} · ${debtText(one)}` : `${d.debts.length} deudas: ${detalle}`}</small>
                    </button>
                    <strong className="owe">{money(total)}</strong>
                    {done ? <p className="collected-msg" role="status"><Check size={18} /> Cobrado en efectivo: {money(total)}</p> : (
                    <div className="row-actions">
                      {d.phone && <a className="icon-btn wa" target="_blank" rel="noreferrer" aria-label={`Recordar por WhatsApp a ${d.name}`}
                        href={waLink(d.phone, `Hola ${d.name.split(' ')[0]}, te recordamos que quedó pendiente: ${detalle}. Total: ${money(total)}. ¡Gracias!`)}>
                        <MessageCircle size={18} />
                      </a>}
                      <button className="btn btn-sm btn-ghost-dark" onClick={() => collect(k, d.debts)}>
                        <Banknote size={16} /> Cobré en efectivo
                      </button>
                    </div>)}
                    {open === k && d.debts.length > 1 && !done && (
                      <ul className="debt-detail">
                        {d.debts.map((x) => (
                          <li key={x.id}>
                            <span>{x.group} · {debtText(x)}</span>
                            <button className="btn btn-sm btn-ghost-dark" onClick={() => { if (document.body.classList.contains('tap-shield')) return; actions.collect(x); shieldTaps() }}>Cobrar {money(x.amount)}</button>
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
          summary={<><b>{data.occ.length + data.weekSingles.length}</b> turnos · {weekLabel.toLowerCase()}</>}>
          <Agenda ws={ws} occ={data.occ} />
        </Section>

        <Section id="caja" icon={Wallet} title="Caja del día" open={isOpen('caja')} onToggle={() => toggle('caja')}
          summary={<span className={pend ? 'is-pending' : undefined}>Hoy <b>{money(today.cash + today.mp + (pend?.amount ?? 0))}</b> · {money(today.cash + (pend?.amount ?? 0))} efectivo</span>}>
          <CashDay />
        </Section>

        <Section id="movimientos" icon={ListChecks} title="Movimientos" open={isOpen('movimientos')} onToggle={() => toggle('movimientos')}
          summary="Buscador, filtros y descarga">
          <Movements />
        </Section>

        <Section id="grupos" icon={Users} title="Grupos" open={isOpen('grupos')} onToggle={() => toggle('grupos')}
          summary={<><b>{bookings.length}</b> grupos con turno fijo</>}>
          <Groups />
        </Section>

        <Section id="ocupacion" icon={Flame} title="Ocupación" open={isOpen('ocupacion')} onToggle={() => toggle('ocupacion')}
          summary="Qué horarios se llenan y cuáles no">
          <Occupancy />
        </Section>

        <Section id="ajustes" icon={Settings2} title="Ajustes" open={isOpen('ajustes')} onToggle={() => toggle('ajustes')}
          summary={<><b>{money(settings.pricePerSlot)}</b> el turno<span className="sr-only"> · </span><span className="acc-rule">{/* P4-04 La regla va en su propio renglón, como sello */}{POLICIES[settings.policy].title.toLowerCase()}</span></>}>
          <div className="settings">
          <label className="field">
            <span>Precio del turno (90 minutos)</span>
            <PriceInput key={settings.pricePerSlot} value={settings.pricePerSlot} />
            <em className="hint">Se cobra turno por turno: {money(settings.pricePerSlot)} entero o {money(each)} cada jugador. Un precio nuevo rige desde dentro de 3 días; lo ya pagado y lo que está por jugarse no cambia.</em>
          </label>

          <label className="field">
            <span>Precio de la clase (1 hora, por persona)</span>
            <ClassPriceInput key={classPrice(settings)} value={classPrice(settings)} />
          </label>

          <fieldset className="policy">
            <legend>Si a la hora límite el turno no está pago…</legend>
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
              {[2, 6, 12, 24, 48].map((h) => <option key={h} value={h}>Hasta {h} horas antes</option>)}
            </select>
            <em className="hint">Se cuenta antes de cada turno. A esa hora, lo que falte queda a nombre del titular.</em>
          </label>

          <div className="note card">
            <HelpCircle size={20} />
            <p><strong>Cuándo rigen los cambios:</strong> la regla y el plazo nuevos valen para los turnos que empiezan 48 horas después del cambio. Lo que ya venció o ya se liberó queda como estaba.</p>
          </div>

          <div className="settings-reset">
            <ConfirmButton className="btn btn-ghost-dark" yes="¿Borrar todo y reiniciar? Sí" onConfirm={() => actions.reset()}><RotateCcw size={16} /> Reiniciar datos de la demo</ConfirmButton>
          </div>
          </div>
        </Section>
      </div>
    </div>
  )
}


/** Precio con validación: se aplica recién cuando es un número razonable (múltiplo de 4 para dividir parejo). */
function PriceInput({ value }: { value: number }) {
  const [draft, setDraft] = useState<number | ''>(value)
  const n = draft === '' ? 0 : draft
  const err = n < 1000 ? 'Ingresá un precio de al menos $ 1.000.' : n % 4 ? 'Usá un precio divisible por 4 para que la división sea pareja.' : ''
  return (
    <>
      <MoneyInput value={draft} onChange={setDraft} aria-invalid={!!err} aria-describedby={err ? 'err-price' : undefined}
        onBlur={() => { if (!err && n !== value) actions.settings({ pricePerSlot: n }) }}
        onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }} />
      {err && <em className="field-err" id="err-price">{err}</em>}
    </>
  )
}

function ClassPriceInput({ value }: { value: number }) {
  const [draft, setDraft] = useState<number | ''>(value)
  const n = draft === '' ? 0 : draft
  const err = n < 500 ? 'Ingresá un precio de al menos $ 500.' : ''
  return (
    <>
      <MoneyInput value={draft} onChange={setDraft} aria-invalid={!!err} aria-describedby={err ? 'err-cprice' : undefined}
        onBlur={() => { if (!err && n !== value) actions.settings({ classPrice: n }) }}
        onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }} />
      {err && <em className="field-err" id="err-cprice" role="alert">{err}</em>}
    </>
  )
}

function Section({ id, icon: Icon, title, summary, tone, open, onToggle, children }: {
  id: string; icon: typeof AlertCircle; title: string; summary: React.ReactNode; tone?: 'bad' | 'ok'; open: boolean; onToggle: () => void; children: React.ReactNode
}) {
  // El contenido se queda montado mientras se cierra, y la altura se anima (sin saltos de lo que está abajo)
  const [mounted, setMounted] = useState(open)
  const body = useRef<HTMLDivElement>(null)
  const first = useRef(true)
  // PR5-01 En escritorio el viaje y el alto los hace el Flip del Panel: el contenido entra y sale de una
  const desk = flipMode()
  useLayoutEffect(() => {
    if (first.current) { first.current = false; return }
    if (open) setMounted(true)
  }, [open])
  useLayoutEffect(() => {
    const el = body.current
    if (!el || first.current) return
    if (reduced() || desk) { if (!open) setMounted(false); return }
    if (open && mounted) {
      /* PR5-02 Las secciones largas (Movimientos mide ~4000 px en el celular) ya no saltan en el primer cuadro: el alto
       * se anima solo hasta un poco más abajo del borde de la pantalla y el resto, que no se ve, aparece sin animar.
       * El despliegue arranca en el cuadro siguiente al render, así el costo de armar la lista no se come la animación. */
      const full = el.scrollHeight
      const cap = Math.min(full, Math.max(240, window.innerHeight - el.getBoundingClientRect().top + 32))
      const t = gsap.fromTo(el, { height: 0, opacity: 0.4, overflow: 'hidden' }, {
        height: cap, opacity: 1, duration: cap < full ? 0.36 : 0.32, ease: 'power3.out', paused: true,
        onComplete: () => { gsap.set(el, { clearProps: 'height,opacity,overflow' }) },
      })
      const raf = requestAnimationFrame(() => t.play())
      return () => { cancelAnimationFrame(raf); t.progress(1).kill() }
    }
    if (!open && mounted) {
      // PR5-02 Igual al cerrar: lo que queda fuera de la pantalla se corta de una y se pliega solo lo que se ve
      const from = Math.min(el.offsetHeight, Math.max(160, window.innerHeight - el.getBoundingClientRect().top + 32))
      const t = gsap.fromTo(el, { height: from, overflow: 'hidden' }, { height: 0, opacity: 0, duration: 0.22, ease: 'power3.inOut', onComplete: () => { el.hidden = true; gsap.set(el, { clearProps: 'height,opacity,overflow' }); setMounted(false) } })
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
      <div ref={body} className="acc-body" id={`acc-${id}`} role="region" aria-labelledby={`acc-btn-${id}`} hidden={!open && (!mounted || desk)}>
        {(open || (mounted && !desk)) && children}
      </div>
    </section>
  )
}
