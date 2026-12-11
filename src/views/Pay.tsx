import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import gsap from 'gsap'
import confetti from 'canvas-confetti'
import { Check, ChevronLeft, ChevronRight, Copy, CreditCard, Loader2, MessageCircle, Share2, ShieldCheck, UserMinus, UserPlus } from 'lucide-react'
import { COURTS, actions, addDays, iso, fmtDay, money, occurrencesInWeek, paidCount, payKey, share, startOfWeek, useStore, isOverdue, fmtCode, playerAt, isSub, type FixedBooking, type Settings } from '../store'
import { Sheet, initials, reduced, useReveal, waLink } from '../ui'
import { CourtProgress } from '../fx'
import { getPalette } from '../theme'

type Target = { b: FixedBooking; date: string; idx: number }

export default function Pay({ bookingId, setBookingId, onJoin }: { bookingId: string | null; setBookingId: (id: string) => void; onJoin: () => void }) {
  const store = useStore()
  const { bookings, payments, settings } = store
  const [copied, setCopied] = useState(false)
  const [week, setWeek] = useState(0)
  const [target, setTarget] = useState<Target | null>(null)
  // Sin turno elegido: el último que reservó el usuario, o el primero de ejemplo
  const b = bookings.find((x) => x.id === bookingId) ?? [...bookings].reverse().find((x) => x.createdAt) ?? bookings[0]
  const ref = useReveal<HTMLDivElement>([b?.id, week])
  if (!b) return <div className="view"><p>No hay turnos todavía.</p></div>

  const ws = addDays(startOfWeek(), week * 7)
  const dates = occurrencesInWeek(b, ws)
  const court = COURTS.find((c) => c.id === b.courtId)!

  return (
    <div ref={ref} className="view">
      <header className="view-head" data-anim>
        <h1 className="view-title">{b.group}</h1>
        <p className="muted">{court.name} · {b.time} hs · {money(share(settings))} por persona</p>
      </header>

      <GroupCode b={b} copied={copied} onCopy={() => {
        navigator.clipboard?.writeText(b.code).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1800) }, () => {})
      }} />

      <label className="field compact" data-anim>
        <span>Ver otro turno</span>
        <select value={b.id} onChange={(e) => setBookingId(e.target.value)}>
          {bookings.map((x) => <option key={x.id} value={x.id}>{x.group} · {COURTS.find((c) => c.id === x.courtId)!.name} {x.time}</option>)}
        </select>
      </label>

      <div className="week-nav" data-anim>
        <button className="icon-btn" onClick={() => setWeek((w) => w - 1)} aria-label="Semana anterior"><ChevronLeft /></button>
        <strong>{week === 0 ? 'Esta semana' : week === 1 ? 'Semana que viene' : week === -1 ? 'Semana pasada' : `Semana del ${fmtDay(iso(ws))}`}</strong>
        <button className="icon-btn" onClick={() => setWeek((w) => w + 1)} aria-label="Semana siguiente"><ChevronRight /></button>
      </div>

      {dates.map((date) => {
        const n = paidCount(payments, b, date)
        return (
          <section key={date} className={`occ card ${n === 4 ? 'complete' : ''}`} data-anim>
            <div className="occ-head">
              <div>
                <h2>{fmtDay(date)}</h2>
                <StatusBadge n={n} overdue={isOverdue(date, b.time, settings)} settings={settings} />
              </div>
              <CourtProgress paid={b.players.map((_, i) => !!payments[payKey(b.id, date, i)])} names={b.players.map((x) => initials(x.name))} size={70} />
            </div>
            <ul className="plist">
              {b.players.map((_, i) => {
                const paid = !!payments[payKey(b.id, date, i)]
                const p = playerAt(store, b, date, i)
                const sub = isSub(store, b, date, i)
                if (!p) return (
                  <li key={i} className="free">
                    <span className="avatar free" aria-hidden>?</span>
                    <div className="pname">
                      <strong>Lugar libre</strong>
                      <small>{b.players[i].name} se bajó. Pasá el código para que se sume otro.</small>
                    </div>
                    <a className="btn btn-sm btn-ghost-dark" href={shareLink(b)} target="_blank" rel="noreferrer"><Share2 size={16} /> Código</a>
                  </li>
                )
                return (
                  <li key={i} className={paid ? 'paid' : ''}>
                    <span className="avatar" data-i={i}>{initials(p.name)}</span>
                    <div className="pname">
                      <strong>{p.name}{sub && <span className="tag">Reemplazo</span>}</strong>
                      <small>{paid ? 'Pagó su parte' : `Debe ${money(share(settings))}`}</small>
                    </div>
                    {paid ? (
                      <span className="paid-chip"><Check size={16} /> Pagó</span>
                    ) : (
                      <div className="row-actions">
                        <a className="icon-btn wa" href={waLink(p.phone, `¡Hola ${p.name.split(' ')[0]}! Te paso el link para pagar tu parte del turno de pádel del ${fmtDay(date)} a las ${b.time}: ${money(share(settings))}.`)} target="_blank" rel="noreferrer" aria-label={`Mandar link de pago a ${p.name} por WhatsApp`}>
                          <MessageCircle size={18} />
                        </a>
                        <button className="icon-btn" onClick={() => actions.free(b.id, date, i)} aria-label={`${p.name} se baja del ${fmtDay(date)}`} title="Se baja de esta fecha"><UserMinus size={18} /></button>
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

      <button className="join-cta card" onClick={onJoin} data-anim>
        <UserPlus size={22} />
        <span><strong>¿Te pasaron un código?</strong><small>Sumate a un grupo y pagá el lugar que falta.</small></span>
        <ChevronRight size={20} />
      </button>

      <Checkout key={target ? payKey(target.b.id, target.date, target.idx) : 'none'} target={target} amount={share(settings)} onClose={() => setTarget(null)} />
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
function StatusBadge({ n, overdue, settings }: { n: number; overdue: boolean; settings: Settings }) {
  if (n === 4) return <span className="badge ok">Confirmado</span>
  const falta = 4 - n === 1 ? 'Falta 1' : `Faltan ${4 - n}`
  if (!overdue) return <span className="badge warn">{falta}</span>
  if (settings.policy === 'release') return <span className="badge bad">Liberado: no pagaron a tiempo</span>
  if (settings.policy === 'cover' && n > 0)
    return <span className="badge warn">Cubren los que pagaron: {money(Math.ceil(((4 - n) * share(settings)) / n))} c/u</span>
  return <span className="badge bad">Vencido · {falta.toLowerCase()}</span>
}

const appUrl = () => location.href.split('#')[0]
export const joinUrl = (b: FixedBooking) => `${appUrl()}#join-${b.code}`
/** WhatsApp sin destinatario: el grupo elige a quién mandarle el código. */
export const shareLink = (b: FixedBooking) =>
  `https://wa.me/?text=${encodeURIComponent(`¡Sumate a jugar con ${b.group} en Nexo 46! Código del grupo: ${fmtCode(b.code)}. Entrá acá, elegí el lugar libre y pagá tu parte: ${joinUrl(b)}`)}`

function GroupCode({ b, copied, onCopy }: { b: FixedBooking; copied: boolean; onCopy: () => void }) {
  return (
    <div className="group-code card" data-anim>
      <div>
        <small>Código del grupo</small>
        <strong className="code">{fmtCode(b.code)}</strong>
        <span className="muted">Si alguien se baja, pasale este código al reemplazo.</span>
      </div>
      <div className="row-actions">
        <button className="icon-btn" onClick={onCopy} aria-label="Copiar código">{copied ? <Check size={18} /> : <Copy size={18} />}</button>
        <a className="btn btn-sm btn-primary" href={shareLink(b)} target="_blank" rel="noreferrer"><Share2 size={16} /> Compartir</a>
      </div>
      <span className="sr-only" aria-live="polite">{copied ? 'Código copiado' : ''}</span>
    </div>
  )
}
