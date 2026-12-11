import { useEffect, useRef, useState } from 'react'
import { ArrowRight, Check, ChevronLeft, Copy, CreditCard, Loader2, Share2, ShieldCheck, UserMinus } from 'lucide-react'
import { COURTS, actions, iso, addDays, startOfWeek, fmtDay, money, blockAt, paidCount, payKey, shareOn, useStore, fmtCode, playerAt, isSub, findBooking, rememberCode, slotDate, scheduleText, timeOn, packGroup, titular, turnLimit, turnStatus, turnDates, lateTurns, missingParts, type TurnStatus, type FixedBooking } from '../store'
import { ScoreMoment, Sheet, initials, useReveal } from '../ui'
import { CodeEntry, TakeSpot } from './Join'
import { CourtProgress } from '../fx'

/** Un pago: una o varias partes (de 4) del turno de una fecha. */
export type Target = { b: FixedBooking; date: string; idxs: number[]; name?: string }

const limitText = (d: Date, now: Date) => {
  const hhmm = d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false })
  const day = iso(d) === iso(now) ? 'hoy' : iso(d) === iso(addDays(now, 1)) ? 'mañana' : `el ${fmtDay(iso(d)).toLowerCase()}`
  return `${day} a las ${hhmm}`
}

export default function Pay({ bookingRef, setBookingRef }: { bookingRef: string | null; setBookingRef: (ref: string | null) => void }) {
  const store = useStore()
  const { bookings, payments, settings } = store
  const [openDate, setOpenDate] = useState<string | null>(null)
  const [askFree, setAskFree] = useState<string | null>(null)
  const [target, setTarget] = useState<Target | null>(null)
  const [take, setTake] = useState<{ b: FixedBooking; date: string; idx: number } | null>(null)
  const [copied, setCopied] = useState(false)
  const b = findBooking(bookings, bookingRef)
  const ref = useReveal<HTMLDivElement>([b?.id])
  useEffect(() => { if (b) rememberCode(b.code) }, [b?.code])
  useEffect(() => { setOpenDate(null) }, [b?.id])

  // Sin grupo elegido: Pagar arranca pidiendo el código
  if (!b) return (
    <div ref={ref} className="view v-pay">
      <header className="view-head" data-anim>
        <h1 className="view-title">Pagá tu turno</h1>
        <p className="muted">Entrá con el código de tu grupo: ves qué falta pagar de cada turno, pagás tu parte o el turno entero.</p>
      </header>
      {bookingRef && <p className="note card" data-anim role="alert">No encontramos ese grupo en este celular. Pedile a quien reservó que te pase el link completo (el botón de compartir de su grupo), o probá con K7P-2QM.</p>}
      {/* PR3: entrada de Pagar con el sistema de la app. El código va en un casillero de marcador y "Cómo se paga" es un
          zócalo negro con la cancha de 4 partes (el hilo de toda la demo). En escritorio, los dos bloques lado a lado.
          Mismo flujo: se entra con el código. */}
      <div className="pay-entry">
        <div className="pay-entry-main">
          <CodeEntry onFound={(x) => setBookingRef(x.code)} />
        </div>
        <section className="pay-how" data-anim aria-labelledby="pay-how-t">
          <div className="pay-how-top">
            <div>
              <small className="pay-how-k">1 turno · 4 partes</small>
              <h2 className="pay-how-t" id="pay-how-t">Cómo se paga</h2>
              <p className="pay-how-p">Cada jugador paga su parte por separado, desde su celular.</p>
            </div>
            <PartsCourt />
          </div>
          <ol>
            <li><strong>Entrás con el código</strong><small>El que te pasó quien reservó</small></li>
            <li><strong>Pagás tu parte</strong><small>O el turno entero, con Mercado Pago</small></li>
            <li><strong>Turno confirmado</strong><small>Cuando están las 4 partes</small></li>
          </ol>
          <a className="pay-how-cta" href="#book">
            <span><small>¿Todavía no tenés grupo?</small><strong>Reservar turno fijo</strong></span>
            <span className="dock-go" aria-hidden><ArrowRight size={18} /></span>
          </a>
        </section>
      </div>
    </div>
  )

  const court = COURTS.find((c) => c.id === b.courtId)!
  const copy = () => navigator.clipboard?.writeText(fmtCode(b.code)).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1800) }, () => {})
  const now = new Date()
  const owner = titular(b)
  // Lo vencido con partes sin pagar (queda a nombre del titular) y los próximos turnos
  const late = lateTurns(store, b, now)
  const next = turnDates(b, startOfWeek(now), 5).filter((d) => slotDate(d, timeOn(b, d)) > now).slice(0, 4)
  const turns = [...late, ...next]
  const firstOpen = next.find((d) => turnStatus(store, b, d, now) === 'open')
  const shown = openDate ?? late[0] ?? firstOpen ?? next[0]
  const lateTotal = late.reduce((n, d) => n + missingParts(payments, b, d).length * shareOn(settings, d), 0)

  return (
    <div ref={ref} className="view v-pay">
      <header className="view-head group-head" data-anim>
        <button className="head-link" onClick={() => setBookingRef(null)}><ChevronLeft size={16} /> Cambiar de grupo</button>
        <h1 className="view-title">{b.group}</h1>
        <p className="muted">{court.name} · {scheduleText(b)} hs · titular: {owner.name}</p>
        <div className="code-strip">
          <span className="code-strip-label">Código</span>
          <strong className="code">{fmtCode(b.code)}</strong>
          <button className="icon-btn on-dark" onClick={copy} aria-label="Copiar código">{copied ? <Check size={18} /> : <Copy size={18} />}</button>
          <a className="icon-btn on-dark" href={shareLink(b)} target="_blank" rel="noreferrer" aria-label="Compartir código por WhatsApp"><Share2 size={18} /></a>
          <span className="sr-only" aria-live="polite">{copied ? 'Código copiado' : ''}</span>
        </div>
      </header>

      {late.length > 0 && (
        <p className="turn-alert" data-anim role="status">
          <strong>{money(lateTotal)} vencidos</strong> a nombre de {owner.name}, titular del turno. Se pueden pagar acá abajo.
        </p>
      )}
      <h2 className="turn-title" data-anim>{late.length ? 'Vencidos y próximos turnos' : 'Próximos turnos'}</h2>

      {turns.map((d) => {
        const st = turnStatus(store, b, d, now)
        const miss = missingParts(payments, b, d)
        const each = shareOn(settings, d)
        const paid = [0, 1, 2, 3].map((i) => !miss.includes(i))
        const names = b.players.map((_, i) => (playerAt(store, b, d, i) ?? b.players[i]).name)
        const open = shown === d
        const canPay = st === 'open' || st === 'late'
        const limit = turnLimit(b, d, settings)
        const off = blockAt(store.blocks, b.courtId, d, timeOn(b, d))
        return (
          <section key={d} className={`occ card turn turn-${st} ${open ? 'is-open' : ''}`} data-anim>
            <button className="turn-head" aria-expanded={open} onClick={() => setOpenDate(open ? '' : d)}>
              <div>
                <h3>{fmtDay(d)} <span>{timeOn(b, d)} hs</span></h3>
                <TurnBadge st={st} miss={miss.length} />
                <small className="turn-sub">
                  {st === 'open' ? `Se paga hasta ${limitText(limit, now)}` : st === 'late' ? `Falta ${money(miss.length * each)}: lo debe ${owner.name}`
                    : st === 'released' ? 'Venció sin ningún pago: el club liberó la cancha para esta fecha' : st === 'suspended' ? `Suspendido por el club: ${off?.reason ?? ''}` : `Pagado: ${money(4 * each)}`}
                </small>
              </div>
              <CourtProgress paid={paid} names={names.map((n) => initials(n))} size={open ? 64 : 48} />
            </button>
            {open && st !== 'released' && st !== 'suspended' && (
              <>
                <ul className="plist">
                  {b.players.map((_, i) => {
                    const who = playerAt(store, b, d, i)
                    const pay = payments[payKey(b.id, d, i)]
                    const key = `${d}|${i}`
                    const freed = !!store.freed[payKey(b.id, d, i)]
                    if (!who && !pay) return (
                      <li key={i} className="free">
                        <span className="avatar free" aria-hidden>+</span>
                        <div className="pname">
                          <strong>Lugar libre</strong>
                          <small>{freed ? `${b.players[i].name} no va. ` : ''}Se suma con el código del grupo.</small>
                        </div>
                        {st === 'open' && <div className="row-actions">
                          <a className="icon-btn" href={shareLink(b)} target="_blank" rel="noreferrer" aria-label="Pasar el código por WhatsApp"><Share2 size={18} /></a>
                          <button className="btn btn-primary btn-sm" onClick={() => setTake({ b, date: d, idx: i })}>Tomar lugar</button>
                        </div>}
                      </li>
                    )
                    const name = who?.name ?? b.players[i].name ?? 'Lugar libre'
                    return (
                      <li key={i} className={pay ? 'paid' : ''}>
                        <span className="avatar" data-i={i}>{initials(name) || '+'}</span>
                        <div className="pname">
                          <strong>{name}{i === 0 && <span className="tag">Titular</span>}{who && isSub(store, b, d, i) && <span className="tag">Reemplazo</span>}</strong>
                          <small className={pay ? '' : st === 'late' ? 'due-text' : 'soon-text'}>
                            {pay ? (pay.name && pay.name !== name ? `Pagó ${pay.name}` : `Pagó ${money(pay.amount ?? each)}`) : `Falta su parte: ${money(each)}`}
                          </small>
                        </div>
                        {pay ? <span className="paid-chip"><Check size={16} /> Pagó</span> : canPay && (
                          <div className="row-actions">
                            {st === 'open' && i > 0 && who && (askFree === key
                              ? <button className="btn btn-sm btn-due" data-confirm autoFocus onBlur={() => setAskFree(null)} onClick={() => { actions.free(b.id, d, i); setAskFree(null) }}>¿No va? Sí</button>
                              : <button className="btn btn-sm btn-ghost-dark" onClick={() => setAskFree(key)} aria-label={`${name} no va el ${fmtDay(d)}`}><UserMinus size={16} /> No va</button>)}
                            <button className="btn btn-primary btn-sm" onClick={() => setTarget({ b, date: d, idxs: [i], name })}>Pagar parte</button>
                          </div>
                        )}
                      </li>
                    )
                  })}
                </ul>
                {canPay && miss.length > 1 && (
                  <div className="turn-foot">
                    <button className="btn btn-mp btn-lg btn-block" onClick={() => setTarget({ b, date: d, idxs: miss, name: owner.name })}>
                      {miss.length === 4 ? 'Pagar el turno entero' : 'Pagar todo lo que falta'} · {money(miss.length * each)}
                    </button>
                    <p className="hint">{st === 'open' ? `Lo que falte ${limitText(limit, now)} queda a nombre de ${owner.name}, titular del turno.` : `Esta fecha ya venció: lo que falta está a nombre de ${owner.name}.`}</p>
                  </div>
                )}
              </>
            )}
          </section>
        )
      })}
      {turns.length === 0 && <p className="card occ-empty" data-anim>Este grupo no tiene turnos en las próximas semanas.</p>}

      {take && <TakeSpot b={b} date={take.date} idx={take.idx} amount={shareOn(settings, take.date)} onClose={() => setTake(null)} onPay={() => { setTarget({ b, date: take.date, idxs: [take.idx] }); setTake(null) }} />}
      <Checkout key={target ? `${target.b.id}${target.date}${target.idxs.join('')}` : 'none'} target={target} onClose={() => setTarget(null)} />
    </div>
  )
}

export function Checkout({ target, onClose }: { target: Target | null; onClose: () => void }) {
  const store = useStore()
  const [stage, setStage] = useState<'idle' | 'processing' | 'done'>('idle')
  // PR2: cómo estaba la cancha antes de pagar, para el marcador (qué cuartos ya estaban y cuáles se encienden)
  const [was, setWas] = useState<boolean[]>([])
  const timer = useRef<number>()
  useEffect(() => () => clearTimeout(timer.current), [])

  if (!target) return null
  const { b, date, idxs } = target
  const each = shareOn(store.settings, date)
  const name = target.name ?? (playerAt(store, b, date, idxs[0]) ?? b.players[idxs[0]]).name
  const amount = idxs.length * each
  const whole = idxs.length === 4
  // Cerrar durante "Procesando" cancela el pago: no quedan pagos fantasma
  const close = () => { clearTimeout(timer.current); setStage('idle'); onClose() }

  const pay = () => {
    setStage('processing')
    timer.current = window.setTimeout(() => {
      const miss = missingParts(store.payments, b, date)
      setWas([0, 1, 2, 3].map((i) => !miss.includes(i)))
      actions.payParts(b.id, date, idxs, 'mercadopago', name)
      setStage('done')
    }, 1300)
  }
  const left = 4 - paidCount(store.payments, b, date)

  return (
    <Sheet open onClose={close} title={stage === 'done' ? 'Pago' : whole ? 'Pagar el turno' : idxs.length > 1 ? 'Pagar lo que falta' : 'Pagar mi parte'}>
      {stage !== 'done' ? (
        <>
          <div className="checkout-amount">
            <small>{name} · {fmtDay(date)} · {timeOn(b, date)} hs</small>
            <strong>{money(amount)}</strong>
            <span>{whole ? `El turno entero de ${b.group}` : idxs.length > 1 ? `${idxs.length} partes de ${money(each)} del turno de ${b.group}` : `Tu parte (1 de 4) del turno de ${b.group}`}</span>
          </div>
          <button className="btn btn-mp btn-lg btn-block" onClick={pay} disabled={stage === 'processing'}>
            {stage === 'processing' ? <><Loader2 className="spin" size={20} /> Procesando pago…</> : <><CreditCard size={20} /> Pagar con Mercado Pago</>}
          </button>
          <p className="hint center"><ShieldCheck size={14} /> Demo: el pago es simulado, no se cobra nada.</p>
        </>
      ) : (
        <ScoreMoment lit={was} fresh={idxs} unit="Pagaron" caption={`${b.group} · ${fmtDay(date)} · ${timeOn(b, date)} hs`}
          names={[0, 1, 2, 3].map((i) => initials((playerAt(store, b, date, i) ?? b.players[i]).name ?? ''))}>
          <h3 className="mo-title">{left === 0 ? '¡Turno confirmado!' : 'Pago recibido'}</h3>
          <div className="mo-rest">
            <p className="muted">{left === 0 ? 'El turno está pago. Nos vemos en la cancha.' : left === 1 ? 'Falta 1 parte para confirmar el turno.' : `Faltan ${left} partes para confirmar el turno.`}</p>
            <button className="btn btn-primary btn-lg btn-block" onClick={close}>Volver</button>
          </div>
        </ScoreMoment>
      )}
    </Sheet>
  )
}

/** PR3: la cancha vista de arriba con sus 4 partes, que se encienden de a una (decorativa: el texto la explica). */
function PartsCourt() {
  return (
    <svg className="parts-court" viewBox="0 0 64 104" width="64" height="104" aria-hidden focusable="false">
      <rect className="pc-bg" x="1" y="1" width="62" height="102" />
      <rect className="pc-q" x="2" y="2" width="30" height="50" />
      <rect className="pc-q" x="32" y="2" width="30" height="50" />
      <rect className="pc-q" x="2" y="52" width="30" height="50" />
      <rect className="pc-q" x="32" y="52" width="30" height="50" />
      <path className="pc-l" d="M1.5 1.5h61v101h-61zM1.5 24h61M1.5 80h61M32 24v56" />
      <path className="pc-net" d="M0 52h64" />
      <g className="pc-n"><rect x="17" y="44" width="30" height="16" /><text x="32" y="52.5" textAnchor="middle">4/4</text></g>
    </svg>
  )
}

/** Estado de una fecha según los pagos y la hora límite. */
function TurnBadge({ st, miss }: { st: TurnStatus; miss: number }) {
  if (st === 'confirmed') return <span className="badge ok">Confirmado</span>
  if (st === 'released') return <span className="badge bad">Liberado</span>
  if (st === 'suspended') return <span className="badge">Suspendido</span>
  const falta = miss === 4 ? 'Sin pagar' : miss === 1 ? 'Falta 1 parte' : `Faltan ${miss} partes`
  return st === 'late' ? <span className="badge bad">Vencido · {falta.toLowerCase()}</span> : <span className="badge warn">{falta}</span>
}

const appUrl = () => location.href.split('#')[0]
/** El link lleva el grupo adentro: así abre también en un celular que nunca lo vio. */
export const joinUrl = (b: FixedBooking) => `${appUrl()}#pay-${b.code}~${packGroup(b)}`
/** WhatsApp sin destinatario: el grupo elige a quién mandarle el código. */
export const shareLink = (b: FixedBooking) =>
  `https://wa.me/?text=${encodeURIComponent(`¡Sumate a jugar con ${b.group} en Nexo 46! Código del grupo: ${fmtCode(b.code)}. Entrá acá, mirá el turno y pagá tu parte: ${joinUrl(b)}`)}`
