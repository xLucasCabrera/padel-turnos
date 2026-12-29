import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import gsap from 'gsap'
import fotoAmigos from '../assets/pagar-amigos.webp'
import texVidrio from '../assets/pagar-vidrio.webp'
import fotoPalas from '../assets/pagar-palas.webp'
import { flushSync } from 'react-dom'
import { ArrowRight, Check, ChevronLeft, Copy, Loader2, Share2, UserMinus, Wallet, UserPlus } from 'lucide-react'
import { COURTS, actions, courtOn, holderAt, slotLive, slotOver, stateNow, iso, addDays, startOfWeek, fmtDay, money, blockAt, paidCount, payKey, shareOn, useStore, fmtCode, playerAt, isSub, findBooking, rememberCode, slotDate, scheduleText, timeOn, packGroup, titular, turnLimit, turnStatus, turnDates, lateTurns, missingParts, rulesFor, type TurnStatus, type FixedBooking } from '../store'
import { ScoreMoment, Sheet, initials, leaveStep, reduced, useReveal } from '../ui'
import { CourtArt, CourtBoard } from '../courtart'
import { ClubFaq, ClubLink } from './Club'
import { CodeEntry, TakeSpot, WhoAmI, WhoLine, knowsMe, loadMe, ownsGroup, saidNotIn, seatOf } from './Join'

/** Un pago: una o varias partes (de 4) del turno de una fecha. */
export type Target = { b: FixedBooking; date: string; idxs: number[]; name?: string; /** PR9-03 la parte es tuya */ mine?: boolean; /** R2-QA-1 quién pone la plata (el lugar sigue siendo del jugador) */ payer?: string }

/** PR5: quién ocupa cada lugar esa fecha, igual que la lista ('' = lugar libre: "no va" o nunca se completó). */
const spotName = (store: ReturnType<typeof useStore>, b: FixedBooking, d: string, i: number) => {
  const who = playerAt(store, b, d, i)
  return who || store.payments[payKey(b.id, d, i)] ? who?.name ?? b.players[i].name ?? '' : ''
}

const limitText = (d: Date, now: Date) => {
  const hhmm = d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false })
  const day = iso(d) === iso(now) ? 'hoy' : iso(d) === iso(addDays(now, 1)) ? 'mañana' : `el ${fmtDay(iso(d)).toLowerCase()}`
  return `${day} a\u00a0las\u00a0${hhmm}` // PR7-05 la hora no queda sola en un renglón
}

export default function Pay({ bookingRef, setBookingRef }: { bookingRef: string | null; setBookingRef: (ref: string | null) => void }) {
  const store = useStore()
  const { bookings, payments, settings } = store
  const [openDate, setOpenDate] = useState<string | null>(null)
  const [askFree, setAskFree] = useState<string | null>(null)
  // QA2-jugador-1 · "Sí, no voy": se cancela al tocar afuera (o Tab a otro lado / Escape); un doble toque pegado al "No voy" no cuenta
  const askAt = useRef(0)
  useEffect(() => {
    if (!askFree) return
    const out = (e: PointerEvent) => { if (!(e.target as Element | null)?.closest?.('[data-confirm]')) setAskFree(null) }
    document.addEventListener('pointerdown', out, true)
    return () => document.removeEventListener('pointerdown', out, true)
  }, [askFree])
  const [target, setTarget] = useState<Target | null>(null)
  const [take, setTake] = useState<{ b: FixedBooking; date: string; idx: number } | null>(null)
  // R2-QA-6 · Sin saber quién sos, tocar un pago pide primero "¿Quién sos?" y después abre ese pago
  const [pendingPay, setPendingPay] = useState<Target | null>(null)
  const startPayRef = useRef<(t: Target) => void>()
  useEffect(() => { setPendingPay(null) }, [bookingRef])
  const [copied, setCopied] = useState<'ok' | 'fail' | null>(null)
  const [whoTick, setWhoTick] = useState(0) // PR9-03 vuelve a leer quién sos después de elegir
  const [picking, setPicking] = useState(false) // PR10-03 "No soy Juan": se vuelve a abrir la pregunta
  const pickedOnce = useRef(false)
  useEffect(() => { setPicking(false) }, [bookingRef])
  // PR10-03 · Foco: al abrir la pregunta va a su título; al elegir o cancelar vuelve al acceso "No soy…"
  useEffect(() => {
    if (picking) { pickedOnce.current = true; document.getElementById('p9-who-t')?.focus({ preventScroll: true }); return }
    if (pickedOnce.current) document.querySelector<HTMLElement>('.p10-who-btn')?.focus({ preventScroll: true })
  }, [picking])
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
  // R3-QA-1 · Link de reemplazo (#pay-CODIGO~datos~AAAAMMDD.lugar): en este celular ese lugar queda libre y se abre "Tomar el lugar"
  useEffect(() => {
    const m = /~(\d{4})(\d{2})(\d{2})\.([0-3])$/.exec(location.hash)
    if (!b || !m) return
    const d = `${m[1]}-${m[2]}-${m[3]}`, i = +m[4]
    const s = store
    if (!turnDates(b, startOfWeek(new Date()), 5).includes(d) || turnStatus(s, b, d) !== 'open' || s.payments[payKey(b.id, d, i)] || s.subs[payKey(b.id, d, i)]) return
    if (!s.freed[payKey(b.id, d, i)] && b.players[i]?.name) actions.free(b.id, d, i)
    setOpenDate(d)
    setTake({ b, date: d, idx: i })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [b?.id])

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

  // Sin grupo elegido: Pagar arranca pidiendo el código
  if (!b) return (
    <div ref={ref} className="view v-pay">
      <header className="view-head" data-anim>
        <div className="ed-head-foto" aria-hidden><img src={fotoPalas} alt="" width={600} height={750} decoding="async" /></div>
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
            <CourtArt />
          </div>
          <ol>
            <li><strong>Entrás con el código</strong><small>El que te pasó quien reservó</small></li>
            <li><strong>Pagás tu parte</strong><small>O el turno entero, con Mercado Pago</small></li>
            <li><strong>Turno confirmado</strong><small>Cuando está pago entero (4 partes o el titular)</small></li>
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
  const copy = async () => {
    try { await navigator.clipboard.writeText(fmtCode(b.code)); setCopied('ok'); setTimeout(() => setCopied(null), 1800) }
    catch { setCopied('fail') } // sin permiso para copiar (pasa dentro de Instagram)
  }
  const now = new Date()
  const owner = titular(b)
  // PR6-07: si quien mira es la titular (reservó en este celular o es su WhatsApp), lo suyo con los lugares libres es invitar
  const me = loadMe(bookings)
  const iOwn = ownsGroup(b, me)
  // PR9-03 · Quién sos dentro del grupo (por fecha: un reemplazo juega solo algunas). Sin datos guardados, se pregunta una vez.
  // PR10-03 · "No estoy en la lista" vale aunque tus datos coincidan con alguien del grupo (lo podés deshacer eligiendo tu nombre)
  const notIn = saidNotIn(b.code)
  const seat = (d: string) => notIn ? -1 : seatOf(me, (i) => playerAt(store, b, d, i), iOwn)
  const askWho = !knowsMe(me) && !iOwn && !notIn
  // Lo vencido con partes sin pagar (queda a nombre del titular) y los próximos turnos
  const late = lateTurns(store, b, now)
  // Un turno que ya pasó su hora límite pero todavía no se jugó está en lo vencido: no se repite en los próximos
  const next = turnDates(b, startOfWeek(now), 5).filter((d) => !slotOver(d, timeOn(b, d), 90, now) && !late.includes(d)).slice(0, 4)
  const lateShown = pinned && !late.includes(pinned) && !next.includes(pinned) ? [...late, pinned].sort() : late
  const turns = [...lateShown, ...next]
  // PR10-03 · Con qué nombre te ve el grupo (el de la primera fecha en que jugás)
  const myDate = turns.find((d) => seat(d) >= 0)
  const mySeat = myDate ? seat(myDate) : -1
  const member = !!myDate // MJ1-pagar: jugás en alguna fecha (aunque en esta dijiste "no voy")
  const myName = myDate ? (playerAt(store, b, myDate, mySeat)?.name ?? b.players[mySeat].name ?? null) : null
  /** R2-QA-1 · Quién paga: el que está identificado en este celular (su nombre en el grupo, o sus datos guardados). */
  const whoPays = () => {
    const m = loadMe(store.bookings)
    const own = ownsGroup(b, m)
    if (!saidNotIn(b.code)) for (const d of turns) { const s = seatOf(m, (i) => playerAt(store, b, d, i), own); if (s >= 0) return playerAt(store, b, d, s)?.name ?? b.players[s].name }
    return knowsMe(m) ? m.name.trim() : undefined
  }
  const startPay = (t0: Target) => {
    const payer = t0.payer ?? whoPays()
    if (!payer && askWho) {
      // R2-QA-6 · Primero "¿Quién sos?" (queda arriba): al elegir, se abre este mismo pago
      setPendingPay(t0)
      const who = document.getElementById('p9-who-t')
      who?.scrollIntoView({ block: 'center', behavior: reduced() ? 'auto' : 'smooth' }); who?.focus({ preventScroll: true })
      return
    }
    const t = { ...t0, payer }
    setOpenDate(t.date)
    if (late.includes(t.date)) setPinned(t.date)
    const m = missingParts(payments, t.b, t.date)
    setHold({ date: t.date, paid: [0, 1, 2, 3].map((i) => !m.includes(i)) })
    setTarget(t)
  }
  startPayRef.current = startPay
  const endPay = (paidNow: boolean) => {
    const d = target?.date
    setTarget(null)
    setHold(null)
    if (paidNow && d) setSettled(d)
    else setPinned(null)
  }
  const firstOpen = next.find((d) => turnStatus(store, b, d, now) === 'open')
  const shown = openDate ?? late[0] ?? firstOpen ?? next[0]
  // Invitado que recién llega: el primer lugar libre de la primera fecha abierta, a un toque desde «¿Quién sos?»
  const spotDate = next.find((d) => turnStatus(store, b, d, now) === 'open' && [0, 1, 2, 3].some((i) => !playerAt(store, b, d, i) && !payments[payKey(b.id, d, i)]))
  const spot = spotDate ? { amount: shareOn(settings, spotDate), onTake: () => { setOpenDate(spotDate); setTake({ b, date: spotDate, idx: [0, 1, 2, 3].find((i) => !playerAt(store, b, spotDate, i) && !payments[payKey(b.id, spotDate, i)])! }) } } : null
  const lateTotal = late.reduce((n, d) => n + missingParts(payments, b, d).length * shareOn(settings, d), 0)

  return (
    <div ref={ref} className="view v-pay">
      <header className="view-head group-head ed-has-tex" data-anim>
        <div className="ed-tex" aria-hidden style={{ backgroundImage: `url(${texVidrio})` }} />
        <button className="head-link" onClick={() => setBookingRef(null)}><ChevronLeft size={16} /> Cambiar de grupo</button>
        <h1 className="view-title">{b.group}</h1>
        <p className="muted">{court.name} · {scheduleText(b)}&nbsp;hs · titular: {owner.name.replace(/ (?=\S+$)/, '\u00a0')}</p>{/* PR7-05 la inicial no queda sola */}
        <div className="code-strip">
          <span className="code-strip-label">Código</span>
          <strong className="code">{fmtCode(b.code)}</strong>
          <button className="icon-btn on-dark" onClick={copy} aria-label="Copiar código">{copied === 'ok' ? <Check size={18} /> : <Copy size={18} />}</button>
          <a className="icon-btn on-dark" href={shareLink(b, shareOn(settings, next[0] ?? iso(now)))} target="_blank" rel="noreferrer" aria-label="Compartir código por WhatsApp"><Share2 size={18} /></a>
          <span className="sr-only" aria-live="polite">{copied === 'ok' ? 'Código copiado' : ''}</span>
        </div>
        {copied === 'fail' && <p className="r22-copy" role="alert">No se pudo copiar: mantené apretado el código y elegí «Copiar».</p>}
      </header>

      {late.length > 0 && (
        <p className="turn-alert" data-anim role="status">
          <strong>{money(lateTotal)} vencidos</strong> a nombre de {owner.name}, titular del turno. Se pueden pagar acá abajo.
        </p>
      )}
      {askWho && <WhoAmI b={b} spot={spot} onPick={() => { setWhoTick(whoTick + 1); if (!pendingPay) requestAnimationFrame(() => document.querySelector<HTMLElement>('.p10-who-btn')?.focus({ preventScroll: true })); if (pendingPay) { const t = pendingPay; setPendingPay(null); window.setTimeout(() => startPayRef.current?.(t), 0) } }} />}
      {pendingPay && askWho && <p className="hint fj-who-first" role="status">Elegí tu nombre para pagar: así queda quién pagó.</p>}
      {!askWho && (picking
        ? <WhoAmI b={b} current={mySeat} onPick={() => { setPicking(false); setWhoTick(whoTick + 1) }} onCancel={() => setPicking(false)} />
        : <WhoLine name={myName} onChange={() => setPicking(true)} />)}
      <h2 className="turn-title" data-anim>{lateShown.length ? 'Vencidos y próximos turnos' : 'Próximos turnos'}</h2>

      {turns.map((d) => {
        const st = turnStatus(store, b, d, now)
        const miss = missingParts(payments, b, d)
        const each = shareOn(settings, d)
        const paid = [0, 1, 2, 3].map((i) => !miss.includes(i))
        const cells = [0, 1, 2, 3].map((i) => ({ name: initials(spotName(store, b, d, i)), paid: hold?.date === d ? hold.paid[i] : paid[i] }))
        const open = shown === d
        const canPay = st === 'open' || st === 'late'
        const limit = turnLimit(b, d, settings)
        const off = blockAt(store.blocks, courtOn(b, d), d, timeOn(b, d))
        const live = slotLive(d, timeOn(b, d), 90, now) && st !== 'released' && st !== 'suspended' // se está jugando: sigue a la vista hasta que termina
        // Lugares libres: los que alguien dejó («No voy») y los que el grupo nunca completó
        const leftBy = [0, 1, 2, 3].filter((i) => store.freed[payKey(b.id, d, i)] && !payments[payKey(b.id, d, i)])
        const free = [0, 1, 2, 3].filter((i) => !playerAt(store, b, d, i) && !payments[payKey(b.id, d, i)]).length
        // PR9-03 · Tu fila lleva el botón principal; las de los demás, el secundario. Sin saber quién sos, el único principal
        // es pagar el turno entero (antes había hasta cinco botones verdes en una tarjeta)
        const mi = seat(d)
        const inside = mi >= 0 || iOwn || member
        // «Al final voy»: tu propio lugar, si te bajaste de esta fecha y sigue libre
        const gone = notIn ? -1 : leftBy.find((i) => seatOf(me, (j) => (j === i ? holderAt(b, d, i) : null), false) === i) ?? -1
        // De afuera con un lugar libre: lo tuyo es tomar el lugar (verde); pagar el turno entero queda secundario
        // Pedido de Lucas: "Pagar el turno entero" va en verde siempre, salvo para alguien de afuera con un lugar libre
        // (ahí lo suyo es tomar el lugar)
        const wholeMain = !(st === 'open' && !inside && free > 0 && !askWho)
        return (
          <section key={d} data-date={d} className={`occ card turn turn-${st} ${open ? 'is-open' : ''} ${settled === d ? 'is-settled' : ''}`} data-anim>
            <button className="turn-head" aria-expanded={open} onClick={() => setOpenDate(open ? '' : d)}>
              <div>
                <h3>{fmtDay(d)} <span>{timeOn(b, d)}&nbsp;hs</span></h3>
                <TurnBadge st={st} miss={miss.length} />
                {live && <span className="r22-live">Jugando ahora</span>}
                <small className="turn-sub">
                  {st === 'open' ? (limit.getTime() >= slotDate(d, timeOn(b, d)).getTime() ? `Pagá antes de que empiece: ${limitText(limit, now)}` : `Se paga hasta ${limitText(limit, now)}`) : st === 'late' ? `Falta ${money(miss.length * each)}: lo debe ${owner.name}`
                    : st === 'released' ? 'Venció sin ningún pago: el club liberó la cancha para esta fecha' : st === 'suspended' ? `Suspendido por el club${off?.reason ? `: ${off.reason}` : ''}` : `Pagado: ${money(4 * each)}`}
                </small>
              </div>
              <PayCourt cells={cells} late={st === 'late'} />
            </button>
            {open && st !== 'released' && st !== 'suspended' && (
              <>
                <CourtBoard cells={[0, 1, 2, 3].map((i) => {
                  const pay = payments[payKey(b.id, d, i)], who = playerAt(store, b, d, i)
                  return { name: who?.name || (pay ? pay.name || b.players[i].name : 'Libre'), tone: pay ? 'paid' : !who ? 'free' : st === 'late' ? 'late' : 'due', note: pay ? (pay.name && who && pay.name !== who.name ? `Pagó ${pay.name}` : 'Pagó') : who ? money(each) : 'Falta uno' }
                })} />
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
                          <small>{freed ? (i === gone ? 'No vas esta fecha. ' : `${holderAt(b, d, i)?.name || 'Un jugador'} no va. `) : ''}{inside && st === 'open' ? 'Para quien invites por WhatsApp.' : 'Se suma con el código del grupo.'}</small>
                        </div>
                        {st === 'open' && freed && (i === gone || iOwn) && <div className="row-actions">
                          <button className="btn btn-sm btn-ghost-dark" onClick={() => actions.unfree(b.id, d, i)}>{i === gone ? 'Al final voy' : 'Al final va'}</button>
                        </div>}
                        {st === 'open' && !inside && <div className="row-actions">
                          <a className="icon-btn" href={shareLink(b, shareOn(settings, next[0] ?? iso(now)))} target="_blank" rel="noreferrer" aria-label="Pasar el código por WhatsApp"><Share2 size={18} /></a>
                          <button className={`btn btn-sm ${askWho ? 'btn-ghost-dark' : 'btn-primary'}`} onClick={() => setTake({ b, date: d, idx: i })}><UserPlus size={17} aria-hidden /> Tomar lugar</button>
                        </div>}
                      </li>
                    )
                    const name = who?.name ?? b.players[i].name ?? 'Lugar libre'
                    return (
                      <li key={i} className={`${pay ? 'paid' : ''}${i === mi ? ' p9-me' : ''}`}>
                        <span className="avatar" data-i={i}>{initials(name) || '+'}</span>
                        <div className="pname">
                          <strong>{name}{i === mi && <span className="tag p9-vos">Vos</span>}{i === 0 && <span className="tag">Titular</span>}{who && isSub(store, b, d, i) && <span className="tag">Reemplazo</span>}</strong>
                          <small className={pay ? '' : st === 'late' ? 'due-text' : 'soon-text'}>
                            {pay ? (pay.name && pay.name !== name ? `Pagó ${pay.name}` : `Pagó ${money(pay.amount ?? each)}`) : `Falta su parte: ${money(each)}`}
                          </small>
                        </div>
                        {pay ? <span className="paid-chip"><Check size={16} /> Pagó</span> : canPay && (
                          <div className="row-actions">
                            {st === 'open' && i > 0 && who && (iOwn || i === mi) && (askFree === key
                              ? <button className="btn btn-sm qa2-confirm" data-confirm autoFocus onBlur={(e) => { if (e.relatedTarget) setAskFree(null) }} onKeyDown={(e) => { if (e.key === 'Escape') setAskFree(null) }} onClick={(e) => { if (e.detail > 0 && Date.now() - askAt.current < 300) return; actions.free(b.id, d, i); setAskFree(null) }}>{i === mi ? 'Sí, no voy' : `Sí, no va`}</button>
                              : <button className="btn btn-sm btn-ghost-dark" onClick={() => { askAt.current = Date.now(); setAskFree(key) }} aria-label={i === mi ? `No voy el ${fmtDay(d)}` : `${name} no va el ${fmtDay(d)}`}><UserMinus size={16} /> {i === mi ? 'No voy' : 'No va'}</button>)}
                            {i === mi
                              ? <button className="btn btn-primary btn-sm" onClick={() => startPay({ b, date: d, idxs: [i], name, mine: true })}><Wallet size={17} aria-hidden /> Pagar mi parte</button>
                              : <button className="btn btn-ghost-dark btn-sm p9-other" onClick={() => startPay({ b, date: d, idxs: [i], name })} aria-label={`Pagar la parte de ${name}`}>Pagar parte</button>}
                          </div>
                        )}
                      </li>
                    )
                  })}
                </ul>
                {/* Decisión de Lucas: un lugar ya pagado no lo maneja el club; si ese jugador no puede ir, manda a otro y lo arreglan entre ellos */}
                {b.players.some((_, i) => payments[payKey(b.id, d, i)]) && (
                  <p className="hint mj-paid-swap">{b.players.every((_, i) => payments[payKey(b.id, d, i)]) ? 'Turno pago.' : 'Los lugares pagos ya son de quien pagó.'} Si alguien no puede ir, puede mandar a otra persona en su lugar: lo arreglan entre ustedes, sin pasar por el club.</p>
                )}
                {inside && st === 'open' && free > 0 && (
                  <div className="turn-invite">
                    <p><strong>{free === 1 ? 'Falta 1 jugador' : `Faltan ${free} jugadores`}</strong><small>Mandá el link por WhatsApp: entran, toman el lugar y pagan su parte. Si nadie lo toma, esa parte la paga {owner.name}, titular.</small></p>
                    {/* Un link por cada lugar que alguien dejó: el mensaje nombra a esa persona y abre ese lugar */}
                    {leftBy.map((i) => <a key={i} className="btn btn-ghost-dark btn-lg btn-block" href={subLink(b, d, i, each)} target="_blank" rel="noreferrer"><Share2 size={18} /> {i === gone ? 'Buscar mi reemplazo' : `Buscar reemplazo${leftBy.length > 1 || free > 1 ? ` de ${(holderAt(b, d, i)?.name ?? '').split(' ')[0]}` : ''}`}</a>)}
                    {free > leftBy.length && <a className="btn btn-ghost-dark btn-lg btn-block" href={shareLink(b, each)} target="_blank" rel="noreferrer"><Share2 size={18} /> Invitar por WhatsApp</a>}
                  </div>
                )}
                {canPay && (
                  <div className="turn-foot">
                    {miss.length > 1 && <button className={`btn btn-lg btn-block ${wholeMain ? 'btn-mp' : 'btn-ghost-dark p9-whole'}`} onClick={() => startPay({ b, date: d, idxs: miss, name: owner.name, mine: mi === 0 })}>
                      {miss.length === 4 ? 'Pagar el turno entero' : 'Pagar todo lo que falta'} <span className="fj-amt">{money(miss.length * each)}</span>
                    </button>}
                    <p className="hint mj1-rule">{st !== 'open' ? `Esta fecha ya venció: lo que falta está a nombre de ${owner.name}, titular.`
                      : miss.length === 4 && rulesFor(settings, b, d).policy === 'release' ? `Si ${limitText(limit, now)} nadie pagó nada, el club libera la cancha esa fecha. Si paga al menos uno, se juega y lo que falte lo debe ${owner.name}, titular.`
                      : `Lo que no esté pago ${limitText(limit, now)} queda a nombre de ${owner.name}, titular del turno.`}</p>
                  </div>
                )}
              </>
            )}
          </section>
        )
      })}
      {turns.length === 0 && <p className="card occ-empty" data-anim>Este grupo no tiene turnos en las próximas semanas.</p>}
      <ClubFaq hours={settings.deadlineHours} release={settings.policy === 'release'} group={b.group} owner={iOwn} schedule={`${court.name}, ${scheduleText(b)} hs`} />

      {take && <TakeSpot b={b} date={take.date} idx={take.idx} amount={shareOn(settings, take.date)} onClose={() => setTake(null)} onKnown={() => setWhoTick(whoTick + 1)} onPay={() => { startPay({ b, date: take.date, idxs: [take.idx] }); setTake(null) }} />}
      <Checkout key={target ? `${target.b.id}${target.date}${target.idxs.join('')}` : 'none'} target={target} onClose={endPay} />
    </div>
  )
}

export function Checkout({ target, onClose }: { target: Target | null; onClose: (paid: boolean) => void }) {
  const store = useStore()
  const [stage, setStage] = useState<'idle' | 'processing' | 'done' | 'lost'>('idle')
  // PR2: cómo estaba la cancha antes de pagar, para el marcador (qué cuartos ya estaban y cuáles se encienden)
  const [was, setWas] = useState<boolean[]>([])
  const timer = useRef<number>()
  const payBtn = useRef<HTMLButtonElement>(null)
  const live = useRef(true) // PR9-02 si se cerró durante la salida del "Procesando", el pago no se registra
  useEffect(() => { live.current = true; return () => { live.current = false; clearTimeout(timer.current) } }, [])

  if (!target) return null
  const { b, date, idxs } = target
  const each = shareOn(store.settings, date)
  const name = target.name ?? (playerAt(store, b, date, idxs[0]) ?? b.players[idxs[0]]).name
  // PR9-03 · "Tu parte" solo si es la tuya (o si viene de tomar el lugar: target sin nombre); si no, "la parte de Nico"
  const mine = target.mine ?? !target.name
  const first = name.split(' ')[0]
  const amount = idxs.length * each
  const whole = idxs.length === 4
  // Cerrar durante "Procesando" cancela el pago: no quedan pagos fantasma
  const close = () => { clearTimeout(timer.current); live.current = false; const paidNow = stage === 'done'; setStage('idle'); onClose(paidNow) }

  // Otro del grupo pagó esta parte mientras la hoja estaba abierta: se avisa y no se cobra dos veces
  const already = stage !== 'done' ? idxs.filter((i) => store.payments[payKey(b.id, date, i)]) : []
  // NEXO-2 · Si venció con la hoja abierta, el club ya pudo dársela a otro: no se cobra
  const lost = stage !== 'done' && ['released', 'suspended'].includes(turnStatus(store, b, date))
  const pay = () => {
    if (already.length) return
    if (['released', 'suspended'].includes(turnStatus(stateNow(), b, date))) return setStage('lost')
    setStage('processing')
    live.current = true
    // PR5: el pago (store) y el marcador entran en el mismo cuadro (flushSync), sin un paso intermedio
    // PR9-02 · Al confirmarse, el "Procesando" sale (100 ms) y después entra el marcador: sin cambio de golpe
    timer.current = window.setTimeout(() => leaveStep(payBtn.current, () => live.current && flushSync(() => {
      if (['released', 'suspended'].includes(turnStatus(stateNow(), b, date))) return setStage('lost')
      const miss = missingParts(stateNow().payments, b, date)
      if (idxs.some((i) => !miss.includes(i))) return setStage('idle')
      setWas([0, 1, 2, 3].map((i) => !miss.includes(i)))
      actions.payParts(b.id, date, idxs, 'mercadopago', target.payer ?? name)
      setStage('done')
    })), 1300)
  }
  const left = 4 - paidCount(store.payments, b, date)
  const limit = turnLimit(b, date, store.settings)
  const late = limit <= new Date()
  const played = slotDate(date, timeOn(b, date)) <= new Date() // R2-QA-2 · fecha que ya pasó: se salda una deuda
  const owner = titular(b).name

  return (
    <Sheet open onClose={close} title={stage === 'done' ? 'Pago' : whole ? 'Pagar el turno' : idxs.length > 1 ? 'Pagar lo que falta' : mine ? 'Pagar mi parte' : `Pagar la parte de ${first}`}>
      {lost || stage === 'lost' ? (
        <div role="alert">
          <p className="note card r22-paid"><strong>Esta fecha ya no se puede pagar</strong> No se te cobró nada. {turnStatus(store, b, date) === 'suspended' ? 'El club suspendió esa fecha.' : 'Venció el plazo sin pagos y se liberó. El resto de tus fechas sigue igual.'}</p>
          <button className="btn btn-primary btn-lg btn-block" onClick={close}>Volver al grupo</button>
        </div>
      ) : already.length > 0 ? (
        <div role="alert">
          <p className="note card r22-paid"><strong>{already.length === idxs.length ? (idxs.length === 1 ? 'Esta parte ya está paga' : 'Este turno ya está pago') : 'Alguien pagó una parte recién'}</strong> No se te cobró nada. {already.length === idxs.length ? '' : 'Volvé al grupo para ver cuánto falta ahora.'}</p>
          <button className="btn btn-primary btn-lg btn-block" onClick={close}>Volver al grupo</button>
        </div>
      ) : stage !== 'done' ? (
        <>
          <div className="checkout-amount">
            <small>{idxs.length > 1 ? b.group : name} · {fmtDay(date)} · {timeOn(b, date)}&nbsp;hs</small>
            <strong>{money(amount)}</strong>
            <span>{whole ? `El turno entero de ${b.group}` : idxs.length > 1 ? `${idxs.length} partes de ${money(each)} del turno de ${b.group}` : `${mine ? 'Tu parte' : `La parte de ${first}`} (1 de 4) del turno de ${b.group}`}</span>
          </div>
          {target.payer && (idxs.length > 1 || target.payer !== name) && <p className="hint center fj-payer">Paga {target.payer}{idxs.length === 1 ? `: el lugar sigue siendo de ${first}` : ''}</p>}
          <button ref={payBtn} className="btn btn-mp btn-lg btn-block" onClick={pay} disabled={stage === 'processing'}>
            {stage === 'processing' ? <><Loader2 className="spin" size={18} /> Procesando pago…</> : <>Pagar con Mercado Pago</>}
          </button>
          <p className="hint center">Demo: el pago es simulado, no se cobra nada.</p>
        </>
      ) : (
        <ScoreMoment lit={was} fresh={idxs} unit="Pagaron" caption={`${b.group} · ${fmtDay(date)} · ${timeOn(b, date)}\u00a0hs`}
          names={[0, 1, 2, 3].map((i) => initials(spotName(store, b, date, i)))}>
          {left === 0 && <div className="ed-amigos" aria-hidden><img src={fotoAmigos} alt="" width={640} height={464} decoding="async" /></div>}
          <h3 className="mo-title p6-mo">{left === 0 ? (played ? '¡Deuda saldada!' : '¡Turno confirmado!') : 'Pago recibido'}</h3>
          <div className="mo-rest">
            <p className="muted">{left === 0 ? (played ? `Gracias, ${(target.payer ?? name).split(' ')[0]}. Esta fecha ya está paga: no queda nada pendiente.` : 'El turno está pago. Nos vemos en la cancha.')
              : `${left === 1 ? 'Falta 1 parte' : `Faltan ${left} partes`} (${money(left * each)}) para confirmar el turno. ${late ? `Esta fecha ya venció: lo que falta lo debe ${owner}, titular.` : `Se pagan hasta ${limitText(limit, new Date())}; si no, lo que falte lo debe ${owner}, titular.`}`}</p>
            {left > 0 && !late && <a className="btn btn-ghost-dark btn-lg btn-block mj1-tell" href={wa(`Ya pagué ${mine ? 'mi parte' : whole ? 'el turno' : idxs.length > 1 ? `${idxs.length} partes` : `la parte de ${first}`} del ${fmtDay(date)} a las ${timeOn(b, date)} hs. ${left === 1 ? 'Falta 1 parte' : `Faltan ${left} partes`} de ${money(each)}, se paga hasta ${limitText(limit, new Date())}. Pagá la tuya acá: ${joinUrl(b)}`)} target="_blank" rel="noreferrer"><Share2 size={18} /> Avisar al grupo</a>}
            <button className={`btn btn-lg btn-block ${left > 0 && !late ? 'btn-link' : 'btn-primary'}`} onClick={close}>{left === 0 ? 'Listo' : 'Volver al grupo'}</button>
          </div>
        </ScoreMoment>
      )}
    </Sheet>
  )
}

/** Borde de abajo de la barra fija de arriba (para dejar una tarjeta entera debajo). */
const headBottom = () => Math.max(0, document.querySelector('.topbar')?.getBoundingClientRect().bottom ?? 0)

/**
 * PR5-02: la cancha chica de cada fecha. Acostada y con el mismo orden de lugares que el marcador del pago (ScoreMoment):
 * 1 y 2 a la izquierda de la red, 3 y 4 a la derecha. Esquinas rectas, iniciales sobre casilleros lisos (nunca sobre las
 * líneas) y lugar libre ("no va") punteado y sin iniciales. Un cuarto que se paga entra con un barrido de abajo.
 */
function PayCourt({ cells, late }: { cells: { name: string; paid: boolean }[]; late: boolean }) {
  const el = useRef<HTMLSpanElement>(null)
  const last = useRef(cells.map((c) => c.paid))
  const sig = cells.map((c) => (c.paid ? 1 : 0)).join('')
  useLayoutEffect(() => {
    const prev = last.current
    last.current = cells.map((c) => c.paid)
    const root = el.current
    if (!root) return
    const fresh = cells.flatMap((c, i) => (c.paid && !prev[i] ? [root.querySelector<HTMLElement>(`[data-i="${i}"]`)!] : []))
    if (!fresh.length) return
    fresh.forEach((q) => q.classList.add('is-fresh'))
    const off = window.setTimeout(() => fresh.forEach((q) => q.classList.remove('is-fresh')), 1500)
    if (!reduced()) gsap.fromTo(fresh, { clipPath: 'inset(100% 0 0 0)' }, { clipPath: 'inset(0% 0 0 0)', duration: 0.3, ease: 'power2.out', stagger: 0.07, delay: 0.12, clearProps: 'clipPath' })
    return () => clearTimeout(off)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig])
  const n = cells.filter((c) => c.paid).length
  const label = `${n} de 4 partes pagas` + (cells.some((c) => !c.name) ? `, ${cells.filter((c) => !c.name).length} lugar libre` : '')
  return (
    <span ref={el} className={`pcourt ${late ? 'is-late' : ''} ${n === 4 ? 'is-full' : ''}`} role="img" aria-label={label}>
      {cells.map((c, i) => (
        <span key={i} data-i={i} className={`pq ${c.paid ? 'is-paid' : c.name ? 'is-due' : 'is-free'}`}>{c.name}</span>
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
  const falta = miss === 4 ? 'Sin pagar' : miss === 1 ? 'Falta 1 parte' : `Faltan ${miss} partes`
  return st === 'late' ? <span className="badge bad">Vencido · {falta.toLowerCase()}</span> : <span className="badge warn">{falta}</span>
}

const appUrl = () => location.href.split('#')[0]
/** El link lleva el grupo adentro: así abre también en un celular que nunca lo vio. */
export const joinUrl = (b: FixedBooking) => `${appUrl()}#pay-${b.code}~${packGroup(b)}`
/** WhatsApp sin destinatario: el grupo elige a quién mandarle el código. */
/** MJ1-pagar · Mensaje claro para el grupo: cuándo y dónde se juega, cuánto paga cada uno, el link y el código por si no abre. */
export const shareLink = (b: FixedBooking, each?: number) => wa(
  `Jugamos al pádel en Nexo 46 con ${b.group}: ${scheduleText(b)} hs, ${COURTS.find((c) => c.id === b.courtId)?.name ?? ''}.\n` +
  `${each ? `Cada uno paga su parte (${money(each)})` : 'Cada uno paga su parte'} desde el celular, sin registrarse.\n` +
  `Entrá acá, elegí tu nombre o tomá un lugar, y pagá: ${joinUrl(b)}\n` +
  `Si el link no abre, en Pagar poné el código ${fmtCode(b.code)}.`)
/** R3-QA-1 · Reemplazo de una fecha: el link lleva la fecha y el lugar que quedó libre, y el mensaje dice cuál es. */
export const subLink = (b: FixedBooking, date: string, idx: number, each: number) => wa(
  `${holderAt(b, date, idx)?.name || 'Un jugador'} no puede el ${fmtDay(date).toLowerCase()} a las ${timeOn(b, date)} hs en ${COURTS.find((c) => c.id === courtOn(b, date))?.name ?? ''} (Nexo 46, ${b.group}).\n` +
  `¿Tomás su lugar? Tu parte es ${money(each)}.\n` +
  `Entrá acá, tomá el lugar y pagá: ${joinUrl(b)}~${date.replace(/-/g, '')}.${idx}`)
const wa = (text: string) => `https://wa.me/?text=${encodeURIComponent(text)}`
