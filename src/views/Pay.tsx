import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import gsap from 'gsap'
import confetti from 'canvas-confetti'
import { Check, ChevronLeft, ChevronRight, Copy, CreditCard, Loader2, Share2, ShieldCheck, UserMinus } from 'lucide-react'
import { COURTS, actions, addDays, iso, fmtDay, money, occurrencesInWeek, allOccurrencesInWeek, blockAt, paidCount, payKey, share, shareOn, startOfWeek, useStore, isOverdue, fmtCode, playerAt, isSub, findBooking, rememberCode, slotDate, type FixedBooking, type Settings } from '../store'
import { Sheet, initials, reduced, useReveal } from '../ui'
import { CodeEntry, TakeSpot } from './Join'
import { CourtProgress } from '../fx'
import { getPalette } from '../theme'

type Target = { b: FixedBooking; date: string; idx: number }

export default function Pay({ bookingRef, setBookingRef }: { bookingRef: string | null; setBookingRef: (ref: string | null) => void }) {
  const store = useStore()
  const { bookings, payments, settings } = store
  const [week, setWeek] = useState(0)
  const [target, setTarget] = useState<Target | null>(null)
  const [take, setTake] = useState<Target | null>(null)
  const [copied, setCopied] = useState(false)
  const b = findBooking(bookings, bookingRef)
  const ref = useReveal<HTMLDivElement>([b?.id, week])
  useEffect(() => { if (b) rememberCode(b.code) }, [b?.code])
  useEffect(() => { setWeek(0) }, [b?.id])

  // Sin grupo elegido: Pagar arranca pidiendo el código
  if (!b) return (
    <div ref={ref} className="view">
      <header className="view-head" data-anim>
        <h1 className="view-title">Pagá tu parte</h1>
        <p className="muted">Entrá con el código de tu grupo: ves quién pagó, pagás lo tuyo o tomás un lugar libre.</p>
      </header>
      {bookingRef && <p className="note card" data-anim role="alert">Ese link ya no corresponde a ningún grupo. Pedile el código a quien reservó.</p>}
      <CodeEntry onFound={(x) => setBookingRef(x.code)} />
    </div>
  )

  const ws = addDays(startOfWeek(), week * 7)
  const dates = occurrencesInWeek(b, ws)
  const [askFree, setAskFree] = useState<string | null>(null)
  // Fechas suspendidas por el club (torneo, mantenimiento): se avisan y no se cobran
  const suspended = allOccurrencesInWeek(b, ws).flatMap((d) => { const x = blockAt(store.blocks, b.courtId, d, b.time); return x ? [{ date: d, reason: x.reason }] : [] })
  const court = COURTS.find((c) => c.id === b.courtId)!
  const copy = () => navigator.clipboard?.writeText(fmtCode(b.code)).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1800) }, () => {})
  const now = new Date()

  return (
    <div ref={ref} className="view">
      <header className="view-head group-head" data-anim>
        <button className="head-link" onClick={() => setBookingRef(null)}><ChevronLeft size={16} /> Cambiar de grupo</button>
        <h1 className="view-title">{b.group}</h1>
        <p className="muted">{court.name} · {b.time} hs · {money(share(settings))} por persona</p>
        <div className="code-strip">
          <span className="code-strip-label">Código</span>
          <strong className="code">{fmtCode(b.code)}</strong>
          <button className="icon-btn on-dark" onClick={copy} aria-label="Copiar código">{copied ? <Check size={18} /> : <Copy size={18} />}</button>
          <a className="icon-btn on-dark" href={shareLink(b)} target="_blank" rel="noreferrer" aria-label="Compartir código por WhatsApp"><Share2 size={18} /></a>
          <span className="sr-only" aria-live="polite">{copied ? 'Código copiado' : ''}</span>
        </div>
      </header>

      <div className="week-nav" data-anim>
        <button className="icon-btn" onClick={() => setWeek((w) => w - 1)} aria-label="Semana anterior"><ChevronLeft /></button>
        <strong>{week === 0 ? 'Esta semana' : week === 1 ? 'Semana que viene' : week === -1 ? 'Semana pasada' : `Semana del ${fmtDay(iso(ws))}`}</strong>
        <button className="icon-btn" onClick={() => setWeek((w) => w + 1)} aria-label="Semana siguiente"><ChevronRight /></button>
      </div>

      {suspended.map((x) => (
        <p key={x.date} className="card occ-suspended" data-anim role="status"><strong>{fmtDay(x.date)}: suspendido</strong> · {x.reason}. Esa fecha no se juega ni se cobra.</p>
      ))}
      {dates.length === 0 && suspended.length === 0 && <p className="card occ-empty" data-anim>No hay fechas de este turno en esta semana. Mirá la semana que viene.</p>}

      {dates.map((date) => {
        const n = paidCount(payments, b, date)
        const upcoming = slotDate(date, b.time) > now
        return (
          <section key={date} className={`occ card ${n === 4 ? 'complete' : ''}`} data-anim>
            <div className="occ-head">
              <div>
                <h2>{fmtDay(date)}</h2>
                <StatusBadge n={n} overdue={isOverdue(date, b.time, settings)} settings={settings} date={date} />
              </div>
              <CourtProgress paid={b.players.map((_, i) => !!payments[payKey(b.id, date, i)])} names={b.players.map((_, i) => { const x = playerAt(store, b, date, i); return x ? initials(x.name) : '' })} size={64} />
            </div>
            <ul className="plist">
              {b.players.map((_, i) => {
                const paid = !!payments[payKey(b.id, date, i)]
                const p = playerAt(store, b, date, i)
                const sub = isSub(store, b, date, i)
                if (!p && !paid) return (
                  <li key={i} className="free">
                    <span className="avatar free" aria-hidden>+</span>
                    <div className="pname">
                      <strong>Lugar libre</strong>
                      <small>{b.players[i].name ? `${b.players[i].name} se bajó` : 'Falta sumar a alguien'}</small>
                    </div>
                    <div className="row-actions">
                      <a className="icon-btn" href={shareLink(b)} target="_blank" rel="noreferrer" aria-label="Pasar el código por WhatsApp"><Share2 size={18} /></a>
                      {upcoming && <button className="btn btn-primary btn-sm" onClick={() => setTake({ b, date, idx: i })}>Tomar lugar</button>}
                    </div>
                  </li>
                )
                const who = p ?? b.players[i]
                return (
                  <li key={i} className={paid ? 'paid' : ''}>
                    <span className="avatar" data-i={i}>{initials(who.name) || '?'}</span>
                    <div className="pname">
                      <strong>{who.name || 'Jugador'}{sub && <span className="tag">Reemplazo</span>}</strong>
                      <small className={paid ? '' : 'due-text'}>{paid ? 'Pagó su parte' : `Debe ${money(shareOn(settings, date))}`}</small>
                    </div>
                    {paid ? (
                      <span className="paid-chip"><Check size={16} /> Pagó</span>
                    ) : (
                      <div className="row-actions">
                        {upcoming && (askFree === `${date}|${i}`
                          ? <button className="btn btn-sm btn-due" autoFocus onBlur={() => setAskFree(null)} onClick={() => { actions.free(b.id, date, i); setAskFree(null) }}>¿Se baja? Sí</button>
                          : <button className="icon-btn" onClick={() => setAskFree(`${date}|${i}`)} aria-label={`${who.name} se baja del ${fmtDay(date)}`} title="Se baja de esta fecha"><UserMinus size={18} /></button>)}
                        <button className="btn btn-primary btn-sm" onClick={() => setTarget({ b, date, idx: i })}>Pagar</button>
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
          </section>
        )
      })}

      {take && <TakeSpot b={take.b} date={take.date} idx={take.idx} amount={shareOn(settings, take.date)} onClose={() => setTake(null)} onPay={() => { setTarget(take); setTake(null) }} />}
      <Checkout key={target ? payKey(target.b.id, target.date, target.idx) : 'none'} target={target} amount={target ? shareOn(settings, target.date) : share(settings)} onClose={() => setTarget(null)} />
    </div>
  )
}

export function Checkout({ target, amount, onClose }: { target: Target | null; amount: number; onClose: () => void }) {
  const store = useStore()
  const { payments } = store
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
  const { b, date, idx } = target
  const p = playerAt(store, b, date, idx) ?? b.players[idx]
  // Cerrar durante "Procesando" cancela el pago: no quedan pagos fantasma
  const close = () => { clearTimeout(timer.current); setStage('idle'); onClose() }

  const pay = () => {
    setStage('processing')
    timer.current = window.setTimeout(() => {
      const before = paidCount(payments, b, date)
      actions.pay(b.id, date, idx)
      setStage('done')
      if (before === 3 && !reduced()) {
        confetti({ particleCount: 160, spread: 90, origin: { y: 0.7 }, colors: [...getPalette().players, '#ffffff'], zIndex: 100 })
      }
    }, 1300)
  }
  const nowComplete = stage === 'done' && paidCount(payments, b, date) === 4

  return (
    <Sheet open onClose={close} title={stage === 'done' ? '¡Listo!' : 'Pagar mi parte'}>
      {stage !== 'done' ? (
        <>
          <div className="checkout-amount">
            <small>{p.name} · {fmtDay(date)} · {b.time} hs</small>
            <strong>{money(amount)}</strong>
            <span>Tu parte (1 de 4) del turno de {b.group}</span>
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
          <h3>{nowComplete ? '¡Turno confirmado!' : 'Pago recibido'}</h3>
          <p className="muted">{nowComplete ? 'Pagaron los 4. Nos vemos en la cancha.' : (4 - paidCount(payments, b, date) === 1 ? 'Falta 1 para confirmar el turno.' : `Faltan ${4 - paidCount(payments, b, date)} para confirmar el turno.`)}</p>
          <button className="btn btn-primary btn-lg btn-block" onClick={close}>Volver</button>
        </div>
      )}
    </Sheet>
  )
}

/** Estado de una fecha según los pagos, el plazo y la política del club. */
function StatusBadge({ n, overdue, settings, date }: { n: number; overdue: boolean; settings: Settings; date: string }) {
  if (n === 4) return <span className="badge ok">Confirmado</span>
  const falta = 4 - n === 1 ? 'Falta 1' : `Faltan ${4 - n}`
  if (!overdue) return <span className="badge warn">{falta}</span>
  if (settings.policy === 'release') return <span className="badge bad">Liberado: no pagaron a tiempo</span>
  if (settings.policy === 'cover' && n > 0)
    return <span className="badge warn">Cubren los que pagaron: {money(Math.ceil(((4 - n) * shareOn(settings, date)) / n))} c/u</span>
  return <span className="badge bad">Vencido · {falta.toLowerCase()}</span>
}

const appUrl = () => location.href.split('#')[0]
export const joinUrl = (b: FixedBooking) => `${appUrl()}#pay-${b.code}`
/** WhatsApp sin destinatario: el grupo elige a quién mandarle el código. */
export const shareLink = (b: FixedBooking) =>
  `https://wa.me/?text=${encodeURIComponent(`¡Sumate a jugar con ${b.group} en Nexo 46! Código del grupo: ${fmtCode(b.code)}. Entrá acá, elegí el lugar libre y pagá tu parte: ${joinUrl(b)}`)}`
