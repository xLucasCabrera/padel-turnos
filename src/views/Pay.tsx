import { ClubLink } from './Club'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Pasos } from '../nexo/Pasos'
import gsap from 'gsap'
import fotoAmigos from '../assets/pagar-amigos.webp'
import texVidrio from '../assets/pagar-vidrio.webp'
import fotoPalas from '../assets/pagar-palas.webp'
import { flushSync } from 'react-dom'
import { ArrowRight, Check, ChevronLeft, Copy, Share2 } from 'lucide-react'
import { CambiarFecha } from './CambiarFecha'
import { AVISO_H, COURTS, singleByCode, addMinutes, WEEKDAYS_LONG, fromIso, type Single, reglaFaltas, canReschedule, absencesOf, actions, courtOn, courtNameOn, slotLive, slotOver, stateNow, iso, addDays, startOfWeek, fmtDay, money, blockAt, missText, oweOn, useStore, fmtCode, findBooking, rememberCode, slotDate, scheduleText, timeOn, packGroup, titular, turnLimit, turnStatus, turnDates, lateTurns, missingParts, rulesFor, type TurnStatus, type FixedBooking } from '../store'
import { ScoreMoment, Sheet, leaveStep, reduced, useReveal } from '../ui'
import { DemoPago, Procesando } from '../pago'
import { ClubFaq } from './Club'
import { CodeEntry } from './Join'

/** Un pago: el turno entero de una fecha. */
export type Target = { b: FixedBooking; date: string }

const limitText = (d: Date, now: Date) => {
  const hhmm = d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false })
  const day = iso(d) === iso(now) ? 'hoy' : iso(d) === iso(addDays(now, 1)) ? 'mañana' : `el ${fmtDay(iso(d)).toLowerCase()}`
  return `${day} a\u00a0las\u00a0${hhmm}` // PR7-05 la hora no queda sola en un renglón
}

export default function Pay({ bookingRef, setBookingRef }: { bookingRef: string | null; setBookingRef: (ref: string | null) => void }) {
  const store = useStore()
  const { bookings, payments, settings } = store
  const [openDate, setOpenDate] = useState<string | null>(null)
  const [target, setTarget] = useState<Target | null>(null)
  const [copied, setCopied] = useState<'ok' | 'fail' | null>(null)
  // PR5-01: la fecha vencida que se está pagando no se va de la lista mientras está la hoja (pinned); la cancha de esa
  // tarjeta queda como estaba (hold) para encenderse a la vista al cerrar; settled: la fecha recién pagada que se confirma
  const [pinned, setPinned] = useState<string | null>(null)
  const [hold, setHold] = useState<{ date: string; paid: boolean[] } | null>(null)
  const [settled, setSettled] = useState<string | null>(null)
  const grow = useRef<string | null>(null) // fecha que se abre sola después de retirar la pagada: se despliega animada
  const b = findBooking(bookings, bookingRef)
  const ref = useReveal<HTMLDivElement>([b?.id])
  useEffect(() => { if (b) rememberCode(b.code) }, [b?.code])
  useEffect(() => { setOpenDate(null) }, [b?.id])
  // PR5-01: después de pagar, la fecha pagada se ve confirmada en su lugar y, si ya no debe nada y pasó, se retira plegándose.
  // La siguiente fecha sube a ese lugar y se abre: quedás con su cabecera entera, debajo de la barra de arriba.
  const retire = !!(b && settled && !lateTurns(store, b, new Date()).includes(settled) && slotOver(settled, timeOn(b, settled)))
  useEffect(() => {
    if (!settled) return
    const card = ref.current?.querySelector<HTMLElement>(`.turn[data-date="${settled}"]`)
    const view = ref.current
    const rm = reduced()
    const html = document.documentElement
    // PR9-05 · Mientras se confirma y se retira la tarjeta, el navegador no corrige el scroll por su cuenta (anclaje): al cerrar
    // la hoja movía la página ~110 px y la tarjeta quedaba bajo la barra; al plegarse, el alto de la página se achicaba y la
    // página saltaba ~130 px. Ahora la tarjeta queda quieta debajo de la barra, se pliega a la vista y la siguiente sube a su lugar.
    html.classList.add('p9-hold')
    let held = false
    const release = () => {
      html.classList.remove('p9-hold')
      if (!held || !view) return
      held = false
      const natural = (() => { const m = view.style.minHeight; view.style.minHeight = ''; const h = view.offsetHeight; view.style.minHeight = m; return h })()
      gsap.to(view, { minHeight: natural, duration: rm ? 0 : 0.35, ease: 'power2.out', clearProps: 'minHeight' })
    }
    let finished = false
    const done = () => { finished = true; if (retire) { grow.current = 'next'; setPinned(null); setOpenDate(null) } setSettled(null); window.setTimeout(release, rm ? 0 : 450) }
    if (!card || !view) { done(); return }
    const top = headBottom() + 12
    const r0 = card.getBoundingClientRect()
    const fits = r0.top >= top && r0.top <= innerHeight * 0.45
    const want = fits ? r0.top : top
    if (!fits) window.scrollTo({ top: Math.max(0, scrollY + r0.top - want), behavior: rm ? 'auto' : 'smooth' })
    // Si algo mueve la página mientras se cierra la hoja, la tarjeta vuelve a su lugar antes de que se pinte el cuadro
    let guard = fits
    const pin = () => {
      if (!guard) return
      const r = card.getBoundingClientRect()
      if (Math.abs(r.top - want) > 1) window.scrollTo({ top: Math.max(0, scrollY + r.top - want), behavior: 'auto' })
    }
    window.addEventListener('scroll', pin, { passive: true })
    const stopGuard = window.setTimeout(() => { guard = false }, 600)
    let tw: gsap.core.Tween | undefined
    const t = window.setTimeout(() => {
      guard = false
      if (!retire || rm) return done()
      // El alto de la página queda sostenido mientras la tarjeta se pliega (si no, se achica y el scroll salta)
      view.style.minHeight = `${view.offsetHeight}px`
      held = true
      tw = gsap.to(card, { height: 0, opacity: 0, marginTop: 0, marginBottom: 0, paddingTop: 0, paddingBottom: 0, borderTopWidth: 0, borderBottomWidth: 0, duration: 0.44, ease: 'power3.inOut', onComplete: done })
    }, rm ? 1400 : 1700)
    return () => {
      clearTimeout(t); clearTimeout(stopGuard); window.removeEventListener('scroll', pin); tw?.kill()
      if (!finished) { html.classList.remove('p9-hold'); if (held) view.style.minHeight = '' }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settled])
  // PR9-05 · Mientras está la hoja de pago, la tarjeta que se paga no se mueve de su lugar en la pantalla: al pagar se va el
  // aviso de vencidos de arriba y todo sube. Antes lo compensaba el navegador (anclaje) y al cerrar la hoja lo deshacía
  // (la página saltaba ~100 px y la tarjeta quedaba bajo la barra). Ahora lo compensa la vista, con el anclaje apagado.
  const keepTop = useRef<number | null>(null)
  useLayoutEffect(() => {
    const html = document.documentElement
    if (target) html.classList.add('p9-hold')
    else if (!settled) html.classList.remove('p9-hold')
    const card = target ? ref.current?.querySelector<HTMLElement>(`.turn[data-date="${target.date}"]`) : null
    if (!card) { keepTop.current = null; return }
    const t = card.getBoundingClientRect().top
    if (keepTop.current !== null && Math.abs(t - keepTop.current) > 1) window.scrollTo({ top: Math.max(0, scrollY + t - keepTop.current), behavior: 'auto' })
    keepTop.current = card.getBoundingClientRect().top
  })
  useEffect(() => () => document.documentElement.classList.remove('p9-hold'), [])
  // La fecha que se abre sola después de retirar la pagada se despliega (de su cabecera a entera), sin salto
  useLayoutEffect(() => {
    if (!grow.current) return
    grow.current = null
    const card = ref.current?.querySelector<HTMLElement>('.turn.is-open')
    const head = card?.querySelector<HTMLElement>('.turn-head')
    if (!card || !head || reduced() || matchMedia('(min-width: 900px)').matches) return
    gsap.fromTo(card, { height: head.offsetHeight }, { height: card.offsetHeight, duration: 0.4, ease: 'power3.out', clearProps: 'height' })
  })

  // Un turno de una sola vez: no hay nada más que pagar, se ve cuándo y dónde
  const uno = b ? undefined : singleByCode(store.singles, bookingRef)
  useEffect(() => { if (uno) rememberCode(uno.code!) }, [uno?.code])
  if (uno) return <TurnoUnico key={uno.code} x={uno} salir={() => setBookingRef(null)} />

  // Sin grupo elegido: Pagar arranca pidiendo el código
  if (!b) return (
    <div ref={ref} className="view v-pay">
      <header className="view-head" data-anim>
        <div className="ed-head-foto" aria-hidden><img src={fotoPalas} alt="" width={600} height={750} decoding="async" /></div>
        <h1 className="view-title">Pagá tu turno</h1>
        <p className="muted">Entrá con tu código: ves tus fechas y pagás cada una en un solo pago.</p>
      </header>
      {bookingRef && <p className="note card" data-anim role="alert">No encontramos ese turno en este celular. Abrí el link que guardaste en WhatsApp al reservar, pedíselo al club, o probá con K7P-2QM.</p>}
      <Pasos pasos={[
        ['Entrás con tu código', 'El que te dimos al reservar.'],
        ['Pagás la fecha', 'Entera, en un solo pago con Mercado Pago.'],
        ['Queda confirmada', 'En el momento.'],
      ]} />
      {/* Se entra con el código, en un casillero de marcador */}
      <div className="pay-entry">
        <div className="pay-entry-main">
          <CodeEntry onFound={(x) => setBookingRef(x.code)} />
        </div>
        <a className="pay-how-cta" href="#book">
          <span><small>¿Todavía no tenés turno?</small><strong>Reservar turno</strong></span>
          <span className="dock-go" aria-hidden><ArrowRight size={18} /></span>
        </a>
      </div>
    </div>
  )

  const copy = async () => {
    try { await navigator.clipboard.writeText(fmtCode(b.code)); setCopied('ok'); setTimeout(() => setCopied(null), 1800) }
    catch { setCopied('fail') } // sin permiso para copiar (pasa dentro de Instagram)
  }
  const now = new Date()
  const owner = titular(b)
  // Lo vencido sin pagar (queda a nombre del titular) y los próximos turnos
  const late = lateTurns(store, b, now)
  // Un turno que ya pasó su hora límite pero todavía no se jugó está en lo vencido: no se repite en los próximos
  const next = turnDates(b, startOfWeek(now), 5).filter((d) => !slotOver(d, timeOn(b, d), 90, now) && !late.includes(d)).slice(0, 4)
  const lateShown = pinned && !late.includes(pinned) && !next.includes(pinned) ? [...late, pinned].sort() : late
  const turns = [...lateShown, ...next]
  const startPay = (t: Target) => {
    setOpenDate(t.date)
    if (late.includes(t.date)) setPinned(t.date)
    const m = missingParts(payments, t.b, t.date)
    setHold({ date: t.date, paid: [0, 1, 2, 3].map((i) => !m.includes(i)) })
    setTarget(t)
  }
  const endPay = (paidNow: boolean) => {
    const d = target?.date
    setTarget(null)
    setHold(null)
    if (paidNow && d) setSettled(d)
    else setPinned(null)
  }
  const firstOpen = next.find((d) => turnStatus(store, b, d, now) === 'open')
  const shown = openDate ?? late[0] ?? firstOpen ?? next[0]
  const faltas = absencesOf(store, b)
  const lateTotal = late.reduce((n, d) => n + oweOn(store, b, d), 0)

  return (
    <div ref={ref} className="view v-pay">
      <header className="view-head group-head ed-has-tex" data-anim>
        <div className="ed-tex" aria-hidden style={{ backgroundImage: `url(${texVidrio})` }} />
        <button className="head-link" onClick={() => setBookingRef(null)}><ChevronLeft size={16} /> Entrar con otro código</button>
        <h1 className="view-title">Tu turno fijo</h1>
        <p className="muted">{scheduleText(b)}&nbsp;hs, a nombre de {owner.name.replace(/ (?=\S+$)/, '\u00a0')}</p>{/* PR7-05 la inicial no queda sola */}
        <div className="code-strip">
          <span className="code-strip-label">Tu código</span>
          <strong className="code">{fmtCode(b.code)}</strong>
          <button className="icon-btn on-dark" onClick={copy} aria-label="Copiar código">{copied === 'ok' ? <Check size={18} /> : <Copy size={18} />}</button>
          <a className="icon-btn on-dark" href={shareLink(b)} target="_blank" rel="noreferrer" aria-label="Guardar el link en WhatsApp"><Share2 size={18} /></a>
          <span className="sr-only" aria-live="polite">{copied === 'ok' ? 'Código copiado' : ''}</span>
        </div>
        {faltas.length > 0 && <p className="el-aviso-falta">Faltaste el {faltas.map(fmtDay).join(', ').toLowerCase()}. {reglaFaltas(b.weekdays.length)}</p>}
        {copied === 'fail' && <p className="r22-copy" role="alert">No se pudo copiar: mantené apretado el código y elegí «Copiar».</p>}
      </header>

      {late.length > 0 && (
        <p className="turn-alert" data-anim role="status">
          <strong>{money(lateTotal)} vencidos</strong> a tu nombre. Los podés pagar acá abajo.
        </p>
      )}
      <h2 className="turn-title" data-anim>{lateShown.length ? 'Vencidos y próximos turnos' : 'Próximos turnos'}</h2>

      {store.singles.filter((x) => Object.entries(store.moved ?? {}).some(([k, id]) => id === x.id && k.startsWith(`${b.id}|`)) && !slotOver(x.date, x.time, 90, now)).map((x) => (
        <p key={x.id} id={`pasada-${x.id}`} tabIndex={-1} className="el-pasada"><b>{fmtDay(x.date)} {x.time}, {COURTS.find((c) => c.id === x.courtId)!.name}</b>Es la fecha que cambiaste. Ya está paga.</p>
      ))}
      {turns.map((d) => {
        const st = turnStatus(store, b, d, now)
        const miss = missingParts(payments, b, d)
        const owe = oweOn(store, b, d)
        const paid = [0, 1, 2, 3].map((i) => !miss.includes(i))
        const cells = hold?.date === d ? hold.paid : paid
        const open = shown === d
        const canPay = st === 'open' || st === 'late'
        const limit = turnLimit(b, d, settings)
        const off = blockAt(store.blocks, courtOn(b, d), d, timeOn(b, d))
        const live = slotLive(d, timeOn(b, d), 90, now) && st !== 'released' && st !== 'suspended' // se está jugando: sigue a la vista hasta que termina
        return (
          <section key={d} data-date={d} className={`occ card turn turn-${st} ${open ? 'is-open' : ''} ${settled === d ? 'is-settled' : ''}`} data-anim>
            <button className="turn-head" aria-expanded={open} onClick={() => setOpenDate(open ? '' : d)}>
              <div>
                <h3>{fmtDay(d)} <span>{timeOn(b, d)}&nbsp;hs, {courtNameOn(b, d).replace(' ', '\u00a0')}</span></h3>
                <TurnBadge st={st} miss={miss.length} />
                {live && <span className="r22-live">Jugando ahora</span>}
                <small className="turn-sub">
                  {st === 'open' ? (limit.getTime() >= slotDate(d, timeOn(b, d)).getTime() ? `Pagá antes de que empiece: ${limitText(limit, now)}` : `Se paga hasta ${limitText(limit, now)}`) : st === 'late' ? `Falta pagar ${money(owe)}`
                    : st === 'released' ? 'Venció sin pago: el club liberó la cancha para esta fecha' : st === 'suspended' ? `Suspendido por el club${off?.reason ? `: ${off.reason}` : ''}` : 'Está pago: nos vemos en la cancha'}
                </small>
              </div>
              <PayCourt cells={cells} late={st === 'late'} />
            </button>
            {open && st !== 'released' && st !== 'suspended' && (
              <>
                {canPay && (
                  <div className="turn-foot">
                    <button className="btn btn-lg btn-block btn-mp" onClick={() => startPay({ b, date: d })}>
                      {miss.length === 4 ? 'Pagar el turno' : 'Pagar lo que falta'} <span className="fj-amt">{money(owe)}</span>
                    </button>
                    <p className="hint mj1-rule">{st !== 'open' ? `Esta fecha ya venció y quedó a tu nombre.`
                      : miss.length === 4 && rulesFor(settings, b, d).policy === 'release' ? `Se paga entero, en un solo pago. Si ${limitText(limit, now)} no está pago, se libera solo esta fecha.`
                      : `Se paga entero, en un solo pago. Si ${limitText(limit, now)} no está pago, queda como deuda a tu nombre.`}</p>
                  </div>
                )}
                {!canPay && !canReschedule(store, b, d, now) && <div className="turn-foot"><p className="hint">{slotDate(d, timeOn(b, d)) > now ? `Falta menos de ${AVISO_H} h: ya no se puede cambiar la fecha.` : 'Ya empezó. Que lo disfrutes.'}</p></div>}
                {canReschedule(store, b, d, now) && <CambiarFecha b={b} date={d} onDone={(x) => requestAnimationFrame(() => { const e = document.getElementById(`pasada-${x.id}`); e?.scrollIntoView({ block: 'center' }); e?.focus({ preventScroll: true }) })} />}
              </>
            )}
          </section>
        )
      })}
      {turns.length === 0 && <p className="card occ-empty" data-anim>No tenés turnos en las próximas semanas.</p>}
      <ClubFaq hours={settings.deadlineHours} release={settings.policy === 'release'} group={b.group} schedule={`${scheduleText(b)} hs`} />

      <Checkout key={target ? `${target.b.id}${target.date}` : 'none'} target={target} onClose={endPay} />
    </div>
  )
}

export function Checkout({ target, onClose }: { target: Target | null; onClose: (paid: boolean) => void }) {
  const store = useStore()
  const [stage, setStage] = useState<'idle' | 'processing' | 'done' | 'lost'>('idle')
  const [paid, setPaid] = useState(0) // cuánto se cobró, para el marcador
  const timer = useRef<number>()
  const payBtn = useRef<HTMLButtonElement>(null)
  const live = useRef(true) // PR9-02 si se cerró durante la salida del "Procesando", el pago no se registra
  useEffect(() => { live.current = true; return () => { live.current = false; clearTimeout(timer.current) } }, [])

  if (!target) return null
  const { b, date } = target
  const payer = titular(b).name
  const owe = oweOn(store, b, date)
  const whole = missingParts(store.payments, b, date).length === 4
  // Cerrar durante "Procesando" cancela el pago: no quedan pagos fantasma
  const close = () => { clearTimeout(timer.current); live.current = false; const paidNow = stage === 'done'; setStage('idle'); onClose(paidNow) }

  // Se pagó este turno mientras la hoja estaba abierta: se avisa y no se cobra dos veces
  const already = stage !== 'done' && owe === 0
  // NEXO-2 · Si venció con la hoja abierta, el club ya pudo dársela a otro: no se cobra
  const lost = stage !== 'done' && ['released', 'suspended'].includes(turnStatus(store, b, date))
  const pay = () => {
    if (already) return
    if (['released', 'suspended'].includes(turnStatus(stateNow(), b, date))) return setStage('lost')
    setStage('processing')
    live.current = true
    // PR5: el pago (store) y el marcador entran en el mismo cuadro (flushSync), sin un paso intermedio
    // PR9-02 · Al confirmarse, el "Procesando" sale (100 ms) y después entra el marcador: sin cambio de golpe
    timer.current = window.setTimeout(() => leaveStep(payBtn.current, () => live.current && flushSync(() => {
      if (['released', 'suspended'].includes(turnStatus(stateNow(), b, date))) return setStage('lost')
      // Lo que se cobra es lo que se mostró: si en el medio alguien pagó, no se cobra
      if (oweOn(stateNow(), b, date) !== owe) return setStage('idle')
      setPaid(owe)
      actions.payTurn(b.id, date, 'mercadopago', payer)
      setStage('done')
    })), 1300)
  }
  const played = slotDate(date, timeOn(b, date)) <= new Date() // R2-QA-2 · fecha que ya pasó: se salda una deuda

  return (
    <Sheet open onClose={close} title={stage === 'done' ? 'Pago' : 'Pagar el turno'}>
      {lost || stage === 'lost' ? (
        <div role="alert">
          <p className="note card r22-paid"><strong>Esta fecha ya no se puede pagar</strong> No se te cobró nada. {turnStatus(store, b, date) === 'suspended' ? 'El club suspendió esa fecha.' : 'Venció el plazo sin pago y se liberó. El resto de tus fechas sigue igual.'}</p>
          <button className="btn btn-primary btn-lg btn-block" onClick={close}>Volver a tu turno</button>
        </div>
      ) : already ? (
        <div role="alert">
          <p className="note card r22-paid"><strong>Este turno ya está pago</strong> No se te cobró nada.</p>
          <button className="btn btn-primary btn-lg btn-block" onClick={close}>Volver a tu turno</button>
        </div>
      ) : stage !== 'done' ? (
        <>
          <div className="checkout-amount">
            <small>{fmtDay(date)} · {timeOn(b, date)}&nbsp;hs</small>
            <strong>{money(owe)}</strong>
            <span>{whole ? 'El turno entero, en un solo pago' : 'Lo que falta para completar el turno'}</span>
          </div>
          <button ref={payBtn} className="btn btn-mp btn-lg btn-block" onClick={pay} disabled={stage === 'processing'}>
            {stage === 'processing' ? <Procesando /> : <>Pagar con Mercado Pago</>}
          </button>
          <DemoPago />
        </>
      ) : (
        <ScoreMoment lit={[false, false, false, false]} fresh={[0, 1, 2, 3]} unit={money(paid)} sello="Pago" caption={`${fmtDay(date)} · ${timeOn(b, date)}\u00a0hs`}>
          <div className="ed-amigos" aria-hidden><img src={fotoAmigos} alt="" width={640} height={464} decoding="async" /></div>
          <h3 className="mo-title p6-mo">{played ? '¡Deuda saldada!' : '¡Turno confirmado!'}</h3>
          <div className="mo-rest">
            <p className="muted">{played ? `Gracias, ${payer.split(' ')[0]}. Esta fecha ya está paga: no queda nada pendiente.` : 'El turno está pago. Nos vemos en la cancha.'}</p>
            <button className="btn btn-lg btn-block btn-primary" onClick={close}>Listo</button>
          </div>
        </ScoreMoment>
      )}
    </Sheet>
  )
}

/** Borde de abajo de la barra fija de arriba (para dejar una tarjeta entera debajo). */
const headBottom = () => Math.max(0, document.querySelector('.topbar')?.getBoundingClientRect().bottom ?? 0)

/**
 * PR5-02: la cancha chica de cada fecha: encendida si está paga. Al pagarse entra con un barrido de abajo.
 */
function PayCourt({ cells, late }: { cells: boolean[]; late: boolean }) {
  const el = useRef<HTMLSpanElement>(null)
  const last = useRef(cells)
  const sig = cells.map(Number).join('')
  useLayoutEffect(() => {
    const prev = last.current
    last.current = cells
    const root = el.current
    if (!root) return
    const fresh = cells.flatMap((c, i) => (c && !prev[i] ? [root.querySelector<HTMLElement>(`[data-i="${i}"]`)!] : []))
    if (!fresh.length) return
    fresh.forEach((q) => q.classList.add('is-fresh'))
    const off = window.setTimeout(() => fresh.forEach((q) => q.classList.remove('is-fresh')), 1500)
    if (!reduced()) gsap.fromTo(fresh, { clipPath: 'inset(100% 0 0 0)' }, { clipPath: 'inset(0% 0 0 0)', duration: 0.3, ease: 'power2.out', stagger: 0.07, delay: 0.12, clearProps: 'clipPath' })
    return () => clearTimeout(off)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig])
  const full = cells.every(Boolean)
  return (
    <span ref={el} className={`pcourt ${late ? 'is-late' : ''} ${full ? 'is-full' : ''}`} role="img" aria-label={full ? 'Turno pago' : 'Turno sin pagar'}>
      {cells.map((c, i) => (
        <span key={i} data-i={i} className={`pq ${c ? 'is-paid' : 'is-due'}`} />
      ))}
      <i className="pnet" aria-hidden />
    </span>
  )
}

/** Estado de una fecha según los pagos y la hora límite. */
function TurnBadge({ st, miss }: { st: TurnStatus; miss: number }) {
  if (st === 'confirmed') return <span className="badge ok">Confirmado</span>
  if (st === 'released') return <span className="badge bad">Liberado</span>
  if (st === 'suspended') return <span className="badge">Suspendido</span>
  const falta = missText(miss)[0].toUpperCase() + missText(miss).slice(1)
  return st === 'late' ? <span className="badge bad">Vencido · {falta.toLowerCase()}</span> : <span className="badge warn">{falta}</span>
}

export const appUrl = () => location.href.split('#')[0]
/** El link lleva el turno adentro: así abre también en un celular que nunca lo vio. */
export const joinUrl = (b: FixedBooking) => `${appUrl()}#pay-${b.code}~${packGroup(b)}`
/** WhatsApp sin destinatario: quien lo toca elige a quién (para guardárselo, o el club para mandárselo al titular). */
export const shareLink = (b: FixedBooking) => wa(
  `Turno fijo de pádel en Nexo 46, a nombre de ${titular(b).name}: ${scheduleText(b)} hs.\n` +
  `Para ver las fechas y pagarlas, sin registrarse: ${joinUrl(b)}\n` +
  `Si el link no abre, en Pagar va el código ${fmtCode(b.code)}.`)
const wa = (text: string) => `https://wa.me/?text=${encodeURIComponent(text)}`

/** El turno de una sola vez, para quien lo reservó en la página o se lo dieron en el mostrador. */
function TurnoUnico({ x, salir }: { x: Single; salir: () => void }) {
  const d = fromIso(x.date), cuando = `${WEEKDAYS_LONG[d.getDay()]} ${d.getDate()}/${d.getMonth() + 1}`, cancha = COURTS.find((c) => c.id === x.courtId)!.name
  const cierre = blockAt(useStore().blocks, x.courtId, x.date, x.time), ya = slotOver(x.date, x.time), pagado = x.payment ? x.payment.amount ?? x.price : 0
  return (
    <div className="view v-pay v-uno">
      <header className="view-head group-head ed-has-tex">
        <div className="ed-tex" aria-hidden style={{ backgroundImage: `url(${texVidrio})` }} />
        <button className="head-link" onClick={salir}><ChevronLeft size={16} /> Entrar con otro código</button>
        <h1 className="view-title">Tu turno</h1>
        <p className="muted">Código {fmtCode(x.code!)}, a nombre de {x.name}</p>
      </header>
      <div className="r22-tk"><h2 className="r22-tk-t"><span>{cuando}</span> <span>{x.time}</span> <em><i>{cierre ? 'no se juega.' : ya ? 'ya se jugó.' : x.espera && !pagado ? 'te espera.' : 'es tuyo.'}</i></em></h2><p className="r22-tk-s">{cancha}, de {x.time} a {addMinutes(x.time, 90)}</p></div>
      {!(cierre && !pagado) && <p className="uno-pago"><strong>{pagado ? `Pagaste ${money(pagado)}.` : `Falta pagar ${money(x.price)}.`}</strong> {pagado ? 'No queda nada por pagar.' : x.espera ? `Te guardamos la cancha hasta las ${String(new Date(x.espera).getHours()).padStart(2, '0')}:${String(new Date(x.espera).getMinutes()).padStart(2, '0')}.` : 'Se paga en el club.'}</p>}
      {cierre && <p className="uno-pago"><strong>El club cerró esa cancha: {cierre.reason.toLowerCase()}.</strong> {pagado ? 'Escribile y te pasan el turno a otra cancha o a otro día.' : 'No hay nada para pagar. Podés elegir otro horario.'}</p>}
      {!pagado && !cierre && x.espera && <button type="button" className="btn btn-primary btn-lg btn-block" onClick={() => actions.paySingle(x.id, 'mercadopago')}>Pagar {money(x.price)} con Mercado Pago</button>}
      {!ya && !(cierre && !pagado) && <p className="muted">¿No podés ir? <ClubLink text={`Hola, soy ${x.name}. Tengo un turno el ${fmtDay(x.date)} a las ${x.time} en la ${cancha} (código ${fmtCode(x.code!)}) y no puedo ir.`}>Avisale al club por WhatsApp</ClubLink>.{pagado ? ' Si cancelás, perdés el turno y no se devuelve la plata.' : ''}</p>}
      <a className="btn btn-ghost-dark btn-lg btn-block" href="#book">Reservar otro turno</a>
    </div>
  )
}
