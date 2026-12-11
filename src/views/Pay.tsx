import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import gsap from 'gsap'
import confetti from 'canvas-confetti'
import { Check, ChevronLeft, ChevronRight, Copy, CreditCard, Loader2, Share2, ShieldCheck, UserMinus } from 'lucide-react'
import { COURTS, actions, iso, fmtDay, money, blockAt, paidCount, payKey, shareOn, useStore, fmtCode, playerAt, findBooking, rememberCode, slotDate, scheduleText, timeOn, ymOf, addMonths, monthLabel, monthName, monthDates, monthAllDates, memberDates, monthDue, monthOverdue, monthPaidCount, type FixedBooking } from '../store'
import { Sheet, initials, reduced, useReveal } from '../ui'
import { CodeEntry, TakeSpot } from './Join'
import { CourtProgress } from '../fx'
import { getPalette } from '../theme'

/** Un pago: el mes entero (month) o una sola fecha (date, para reemplazos). */
export type Target = { b: FixedBooking; idx: number; date?: string; month?: string; amount?: number; count?: number }

export default function Pay({ bookingRef, setBookingRef }: { bookingRef: string | null; setBookingRef: (ref: string | null) => void }) {
  const store = useStore()
  const { bookings, payments, settings } = store
  const [month, setMonth] = useState(() => ymOf(iso(new Date())))
  const [askFree, setAskFree] = useState<string | null>(null)
  const [target, setTarget] = useState<Target | null>(null)
  const [take, setTake] = useState<Target | null>(null)
  const [copied, setCopied] = useState(false)
  const b = findBooking(bookings, bookingRef)
  const ref = useReveal<HTMLDivElement>([b?.id, month])
  useEffect(() => { if (b) rememberCode(b.code) }, [b?.code])
  useEffect(() => { setMonth(ymOf(iso(new Date()))) }, [b?.id])

  // Sin grupo elegido: Pagar arranca pidiendo el código
  if (!b) return (
    <div ref={ref} className="view">
      <header className="view-head" data-anim>
        <h1 className="view-title">Pagá tu cuota</h1>
        <p className="muted">Entrá con el código de tu grupo: ves quién pagó el mes, pagás tu cuota o tomás un lugar libre.</p>
      </header>
      {bookingRef && <p className="note card" data-anim role="alert">Ese link ya no corresponde a ningún grupo. Pedile el código a quien reservó.</p>}
      <CodeEntry onFound={(x) => setBookingRef(x.code)} />
    </div>
  )

  const court = COURTS.find((c) => c.id === b.courtId)!
  const copy = () => navigator.clipboard?.writeText(fmtCode(b.code)).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1800) }, () => {})
  const now = new Date()
  const dates = monthDates(b, month)
  const suspended = monthAllDates(b, month).flatMap((d) => { const x = blockAt(store.blocks, b.courtId, d, timeOn(b, d)); return x ? [{ date: d, reason: x.reason }] : [] })
  const rows = b.players.map((_, i) => {
    const mine = memberDates(store, b, month, i)
    const due = monthDue(store, b, month, i)
    const who = (mine.length ? playerAt(store, b, mine.at(-1)!, i) : null) ?? b.players[i]
    const next = mine.find((d) => slotDate(d, timeOn(b, d)) > now)
    return { i, who, mine, due, amount: due.reduce((t, d) => t + shareOn(settings, d), 0), next, paid: mine.length > 0 && !due.length }
  })
  const nPaid = rows.filter((r) => r.paid).length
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
        <button className="icon-btn" onClick={() => setMonth((m) => addMonths(m, -1))} aria-label="Mes anterior"><ChevronLeft /></button>
        <strong aria-live="polite">{monthLabel(month)}</strong>
        <button className="icon-btn" onClick={() => setMonth((m) => addMonths(m, 1))} aria-label="Mes siguiente"><ChevronRight /></button>
      </div>

      {dates.length === 0 ? <p className="card occ-empty" data-anim>Este turno no tiene fechas en {mName}.</p> : (
        <section className={`occ card ${nPaid === 4 ? 'complete' : ''}`} data-anim>
          <div className="occ-head">
            <div>
              <h2>Cuota de {mName}</h2>
              <p className="month-sub">{dates.length} turnos · {money(shareOn(settings, dates[0]))} cada turno por persona</p>
              <MonthBadge n={nPaid} overdue={overdue} />
            </div>
            <CourtProgress paid={rows.map((r) => r.paid)} names={rows.map((r) => initials(r.who.name))} size={64} />
          </div>
          <ul className="plist">
            {rows.map((r) => (
              <li key={r.i} className={r.paid ? 'paid' : ''}>
                <span className="avatar" data-i={r.i}>{initials(r.who.name) || '?'}</span>
                <div className="pname">
                  <strong>{r.who.name || 'Lugar libre'}</strong>
                  <small className={r.paid || !r.mine.length ? '' : 'due-text'}>
                    {!r.mine.length ? `No juega en ${mName}` : r.paid ? `Pagó ${mName} · ${r.mine.length} turnos` : `Debe ${money(r.amount)} · ${r.due.length} ${r.due.length === 1 ? 'turno' : 'turnos'}`}
                  </small>
                </div>
                {r.paid ? <span className="paid-chip"><Check size={16} /> Pagó</span> : r.due.length > 0 && (
                  <div className="row-actions">
                    {r.next && (askFree === `${r.next}|${r.i}`
                      ? <button className="btn btn-sm btn-due" autoFocus onBlur={() => setAskFree(null)} onClick={() => { actions.free(b.id, r.next!, r.i); setAskFree(null) }}>¿No va el {fmtDay(r.next)}? Sí</button>
                      : <button className="btn btn-sm btn-ghost-dark" onClick={() => setAskFree(`${r.next}|${r.i}`)} aria-label={`${r.who.name} no va el ${fmtDay(r.next)}`}><UserMinus size={16} /> No va el {fmtDay(r.next).split(' ')[1]}</button>)}
                    <button className="btn btn-primary btn-sm" onClick={() => setTarget({ b, idx: r.i, month, amount: r.amount, count: r.due.length })}>Pagar el mes</button>
                  </div>
                )}
              </li>
            ))}
          </ul>
          <ul className="month-dates" aria-label={`Fechas de ${mName}`}>
            {monthAllDates(b, month).map((d) => {
              const off = suspended.find((x) => x.date === d)
              return <li key={d} className={off ? 'off' : slotDate(d, timeOn(b, d)) < now ? 'past' : ''} title={off ? `Suspendido: ${off.reason}` : undefined}>{fmtDay(d)}{off && <small> · {off.reason}</small>}</li>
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

      {take && <TakeSpot b={take.b} date={take.date!} idx={take.idx} amount={shareOn(settings, take.date!)} onClose={() => setTake(null)} onPay={() => { setTarget(take); setTake(null) }} />}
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
  const p = (date ? playerAt(store, b, date, idx) : null) ?? b.players[idx]
  const amount = month ? target.amount ?? 0 : shareOn(store.settings, date!)
  // Cerrar durante "Procesando" cancela el pago: no quedan pagos fantasma
  const close = () => { clearTimeout(timer.current); setStage('idle'); onClose() }

  const pay = () => {
    setStage('processing')
    timer.current = window.setTimeout(() => {
      const before = count()
      if (month) actions.payMonth(b.id, month, idx); else actions.pay(b.id, date!, idx)
      setStage('done')
      if (before === 3 && !reduced()) {
        confetti({ particleCount: 160, spread: 90, origin: { y: 0.7 }, colors: [...getPalette().players, '#ffffff'], zIndex: 100 })
      }
    }, 1300)
  }
  const left = 4 - count()
  const what = month ? 'el mes' : 'el turno'

  return (
    <Sheet open onClose={close} title={stage === 'done' ? '¡Listo!' : month ? 'Pagar la cuota' : 'Pagar mi lugar'}>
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

const appUrl = () => location.href.split('#')[0]
export const joinUrl = (b: FixedBooking) => `${appUrl()}#pay-${b.code}`
/** WhatsApp sin destinatario: el grupo elige a quién mandarle el código. */
export const shareLink = (b: FixedBooking) =>
  `https://wa.me/?text=${encodeURIComponent(`¡Sumate a jugar con ${b.group} en Nexo 46! Código del grupo: ${fmtCode(b.code)}. Entrá acá, elegí el lugar libre y pagá tu lugar: ${joinUrl(b)}`)}`
