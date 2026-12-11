import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import gsap from 'gsap'
import confetti from 'canvas-confetti'
import { Check, ChevronLeft, ChevronRight, Copy, CreditCard, Loader2, Share2, ShieldCheck, UserMinus } from 'lucide-react'
import { COURTS, actions, iso, fmtDay, money, blockAt, paidCount, payKey, shareOn, useStore, fmtCode, playerAt, findBooking, rememberCode, slotDate, scheduleText, timeOn, ymOf, addMonths, monthLabel, monthName, monthDates, monthAllDates, spotOwners, monthOverdue, monthPaidCount, packGroup, type FixedBooking } from '../store'
import { Sheet, initials, reduced, useReveal } from '../ui'
import { CodeEntry, TakeSpot } from './Join'
import { CourtProgress } from '../fx'
import { getPalette } from '../theme'

/** Un pago: el mes entero (month) o una sola fecha (date, para reemplazos). */
export type Target = { b: FixedBooking; idx: number; date?: string; month?: string; amount?: number; count?: number; dates?: string[]; name?: string }

export default function Pay({ bookingRef, setBookingRef }: { bookingRef: string | null; setBookingRef: (ref: string | null) => void }) {
  const store = useStore()
  const { bookings, payments, settings } = store
  const [month, setMonth] = useState(() => startMonth(null))
  const [askFree, setAskFree] = useState<string | null>(null)
  const [target, setTarget] = useState<Target | null>(null)
  const [take, setTake] = useState<Target | null>(null)
  const [copied, setCopied] = useState(false)
  const b = findBooking(bookings, bookingRef)
  const ref = useReveal<HTMLDivElement>([b?.id, month])
  useEffect(() => { if (b) rememberCode(b.code) }, [b?.code])
  useEffect(() => { setMonth(startMonth(b ?? null)) }, [b?.id])

  // Sin grupo elegido: Pagar arranca pidiendo el código
  if (!b) return (
    <div ref={ref} className="view">
      <header className="view-head" data-anim>
        <h1 className="view-title">Pagá tu cuota</h1>
        <p className="muted">Entrá con el código de tu grupo: ves quién pagó el mes, pagás tu cuota o tomás un lugar libre.</p>
      </header>
      {bookingRef && <p className="note card" data-anim role="alert">No encontramos ese grupo en este celular. Pedile a quien reservó que te pase el link completo (el botón de compartir de su grupo), o probá con <span className="nowrap">K7P-2QM</span>.</p>}
      <CodeEntry onFound={(x) => setBookingRef(x.code)} />
    </div>
  )

  const court = COURTS.find((c) => c.id === b.courtId)!
  const copy = () => navigator.clipboard?.writeText(fmtCode(b.code)).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1800) }, () => {})
  const now = new Date()
  const dates = monthDates(b, month)
  const suspended = monthAllDates(b, month).flatMap((d) => { const x = blockAt(store.blocks, b.courtId, d, timeOn(b, d)); return x ? [{ date: d, reason: x.reason }] : [] })
  const future = (d: string) => slotDate(d, timeOn(b, d)) > now
  // Una fila por jugador. Si alguien se quedó fijo a mitad de mes, ese lugar tiene dos: cada uno con sus fechas.
  type Row = { i: number; who: { name: string }; mine: string[]; due: string[]; amount: number; next?: string; paid: boolean; empty?: boolean }
  const rows = b.players.flatMap((_, i): Row[] => {
    const owners = spotOwners(store, b, month, i)
    if (!owners.length) return [{ i, who: b.players[i], mine: [], due: [], amount: 0, paid: false, empty: !b.players[i].name, next: dates.find(future) }]
    return owners.map((r) => ({ i, who: r.who, mine: r.mine, due: r.due, amount: r.due.reduce((t, d) => t + shareOn(settings, d), 0), next: r.mine.find(future), paid: !r.due.length }))
  })
  const spots = b.players.map((_, i) => { const mine = rows.filter((r) => r.i === i && r.mine.length); return { paid: mine.length > 0 && mine.every((r) => r.paid), name: (mine.at(-1)?.who ?? b.players[i]).name } })
  const cur = ymOf(iso(now))
  const minYm = b.createdAt ? ymOf(iso(new Date(b.createdAt))) : addMonths(cur, -1)
  const maxYm = addMonths(cur, 2)
  const nPaid = spots.filter((x) => x.paid).length
  const overdue = monthOverdue(b, month, settings)
  // Lugares de una sola fecha: los que alguien dejó libres y los reemplazos que todavía no pagaron
  type Extra = { d: string; i: number; kind: 'free' | 'sub'; name: string }
  const extras = dates.flatMap((d) => b.players.flatMap((_, i): Extra[] => {
    const k = payKey(b.id, d, i)
    if (store.freed[k] && slotDate(d, timeOn(b, d)) > now) return [{ d, i, kind: 'free', name: b.players[i].name }]
    if (store.subs[k] && !payments[k]) return [{ d, i, kind: 'sub', name: store.subs[k].name }]
    return []
  }))
  const mName = monthName(month)
  // La próxima fecha a jugar se destaca en la tira de fechas (solo en el mes que toca)
  const nextDate = month === startMonth(b) ? monthAllDates(b, month).find((d) => future(d) && !suspended.some((x) => x.date === d)) : undefined

  return (
    <div ref={ref} className="view">
      <header className="view-head group-head" data-anim>
        <button className="head-link" onClick={() => setBookingRef(null)}><ChevronLeft size={16} /> Cambiar de grupo</button>
        <h1 className="view-title">{b.group}</h1>
        <p className="muted">{court.name} · {scheduleText(b)} hs · se paga por mes</p>
        <div className="code-strip">
          <span className="code-strip-label">Código</span>
          <strong className="code">{fmtCode(b.code)}</strong>
          <button className="icon-btn on-dark" onClick={copy} aria-label="Copiar código">{copied ? <Check size={18} /> : <Copy size={18} />}</button>
          <a className="icon-btn on-dark" href={shareLink(b)} target="_blank" rel="noreferrer" aria-label="Compartir código por WhatsApp"><Share2 size={18} /></a>
          <span className="sr-only" aria-live="polite">{copied ? 'Código copiado' : ''}</span>
        </div>
      </header>

      <div className="week-nav" data-anim>
        <button className="icon-btn" disabled={month <= minYm} onClick={() => setMonth((m) => addMonths(m, -1))} aria-label="Mes anterior"><ChevronLeft /></button>
        <strong aria-live="polite">{monthLabel(month)}</strong>
        <button className="icon-btn" disabled={month >= maxYm} onClick={() => setMonth((m) => addMonths(m, 1))} aria-label="Mes siguiente"><ChevronRight /></button>
      </div>

      {dates.length === 0 ? <p className="card occ-empty" data-anim>Este turno no tiene fechas en {mName}.</p> : (
        <section className={`occ card ${nPaid === 4 ? 'complete' : ''} ${overdue ? 'overdue' : ''}`} data-anim>
          <div className="occ-head">
            <div>
              <h2>Cuota de {mName}</h2>
              <p className="month-sub">{dates.length} turnos · {money(shareOn(settings, dates[0]))} cada turno por persona</p>
              <MonthBadge n={nPaid} overdue={overdue} />
            </div>
            <CourtProgress paid={spots.map((x) => x.paid)} names={spots.map((x) => initials(x.name))} size={64} />
          </div>
          <ul className="plist">
            {rows.map((r) => r.empty ? (
              <li key={r.i} className="free">
                <span className="avatar free" aria-hidden>+</span>
                <div className="pname">
                  <strong>Lugar libre</strong>
                  <small>Sin jugador todavía. Se suma con el código del grupo.</small>
                </div>
                {r.next && <div className="row-actions">
                  <a className="icon-btn" href={shareLink(b)} target="_blank" rel="noreferrer" aria-label="Pasar el código por WhatsApp"><Share2 size={18} /></a>
                  <button className="btn btn-primary btn-sm" onClick={() => setTake({ b, date: r.next!, idx: r.i })}>Tomar lugar</button>
                </div>}
              </li>
            ) : (
              <li key={r.i + r.who.name} className={r.paid ? 'paid' : ''}>
                <span className="avatar" data-i={r.i}>{initials(r.who.name) || '?'}</span>
                <div className="pname">
                  <strong>{r.who.name}</strong>
                  <small className={r.paid || !r.mine.length ? '' : 'due-text'}>
                    {!r.mine.length ? `No juega en ${mName}` : r.paid ? `Pagó ${mName} · ${r.mine.length} ${r.mine.length === 1 ? 'turno' : 'turnos'}` : `Debe ${money(r.amount)} · ${r.due.length} ${r.due.length === 1 ? 'turno' : 'turnos'}`}
                  </small>
                </div>
                {r.paid ? <span className="paid-chip"><Check size={16} /> Pagó</span> : r.due.length > 0 && (
                  <div className="row-actions">
                    {r.next && (askFree === `${r.next}|${r.i}`
                      ? <button className="btn btn-sm btn-due" autoFocus onBlur={() => setAskFree(null)} onClick={() => { actions.free(b.id, r.next!, r.i); setAskFree(null) }}>¿No va el {fmtDay(r.next)}? Sí</button>
                      : <button className="btn btn-sm btn-ghost-dark" onClick={() => setAskFree(`${r.next}|${r.i}`)} aria-label={`${r.who.name} no va el ${fmtDay(r.next)}`}><UserMinus size={16} /> No va el {fmtDay(r.next).split(' ')[1]}</button>)}
                    <button className="btn btn-primary btn-sm" onClick={() => setTarget({ b, idx: r.i, month, amount: r.amount, count: r.due.length, dates: r.due, name: r.who.name })}>Pagar el mes</button>
                  </div>
                )}
              </li>
            ))}
          </ul>
          <ul className="month-dates" aria-label={`Fechas de ${mName}`}>
            {monthAllDates(b, month).map((d) => {
              const off = suspended.find((x) => x.date === d)
              return <li key={d} className={off ? 'off' : slotDate(d, timeOn(b, d)) < now ? 'past' : d === nextDate ? 'next' : ''} title={off ? `Suspendido: ${off.reason}` : undefined}>{fmtDay(d)}{off && <small> · {off.reason}</small>}</li>
            })}
          </ul>
        </section>
      )}

      {extras.length > 0 && (
        <section className="card extras" data-anim>
          <h2>Lugares de una sola fecha</h2>
          <ul className="plist">
            {extras.map((x) => (
              <li key={x.d + x.i} className={x.kind === 'free' ? 'free' : ''}>
                <span className="avatar free" aria-hidden>{x.kind === 'free' ? '+' : initials(x.name)}</span>
                <div className="pname">
                  <strong>{x.kind === 'free' ? `Lugar libre · ${fmtDay(x.d)}` : <>{x.name}<span className="tag">Reemplazo</span></>}</strong>
                  <small className={x.kind === 'sub' ? 'due-text' : ''}>{x.kind === 'free' ? `${x.name} no va. Lo paga quien lo tome: ${money(shareOn(settings, x.d))}` : `${fmtDay(x.d)} · debe ${money(shareOn(settings, x.d))}`}</small>
                </div>
                <div className="row-actions">
                  {x.kind === 'free' ? <>
                    <a className="icon-btn" href={shareLink(b)} target="_blank" rel="noreferrer" aria-label="Pasar el código por WhatsApp"><Share2 size={18} /></a>
                    <button className="btn btn-primary btn-sm" onClick={() => setTake({ b, date: x.d, idx: x.i })}>Tomar lugar</button>
                  </> : <button className="btn btn-primary btn-sm" onClick={() => setTarget({ b, date: x.d, idx: x.i })}>Pagar</button>}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {take && <TakeSpot b={b} date={take.date!} idx={take.idx} amount={shareOn(settings, take.date!)} onClose={() => setTake(null)} onPay={(fixed) => {
        // El que se queda fijo paga lo que le toca del mes; el reemplazo de una fecha, solo esa fecha
        const ym = ymOf(take.date!)
        const r = fixed ? spotOwners(store, b, ym, take.idx).at(-1) : null
        if (r) setMonth(ym)
        setTarget(r?.due.length ? { b, idx: take.idx, month: ym, dates: r.due, count: r.due.length, amount: r.due.reduce((t, d) => t + shareOn(settings, d), 0), name: r.who.name } : { ...take, b })
        setTake(null)
      }} />}
      <Checkout key={target ? `${target.b.id}${target.date ?? target.month}${target.idx}` : 'none'} target={target} onClose={() => setTarget(null)} />
    </div>
  )
}

export function Checkout({ target, onClose }: { target: Target | null; onClose: () => void }) {
  const store = useStore()
  const [stage, setStage] = useState<'idle' | 'processing' | 'done'>('idle')
  const check = useRef<HTMLDivElement>(null)
  const timer = useRef<number>()
  useEffect(() => () => clearTimeout(timer.current), [])

  useLayoutEffect(() => {
    if (stage !== 'done' || !check.current || reduced()) return
    gsap.fromTo(check.current, { scale: 0.6, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.6, ease: 'back.out(2)' })
    gsap.fromTo(check.current.querySelector('path'), { strokeDashoffset: 40 }, { strokeDashoffset: 0, duration: 0.5, delay: 0.15, ease: 'power2.out' })
  }, [stage])

  if (!target) return null
  const { b, idx, date, month } = target
  const count = () => (month ? monthPaidCount(store, b, month) : paidCount(store.payments, b, date!))
  const p = target.name ? { name: target.name } : (date ? playerAt(store, b, date, idx) : null) ?? b.players[idx]
  const amount = month ? target.amount ?? 0 : shareOn(store.settings, date!)
  // Cerrar durante "Procesando" cancela el pago: no quedan pagos fantasma
  const close = () => { clearTimeout(timer.current); setStage('idle'); onClose() }

  const pay = () => {
    setStage('processing')
    timer.current = window.setTimeout(() => {
      const before = count()
      if (month) actions.payMonth(b.id, month, idx, 'mercadopago', target.dates); else actions.pay(b.id, date!, idx)
      setStage('done')
      if (before === 3 && !reduced()) {
        confetti({ particleCount: 160, spread: 90, origin: { y: 0.7 }, colors: [...getPalette().players, '#ffffff'], zIndex: 100 })
      }
    }, 1300)
  }
  const left = 4 - count()
  const what = month ? 'el mes' : 'el turno'

  return (
    <Sheet open onClose={close} title={stage === 'done' ? 'Pago' : month ? 'Pagar la cuota' : 'Pagar mi lugar'}>
      {stage !== 'done' ? (
        <>
          <div className="checkout-amount">
            <small>{p.name} · {month ? `${monthLabel(month)} · ${target.count} turnos` : `${fmtDay(date!)} · ${timeOn(b, date!)} hs`}</small>
            <strong>{money(amount)}</strong>
            <span>{month ? `Tu cuota (1 de 4) de ${b.group}: ${target.count} × ${money(Math.round(amount / Math.max(1, target.count ?? 1)))}` : `Tu parte (1 de 4) del turno de ${b.group}`}</span>
          </div>
          <button className="btn btn-mp btn-lg btn-block" onClick={pay} disabled={stage === 'processing'}>
            {stage === 'processing' ? <><Loader2 className="spin" size={20} /> Procesando pago…</> : <><CreditCard size={20} /> Pagar con Mercado Pago</>}
          </button>
          <p className="hint center"><ShieldCheck size={14} /> Demo: el pago es simulado, no se cobra nada.</p>
        </>
      ) : (
        <div className="success">
          <div className="success-check" ref={check}>
            <svg viewBox="0 0 24 24" width="44" height="44"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="40" /></svg>
          </div>
          <h3>{left === 0 ? (month ? '¡Mes confirmado!' : '¡Turno confirmado!') : 'Pago recibido'}</h3>
          <p className="muted">{left === 0 ? 'Pagaron los 4. Nos vemos en la cancha.' : (left === 1 ? `Falta 1 para confirmar ${what}.` : `Faltan ${left} para confirmar ${what}.`)}</p>
          <button className="btn btn-primary btn-lg btn-block" onClick={close}>Volver</button>
        </div>
      )}
    </Sheet>
  )
}

/** Estado del mes según los pagos y el plazo. */
function MonthBadge({ n, overdue }: { n: number; overdue: boolean }) {
  if (n === 4) return <span className="badge ok">Mes confirmado</span>
  const falta = 4 - n === 1 ? 'Falta 1' : `Faltan ${4 - n}`
  return overdue ? <span className="badge bad">Vencido · {falta.toLowerCase()}</span> : <span className="badge warn">{falta}</span>
}

/** Pagar abre en el mes que tiene algo para hacer: si a este ya no le quedan turnos, el que viene (su cuota vence antes del día 1). */
function startMonth(b: FixedBooking | null) {
  const now = new Date(), cur = ymOf(iso(now))
  if (!b || monthDates(b, cur).some((d) => slotDate(d, timeOn(b, d)) > now)) return cur
  return monthDates(b, addMonths(cur, 1)).length ? addMonths(cur, 1) : cur
}

const appUrl = () => location.href.split('#')[0]
/** El link lleva el grupo adentro: así abre también en un celular que nunca lo vio. */
export const joinUrl = (b: FixedBooking) => `${appUrl()}#pay-${b.code}~${packGroup(b)}`
/** WhatsApp sin destinatario: el grupo elige a quién mandarle el código. */
export const shareLink = (b: FixedBooking) =>
  `https://wa.me/?text=${encodeURIComponent(`¡Sumate a jugar con ${b.group} en Nexo 46! Código del grupo: ${fmtCode(b.code)}. Entrá acá, elegí el lugar libre y pagá tu lugar: ${joinUrl(b)}`)}`
