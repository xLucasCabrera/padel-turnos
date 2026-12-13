import fotoCancha from '../assets/panel-cancha.webp'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import gsap from 'gsap'
import { Flip } from 'gsap/Flip'
import { Banknote, CalendarDays, FileText, ChartNoAxesColumn, ChevronDown, ChevronLeft, ChevronRight, Check, GraduationCap, HelpCircle, ListChecks, MessageCircle, RotateCcw, SlidersHorizontal, TriangleAlert, Users, Wallet, type LucideIcon } from 'lucide-react'
import {
  POLICIES, actions, addDays, fmtDay, money, occurrencesInWeek, paidCount, payKey, share, shareOn, startOfWeek, useStore,
  iso, paidAmount, addMonths, ymOf, debtsOf, debtText, turnStatus, normPhone, classPrice, type Debt, type UnpaidPolicy,
  COURTS, CLASSES, classKey, blockAt, allOccurrencesInWeek, timeOn, turnLimit, missingParts, titular, slotDate, fmtWhen, waitlistFor,
  RULES_LEAD_H, priceOn, WEEKDAYS_LONG, type FixedBooking,
} from '../store'
import { WeekPicker } from '../WeekPicker'
import { CountUp, MoneyInput, shieldTaps, initials, reduced, useReveal, waLink } from '../ui'
import { Groups, Movements, useMob } from './AdminLists'
import { Agenda, CashDay, ConfirmButton, Occupancy } from './AdminOps'
import { Reports } from './AdminReport'

gsap.registerPlugin(Flip)
if (import.meta.env.DEV) (window as unknown as { __gsap: typeof gsap }).__gsap = gsap // solo en desarrollo: pruebas en cámara lenta
/* PR5-01 En escritorio el Panel va en dos columnas (premium-escritorio.css PR4-04): al abrir o cerrar una tarjeta, todas
 * viajan a su lugar nuevo con GSAP Flip en vez de saltar. En el celular (una columna) sigue el despliegue de alto. */
const DESK = '(min-width: 900px)'
const flipMode = () => matchMedia(DESK).matches && !reduced()
/* PR6-01 Alto de lo que queda pegado arriba (la barra del logo), para llevar una tarjeta abierta justo debajo */
const topGap = () => {
  const tb = document.querySelector<HTMLElement>('.app .topbar')
  const fixed = tb && /sticky|fixed/.test(getComputedStyle(tb).position)
  return (fixed ? Math.max(0, tb!.getBoundingClientRect().bottom) : 0) + (matchMedia(DESK).matches ? 12 : 0)
}
/* PR6-01 Desplazamiento suave de la página (lo corta cualquier otro toque) */
let scrollTw: gsap.core.Tween | null = null
const scrollPageTo = (y: number, duration: number) => {
  scrollTw?.kill()
  const max = document.documentElement.scrollHeight - innerHeight
  const to = Math.max(0, Math.min(y, max))
  if (Math.abs(to - scrollY) < 4) return
  if (reduced() || duration === 0) { scrollTo(0, to); return }
  const o = { y: scrollY }
  scrollTw = gsap.to(o, { y: to, duration, ease: 'power3.inOut', onUpdate: () => scrollTo(0, o.y) })
}
const stopScroll = () => { scrollTw?.kill(); scrollTw = null }
/* PM1-1 Celular (menos de 900 px): el Panel se arma distinto (Hoy en tarjetas plegables, títulos de grupo). La compu no cambia. */
const MOB = '(max-width: 899px)'
function useMobile() {
  const [m, setM] = useState(() => matchMedia(MOB).matches)
  useEffect(() => { const q = matchMedia(MOB), f = () => setM(q.matches); q.addEventListener('change', f); return () => q.removeEventListener('change', f) }, [])
  return m
}

type Tab = 'deben' | 'agenda' | 'caja' | 'movimientos' | 'grupos' | 'ocupacion' | 'reportes' | 'ajustes'
type Debtor = { name: string; phone: string; i: number; debts: Debt[] }

export default function Admin() {
  const store = useStore()
  const { bookings, payments, settings } = store
  // Secciones abiertas: se recuerdan en este dispositivo
  // Pedido de Lucas: el Panel abre siempre con todas las tarjetas plegadas (no recuerda cuáles quedaron abiertas)
  const [openSet, setOpenSet] = useState<Tab[]>([])
  const isOpen = (t: Tab) => openSet.includes(t)
  /* ADMIN-5 · Ctrl+P (o el menú del navegador): con Reportes abierta sale solo el reporte, como con su botón; si no,
   * una copia prolija del Panel, en blanco, sin barras ni botones (estilos en ed-panel.css, html.pan-print) */
  useEffect(() => {
    const h = document.documentElement
    const before = () => {
      if (h.classList.contains('rep-on')) return // ya lo armó el botón "Imprimir o guardar PDF"
      if (openSet.includes('reportes') && document.querySelector('.rep-print .rep-sheet')) h.classList.add('rep-on', 'rep-ctrlp')
      else h.classList.add('pan-print')
    }
    const after = () => { if (h.classList.contains('rep-ctrlp')) h.classList.remove('rep-on', 'rep-ctrlp'); h.classList.remove('pan-print') }
    addEventListener('beforeprint', before); addEventListener('afterprint', after)
    return () => { removeEventListener('beforeprint', before); removeEventListener('afterprint', after); after() }
  }, [openSet])
  const list = useRef<HTMLDivElement>(null)
  const flip = useRef<{ state: ReturnType<typeof Flip.getState>; h: number; t: Tab; opening: boolean; w: number } | null>(null)
  const flipTl = useRef<gsap.core.Timeline | null>(null)
  const toggle = (t: Tab) => {
    const el = list.current
    stopScroll()
    if (el && flipMode()) {
      flipTl.current?.progress(1).kill() // un toque durante el viaje: termina el anterior y arranca desde ahí
      // PR6-02 El ancho del contenido que se cierra: viaja con ese ancho (recortado), sin rearmar renglones en cada cuadro
      const w = document.getElementById(`acc-${t}`)?.offsetWidth ?? 0
      flip.current = { state: Flip.getState(el.querySelectorAll(':scope > .acc')), h: el.offsetHeight, t, opening: !openSet.includes(t), w }
    }
    setOpen2(t)
  }
  /* PR8-01 Índice pegajoso (escritorio, con alguna sección abierta). Cada tarjeta cerrada ocupa toda la altura de la lista
   * en la columna derecha, corrida hacia abajo lo que miden las de arriba (--pin-y), y queda pegada bajo la barra mientras
   * la sección abierta sigue. Así el índice acompaña el scroll y no queda fondo vacío al lado de Movimientos o la Agenda.
   * Cada tarjeta sigue siendo hija directa de la lista, así que el viaje Flip no cambia. Solo se miden alturas: corre antes
   * que el Flip (mismo commit), para que el Flip ya vea el lugar final. Si el índice no entra en la pantalla, no se pega. */
  const pinIndex = useRef(() => {})
  const stopFollow = useRef<(() => void) | null>(null)
  pinIndex.current = () => {
    const el = list.current
    if (!el || el.classList.contains('flipping')) return
    const cards = [...el.querySelectorAll<HTMLElement>(':scope > .acc')]
    const closed = cards.filter((c) => !c.classList.contains('open'))
    const unpin = () => { el.classList.remove('pr8-pin'); cards.forEach((c) => { c.style.removeProperty('--pin-y'); c.style.removeProperty('--pin-b') }) }
    if (!matchMedia(DESK).matches || closed.length === cards.length || !closed.length) return unpin()
    // PR16-03 Índice en tira pegada: las tarjetas se enciman 1 px (junta fina compartida) en vez de separarse 10 px
    const GAP = -1
    const hs = closed.map((c) => c.offsetHeight)
    const total = hs.reduce((n, h) => n + h, 0) + GAP * (hs.length - 1)
    const top = topGap()
    if (top + total + 16 > innerHeight) return unpin()
    el.style.setProperty('--pin-top', `${top}px`)
    let y = 0
    closed.forEach((c, i) => { c.style.setProperty('--pin-y', `${y}px`); c.style.setProperty('--pin-b', `${total - y - hs[i]}px`); y += hs[i] + GAP })
    cards.forEach((c) => { if (c.classList.contains('open')) { c.style.removeProperty('--pin-y'); c.style.removeProperty('--pin-b') } })
    el.classList.add('pr8-pin')
  }
  useLayoutEffect(() => { pinIndex.current() })
  useEffect(() => {
    const el = list.current
    if (!el) return
    const run = () => pinIndex.current()
    const ro = new ResizeObserver(run)
    el.querySelectorAll(':scope > .acc').forEach((c) => ro.observe(c))
    addEventListener('resize', run)
    return () => { ro.disconnect(); removeEventListener('resize', run) }
  }, [])
  useLayoutEffect(() => {
    const f = flip.current, el = list.current
    flip.current = null
    if (!f || !el) return
    el.classList.add('flipping')
    // Mientras viajan, las tarjetas van "sueltas" (absolute): la lista guarda el alto mayor para que la página no salte
    gsap.set(el, { minHeight: Math.max(f.h, el.offsetHeight) })
    /* PR6-02 La tarjeta que tocaste viaja por encima de las demás (antes se le cruzaban encima y cortaban su texto). Su
     * contenido queda quieto con su ancho final (o el de antes, si se cierra) y la tarjeta lo destapa o lo tapa al
     * moverse. Al cerrar, el contenido se ve y se desvanece mientras se pliega: ya no queda un marco vacío viajando. */
    const body = document.getElementById(`acc-${f.t}`), card = body?.closest<HTMLElement>('.acc')
    const w = f.opening ? body?.offsetWidth ?? 0 : f.w
    // PR6-01 Dónde queda la cabecera de la tarjeta abierta (posición final, antes de que viaje)
    const goal = f.opening && card ? card.getBoundingClientRect().top + scrollY - topGap() : null
    /* PR8-01 Mientras viajan van "sueltas" y se mueven con la página; las que terminan en el índice pegado tienen que
     * seguir a la pantalla, no a la página (si no, al acompañar la tarjeta que se abre se iban de la vista un instante).
     * Se corren lo que se movió la página, con translate (el Flip usa transform: no se pisan). */
    const pinned = el.classList.contains('pr8-pin') ? [...el.querySelectorAll<HTMLElement>(':scope > .acc:not(.open)')] : []
    const y0 = scrollY
    const follow = () => { const d = scrollY - y0; pinned.forEach((c) => { c.style.translate = d ? `0 ${d}px` : '' }) }
    const unfollow = () => { gsap.ticker.remove(follow); pinned.forEach((c) => { c.style.translate = '' }) }
    if (pinned.length) { gsap.ticker.add(follow); stopFollow.current = unfollow }
    const others = [...el.querySelectorAll<HTMLElement>(':scope > .acc')].filter((c) => c !== card)
    const tl = Flip.from(f.state, {
      targets: el.querySelectorAll(':scope > .acc'), absolute: true, scale: false, duration: 0.46, ease: 'power2.inOut',
      onComplete: () => {
        unfollow(); stopFollow.current = null
        gsap.set(others, { clearProps: 'opacity' }) // PR9-02
        gsap.set(el, { clearProps: 'minHeight' }); el.classList.remove('flipping')
        card?.classList.remove('pr6-front', 'pr6-closing')
        if (body) gsap.set(body, { clearProps: 'width,opacity' })
        pinIndex.current() // PR8-01 por si algo cambió de alto durante el viaje
      },
    })
    /* PR9-02 Solo viaja la tarjeta que tocaste. Las demás (el índice y otra abierta que se corre) se funden en 120 ms
     * casi sin moverse, viajan invisibles y reaparecen ya en su lugar: antes se cruzaban y pasaban cortadas ("ENDA",
     * "VIMIENTOS") y tapaban los COBRAR de la Agenda que se abría. */
    if (card && others.length) {
      tl.to(others, { opacity: 0, duration: 0.12, ease: 'power1.out' }, 0)
      // Al abrir reaparecen ya quietas (0,46 s); al cerrar, justo antes de que termine el viaje: si no, la tarjeta
      // que se cierra se estiraba con su contenido invisible hasta el final de la línea de tiempo
      tl.to(others, { opacity: 1, duration: f.opening ? 0.16 : 0.14, ease: 'power1.out' }, f.opening ? 0.46 : 0.32)
    }
    if (card && body) {
      card.classList.add('pr6-front')
      if (w) gsap.set(body, { width: w })
      if (!f.opening) { card.classList.add('pr6-closing'); tl.fromTo(body, { opacity: 1 }, { opacity: 0, duration: 0.42, ease: 'power3.in' }, 0) }
    }
    flipTl.current = tl
    /* PR6-01 La tarjeta que abrís queda a la vista: va primera en la columna ancha (orden por la más reciente) y, si
     * aun así su cabecera queda fuera de la pantalla o muy abajo, la página la acompaña mientras viaja. */
    if (goal !== null) {
      const top = goal - scrollY + topGap()
      if (top < topGap() || top > innerHeight * 0.6) scrollPageTo(goal, 0.5)
    }
  }, [openSet])
  useEffect(() => () => { flipTl.current?.kill(); stopFollow.current?.(); stopScroll() }, [])
  const setOpen2 = (t: Tab) => setOpenSet((s) => { const n = s.includes(t) ? s.filter((x) => x !== t) : [...s, t]; return n })
  const [week, setWeek] = useState(0)
  const mob = useMobile()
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
    const live = occ.filter((o) => { const st = turnStatus(store, o.b, o.date); return st !== 'released' && st !== 'suspended' }) // ADMIN-4 mismo criterio que Reportes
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
  /* PR6-03 Cobro en efectivo: se registra en el momento del toque, así la deuda, COBRADO, el %, la barra, los turnos
   * confirmados y la Caja cambian todos juntos (antes COBRADO esperaba ~1,2 s). La fila cobrada queda un momento en su
   * lugar diciendo "Cobrado" y recién después sale (así no queda otro botón bajo el dedo). */
  const [ghost, setGhost] = useState<{ k: string; d: Debtor; at: number } | null>(null)
  const paidRow = ghost?.k ?? null
  const collect = (k: string, d: Debtor, at: number) => {
    if (ghost) return
    setGhost({ k, d, at })
    d.debts.forEach((x) => actions.collect(x))
    if (navigator.vibrate && !reduced()) try { navigator.vibrate(10) } catch {}
    window.setTimeout(() => setGhost(null), reduced() ? 500 : 1100)
  }
  const rows = useMemo(() => {
    const r = [...debt.debtors]
    if (ghost && !r.some((d) => `${d.name}|${d.phone}` === ghost.k)) r.splice(Math.min(ghost.at, r.length), 0, ghost.d)
    return r
  }, [debt, ghost])
  const debtShown = debt.total
  const debtorsShown = debt.debtors.length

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
  const pct = Math.min(100, Math.round((data.collected / Math.max(1, data.expected)) * 100))
  const weekLabel = week === 0 ? 'Esta semana' : week === -1 ? 'Semana pasada' : week === 1 ? 'Semana que viene' : `Semana del ${fmtDay(iso(ws))}`

  return (
    <div ref={ref} className="view admin">
      <header className="admin-bar ed-has-tex" data-anim>
        <div className="ed-tex ed-tex-cancha" aria-hidden style={{ backgroundImage: `url(${fotoCancha})` }} />
        <div>
          <h1 className="view-title" tabIndex={-1}>Panel</h1>
          <p className="muted">Del {fmtDay(iso(ws))} al {fmtDay(iso(addDays(ws, 6)))}</p>
        </div>
        <div className="week-nav compact">
          <button className="icon-btn" onClick={() => setWeek((w) => w - 1)} aria-label="Semana anterior"><ChevronLeft size={20} /></button>
          <WeekPicker week={week} onChange={setWeek} />
          <button className="icon-btn" onClick={() => setWeek((w) => w + 1)} aria-label="Semana siguiente"><ChevronRight size={20} /></button>
        </div>
      </header>

      {/* MJ3-inicio-2 · Lo de HOY arriba, sin desplegar nada: turnos por cancha y hora, lo que vence pronto y las clases */}
      {/* PM1-1 En el celular los números van primero, en una franja corta; Hoy pasa a tarjetas plegables debajo */}
      {!mob && <Hoy tick={tick} />}

      <div className="kpis" data-anim>
        <div className="kpi kpi-main">
          <small>Cobrado de turnos</small>
          <strong><CountUp value={data.collected} format={fmtMoney} /></strong>
          {/* P3-01 Porcentaje cobrado, como marcador */}
          <span className="kpi-pct" aria-hidden><CountUp value={pct} format={fmtInt} /><small>%</small></span>
          <div className="bar"><span style={{ ['--p' as string]: Math.min(1, data.collected / Math.max(1, data.expected)) }} /></div>{/* PR18-03 · escala, no ancho */}
          <small className="muted">de {money(data.expected)} esperados · fijos y sueltos de la semana, sin clases</small>
        </div>
        <div className={`kpi ${debt.total ? 'kpi-bad' : ''}`}>
          <strong><CountUp value={debtShown} format={fmtMoney} /></strong>
          <small>Deuda vencida</small>
        </div>
        <div className="kpi">
          <strong><CountUp value={data.complete} format={fmtInt} /><span className="kpi-of">/{data.live.length}</span></strong>
          {/* PR6-04 Qué cuenta: turnos fijos de la semana con los 4 pagos (la Agenda aclara cuántos de sus turnos son fijos) */}
          {/* PR9-03 La unidad es el turno (no el grupo): "6/10" son turnos de esta semana, no grupos */}
          <small>Turnos fijos con 4/4 pagos</small>
          {/* PR7-02 Sin ícono decorativo en la celda: el número es el ancla */}
          {/* P3-02 Filete de avance: cuántos de los turnos fijos ya están confirmados */}
          <div className="bar kpi-line" aria-hidden><span style={{ ['--p' as string]: Math.min(1, data.complete / Math.max(1, data.live.length)) }} /></div>
        </div>
        <div className="kpi">
          <strong><CountUp value={bookings.length} format={fmtInt} /></strong>
          {/* PR9-03 Grupos ≠ turnos: un grupo puede jugar más de un día. La segunda línea une este número con el /10 */}
          <small>Grupos fijos<span className="kpi-sep"> · </span><span className="kpi-sub">juegan {data.occ.length} {data.occ.length === 1 ? 'turno' : 'turnos'} por semana</span></small>
        </div>
      </div>

      {mob && <Hoy tick={tick} mob />}

      <div className="acc-list" ref={list}>
        {mob && <p className="pm-group" aria-hidden>Cobros y agenda</p>}
        <Section ord={openSet.indexOf('deben')} id="deben" icon={TriangleAlert} title="Quién debe" tone={debt.debtors.length ? 'bad' : 'ok'} open={isOpen('deben')} onToggle={() => toggle('deben')}
          summary={debtorsShown > 0 ? <span><b>{debtorsShown}</b> {debtorsShown === 1 ? 'persona' : 'personas'} · <b>{money(debtShown)}</b> vencido</span> : 'Nada vencido al día de hoy'}>
          {rows.length === 0 ? (
            <p className="empty">Nadie debe nada vencido al día de hoy.</p>
          ) : (
            <>
            {/* PR16-02 Rótulos de columna de la planilla (solo compu; p16-panel.css los esconde en el celular) */}
            <div className="p16-cols" aria-hidden><span>Jugador · qué debe</span><span>Vencido</span><span>Recordar · cobrar</span></div>
            <ul className={`debtors ${paidRow ? 'busy' : ''}`}>
              {rows.map((d, at) => {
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
                      <button className="btn btn-sm btn-ghost-dark" onClick={() => collect(k, d, at)}>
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
            </>
          )}
        </Section>

        <Section ord={openSet.indexOf('agenda')} id="agenda" icon={CalendarDays} title="Agenda" open={isOpen('agenda')} onToggle={() => toggle('agenda')}
          summary={mob ? <><b>{data.occ.length + data.weekSingles.length}</b> turnos · {data.live.length} fijos, {data.weekSingles.length} sueltos</> : /* PR9-03 Qué hay en el total: fijos (los mismos del /10 de arriba) y sueltos */
            <><b>{data.occ.length + data.weekSingles.length}</b> turnos {weekLabel.toLowerCase()}: <b>{data.live.length}</b> fijos y {data.weekSingles.length} sueltos{data.occ.length > data.live.length ? ` (${data.occ.length - data.live.length} fijo${data.occ.length - data.live.length > 1 ? 's' : ''} liberado${data.occ.length - data.live.length > 1 ? 's' : ''})` : ''}</>}>
          <Agenda ws={ws} occ={data.occ} />
        </Section>

        <Section ord={openSet.indexOf('caja')} id="caja" icon={Wallet} title="Caja del día" open={isOpen('caja')} onToggle={() => toggle('caja')}
          summary={<span>Hoy <b>{money(today.cash + today.mp)}</b> · {money(today.cash)} efectivo</span>}>
          <CashDay />
        </Section>

        {mob && <p className="pm-group" aria-hidden>Administración</p>}
        <Section ord={openSet.indexOf('movimientos')} id="movimientos" icon={ListChecks} title="Movimientos" open={isOpen('movimientos')} onToggle={() => toggle('movimientos')}
          summary="Buscador, filtros y descarga">
          <Movements />
        </Section>

        <Section ord={openSet.indexOf('grupos')} id="grupos" icon={Users} title="Grupos" open={isOpen('grupos')} onToggle={() => toggle('grupos')}
          summary={mob ? <><b>{bookings.length}</b> {bookings.length === 1 ? 'grupo fijo' : 'grupos fijos'} · {data.occ.length} {data.occ.length === 1 ? 'turno' : 'turnos'} por semana</> : <><b>{bookings.length}</b> {bookings.length === 1 ? 'grupo fijo' : 'grupos fijos'} · {bookings.length === 1 ? 'juega' : 'juegan'} {data.occ.length} {data.occ.length === 1 ? 'turno' : 'turnos'} por semana</>}>
          <Groups />
        </Section>

        <Section ord={openSet.indexOf('ocupacion')} id="ocupacion" icon={ChartNoAxesColumn} title="Ocupación" open={isOpen('ocupacion')} onToggle={() => toggle('ocupacion')}
          summary="Qué horarios se llenan y cuáles no">
          <Occupancy />
        </Section>

        {/* Reportes semanal/mensual para imprimir (PDF) o bajar a Excel · estilos en ed-reportes.css */}
        <Section ord={openSet.indexOf('reportes')} id="reportes" icon={FileText} title="Reportes" open={isOpen('reportes')} onToggle={() => toggle('reportes')}
          summary="Semana o mes, en PDF o Excel">
          <Reports />
        </Section>

        <Section ord={openSet.indexOf('ajustes')} id="ajustes" icon={SlidersHorizontal} title="Ajustes" open={isOpen('ajustes')} onToggle={() => toggle('ajustes')}
          summary={<><b>{money(settings.pricePerSlot)}</b> el turno<span className="sr-only"> · </span><span className="acc-rule">{/* P4-04 La regla va en su propio renglón, como sello */}{POLICIES[settings.policy].title.toLowerCase()}</span></>}>
          <div className="settings">
          <label className="field">
            <span>Precio del turno (90 minutos)</span>
            <PriceInput key={settings.pricePerSlot} value={settings.pricePerSlot} />
            {/* MJ3-inicio-3 · Desde cuándo rige, con fecha (antes: "desde dentro de 3 días") */}
            <More><em className="hint">Se cobra turno por turno: {money(settings.pricePerSlot)} entero o {money(each)} cada jugador. {(() => {
              const t = iso(new Date()), next = settings.priceHistory?.find((e) => e.since > t)
              const now = priceOn(settings, t)
              return next
                ? <>Hasta el {fmtDay(iso(addDays(fromIsoLocal(next.since), -1)))} se cobra {money(now)}; desde el <b>{fmtDay(next.since)}</b>, {money(next.price)}. Lo ya pagado no cambia.</>
                : <>Si lo cambiás hoy, el precio nuevo vale para los turnos desde el <b>{fmtDay(iso(addDays(new Date(), 3)))}</b>. Los turnos de antes y lo ya pagado siguen con {money(now)}.</>
            })()}</em></More>
          </label>

          <label className="field">
            <span>Precio de la clase (1 hora, por persona)</span>
            <ClassPriceInput key={classPrice(settings)} value={classPrice(settings)} />
          </label>

          <fieldset className="policy">
            <legend>Si a la hora límite el turno no está pago…</legend>
            <More>{(Object.keys(POLICIES) as UnpaidPolicy[]).map((k) => (
              <label key={k} className={`policy-opt ${settings.policy === k ? 'on' : ''}`}>
                <input type="radio" name="policy" checked={settings.policy === k} onChange={() => actions.settings({ policy: k })} />
                <div><strong>{POLICIES[k].title}</strong><small>{POLICIES[k].desc}</small></div>
              </label>
            ))}</More>
          </fieldset>

          <label className="field">
            <span>Plazo para pagar</span>
            <select value={settings.deadlineHours} onChange={(e) => actions.settings({ deadlineHours: Number(e.target.value) })}>
              {[2, 6, 12, 24, 48].map((h) => <option key={h} value={h}>Hasta {h} horas antes</option>)}
            </select>
            <More><em className="hint">Se cuenta antes de cada turno: con {settings.deadlineHours} h, un turno del sábado a las 20:00 se paga hasta el {settings.deadlineHours >= 24 ? `${settings.deadlineHours === 48 ? 'jueves' : 'viernes'} a las 20:00` : `sábado a las ${String(20 - settings.deadlineHours).padStart(2, '0')}:00`}. {settings.policy === 'release' ? 'A esa hora, si nadie pagó nada, la fecha se libera; si pagó alguno, lo que falte lo debe el titular.' : 'A esa hora, lo que falte queda a nombre del titular.'}</em></More>
          </label>

          <div className="note card">
            <HelpCircle size={18} />
            {/* MJ3-inicio-3 · Con fecha y hora concretas, y el cambio que todavía no rige */}
            {(() => {
              const pend = settings.rulesHistory?.filter((e) => +new Date(e.at) + RULES_LEAD_H * 3600_000 > Date.now()).at(-1)
              const from = fmtWhen(new Date(Date.now() + RULES_LEAD_H * 3600_000))
              return <More><p><strong>Cuándo rigen los cambios:</strong> la regla y el plazo valen para los turnos que empiezan 48 horas después del cambio. Si cambiás algo ahora, rige para los turnos desde el <b>{from} hs</b>; los de antes siguen con la regla anterior. Lo que ya venció o ya se liberó queda como estaba.
                {pend && <> <span className="mj3-pend">Último cambio ({POLICIES[pend.policy].title.toLowerCase()}, hasta {pend.deadlineHours} h antes): rige desde el {fmtWhen(new Date(+new Date(pend.at) + RULES_LEAD_H * 3600_000))} hs.</span></>}</p></More>
            })()}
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

function Section({ id, icon: Icon, title, summary, tone, open, onToggle, children, ord }: {
  id: string; icon: LucideIcon; title: string; summary: React.ReactNode; tone?: 'bad' | 'ok'; open: boolean; onToggle: () => void; children: React.ReactNode; ord: number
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
  /* PR9-01 Primera carga: no acompañar ninguna tarjeta. El efecto de arriba ya puso first=false, así que este efecto
   * creía que la tarjeta recién se abría y bajaba la página 250-480 px (se perdían el título, la semana y COBRADO).
   * Solo actúa cuando open o mounted cambian de verdad (con StrictMode el efecto corre dos veces al montar). */
  const last = useRef({ open, mounted })
  useLayoutEffect(() => {
    const el = body.current
    if (!el) return
    if (last.current.open === open && last.current.mounted === mounted) return
    last.current = { open, mounted }
    if (desk && !reduced()) {
      // PR6-02 En escritorio el contenido que se cierra sigue armado durante el viaje (el Flip lo muestra mientras se pliega)
      if (!open && mounted) { const c = gsap.delayedCall(0.52, () => setMounted(false)); return () => { c.kill() } }
      return
    }
    /* PR6-01 Celular: al abrir, la cabecera sube hasta quedar debajo de la barra pegada (antes quedaba en la mitad de
     * abajo y el contenido abierto, debajo de la barra de pestañas). Solo si está lejos de arriba o tapada. */
    let lift = 0
    if (open && mounted && !desk) {
      const h = el.closest('.acc')!.getBoundingClientRect().top, gap = topGap()
      if (h < gap || h > innerHeight * 0.3) lift = h - gap
      scrollPageTo(scrollY + lift, reduced() ? 0 : 0.42)
    }
    if (reduced() || desk) { if (!open) setMounted(false); return }
    if (open && mounted) {
      /* PR5-02 Las secciones largas (Movimientos mide ~4000 px en el celular) ya no saltan en el primer cuadro: el alto
       * se anima solo hasta un poco más abajo del borde de la pantalla y el resto, que no se ve, aparece sin animar.
       * El despliegue arranca en el cuadro siguiente al render, así el costo de armar la lista no se come la animación. */
      /* PR6-05 El tope se calcula con la posición final (después de subir la cabecera) y llega más abajo del borde de la
       * pantalla: cuando el resto aparece de una, ya no hay nada a la vista que salte. */
      const full = el.scrollHeight
      const cap = Math.min(full, Math.max(240, window.innerHeight - (el.getBoundingClientRect().top - lift) + 120))
      const t = gsap.fromTo(el, { height: 0, opacity: 0.4, overflow: 'hidden' }, {
        height: cap, opacity: 1, duration: cap < full ? 0.36 : 0.32, ease: 'power3.out', paused: true,
        onComplete: () => { gsap.set(el, { clearProps: 'height,opacity,overflow' }) },
      })
      const raf = requestAnimationFrame(() => t.play())
      return () => { cancelAnimationFrame(raf); t.progress(1).kill(); if (lift) stopScroll() }
    }
    if (!open && mounted) {
      // PR5-02 Igual al cerrar: lo que queda fuera de la pantalla se corta de una y se pliega solo lo que se ve
      const from = Math.min(el.offsetHeight, Math.max(160, window.innerHeight - el.getBoundingClientRect().top + 32))
      const t = gsap.fromTo(el, { height: from, overflow: 'hidden' }, { height: 0, opacity: 0, duration: 0.22, ease: 'power3.inOut', onComplete: () => { el.hidden = true; gsap.set(el, { clearProps: 'height,opacity,overflow' }); setMounted(false) } })
      return () => { t.kill() }
    }
  }, [open, mounted])
  return (
    <section className={`acc card ${open ? 'open' : ''} ${tone ?? ''}`} data-anim style={{ '--ord': ord >= 0 ? -1 - ord : 0 } as React.CSSProperties}>
      <h2 className="acc-h">
        <button id={`acc-btn-${id}`} aria-expanded={open} aria-controls={`acc-${id}`} onClick={onToggle}>
          <span className="acc-icon" aria-hidden><Icon size={20} /></span>
          <span className="acc-title"><strong>{title}</strong><small>{summary}</small></span>
          <ChevronDown className="acc-chev" size={20} aria-hidden />
        </button>
      </h2>
      <div ref={body} className="acc-body" id={`acc-${id}`} role="region" aria-labelledby={`acc-btn-${id}`} hidden={!open && (!mounted || desk)}>
        {(open || mounted) && children}
      </div>
    </section>
  )
}

const fromIsoLocal = (d: string) => { const [y, m, dd] = d.split('-').map(Number); return new Date(y, m - 1, dd) }
const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
const courtName = (id: string) => COURTS.find((c) => c.id === id)?.name.replace('Cancha ', 'C') ?? id
const payLink = (b: FixedBooking) => `${location.origin}${location.pathname}#pay-${b.code}`
const first = (n: string) => n.split(' ')[0]

type HoyRow = {
  k: string; time: string; court: string; who: string; sub: string; tone: 'ok' | 'bad' | 'off' | ''; state: string
  owe: number; phone?: string; msg?: string; collect?: () => void; past: boolean
}

/* MJ3-inicio-2 · Resumen de hoy: lo que la encargada mira al abrir el club. Cada fila con su acción en una línea. */
function Hoy({ tick, mob = false }: { tick: number; mob?: boolean }) {
  const store = useStore()
  const [done, setDone] = useState<string | null>(null)
  const [all, setAll] = useState(false)
  // PM1-2 Tarjetas plegables de Hoy en el celular: arrancan plegadas
  const [op, setOp] = useState<string[]>([])
  const tg = (k: string) => setOp((s) => s.includes(k) ? s.filter((x) => x !== k) : [...s, k])
  const now = new Date()
  const t = iso(now)
  const ws = startOfWeek()
  const { rows, soon, classes } = useMemo(() => {
    const s = store
    const rows: HoyRow[] = []
    for (const b of s.bookings) {
      for (const d of allOccurrencesInWeek(b, ws)) {
        if (d !== t) continue
        const time = timeOn(b, d), st = turnStatus(s, b, d, now), miss = missingParts(s.payments, b, d), lim = turnLimit(b, d, s.settings)
        const owe = miss.reduce((n) => n + shareOn(s.settings, d), 0)
        const tit = titular(b)
        const state = st === 'suspended' ? 'Suspendido' : st === 'confirmed' ? 'Pago 4/4' : st === 'released' ? 'Liberado: nadie pagó'
          : st === 'late' ? `Debe ${money(owe)}` : `${4 - miss.length}/4 · vence ${hhmm(lim)}`
        const live = st === 'open' || st === 'late'
        rows.push({
          k: `${b.id}|${d}`, time, court: courtName(b.courtId), who: b.group, sub: `titular ${tit.name}`, past: slotDate(d, time) < now,
          tone: st === 'confirmed' ? 'ok' : st === 'late' ? 'bad' : st === 'open' ? '' : 'off', state, owe: live ? owe : 0,
          phone: live ? tit.phone : undefined,
          msg: `Hola ${first(tit.name)}, del turno de hoy a las ${time} (${COURTS.find((c) => c.id === b.courtId)?.name}) ${miss.length === 1 ? 'falta 1 parte' : `faltan ${miss.length} partes`}: ${money(owe)}. ${st === 'late' ? 'Ya venció el plazo, quedó a tu nombre.' : `Se paga hasta las ${hhmm(lim)}.`} Pagá acá: ${payLink(b)}`,
          collect: live ? () => actions.payParts(b.id, d, miss, 'efectivo', tit.name) : undefined,
        })
      }
    }
    for (const x of s.singles.filter((y) => y.date === t)) {
      const bl = blockAt(s.blocks, x.courtId, x.date, x.time)
      const past = slotDate(x.date, x.time) < now
      rows.push({
        k: x.id, time: x.time, court: courtName(x.courtId), who: x.name, sub: 'turno suelto', past,
        tone: bl ? 'off' : x.payment ? 'ok' : past ? 'bad' : '', state: bl ? 'Suspendido' : x.payment ? 'Pagado' : past ? `Debe ${money(x.price)}` : `Paga en el club`,
        owe: !bl && !x.payment ? x.price : 0, phone: !bl && !x.payment ? x.phone : undefined,
        msg: `Hola ${first(x.name)}, te esperamos hoy a las ${x.time} en la ${COURTS.find((c) => c.id === x.courtId)?.name}. El turno sale ${money(x.price)} y se paga en el club. ¡Gracias!`,
        collect: !bl && !x.payment ? () => actions.paySingle(x.id, 'efectivo') : undefined,
      })
    }
    rows.sort((a, b) => a.time.localeCompare(b.time) || a.court.localeCompare(b.court))
    // Vencen pronto: plazo en las próximas 24 h, con partes sin pagar (hoy y los días que siguen)
    const soon: { k: string; b: FixedBooking; d: string; lim: Date; miss: number }[] = []
    for (const b of s.bookings) for (const d of [...allOccurrencesInWeek(b, ws), ...allOccurrencesInWeek(b, addDays(ws, 7))]) {
      if (turnStatus(s, b, d, now) !== 'open') continue
      const lim = turnLimit(b, d, s.settings), miss = missingParts(s.payments, b, d).length
      if (+lim - +now <= 24 * 3600_000) soon.push({ k: `${b.id}|${d}`, b, d, lim, miss })
    }
    soon.sort((a, b) => +a.lim - +b.lim)
    const wd = now.getDay()
    const classes = CLASSES.filter((k) => k.weekday === wd).map((k) => {
      const key = classKey(k.id, t), list = s.signups[key] ?? []
      return { k, key, n: list.length, unpaid: list.filter((p) => !p.payment).length, wait: waitlistFor(key).length, off: !!blockAt(s.blocks, k.courtId, t, k.time), past: slotDate(t, k.time) < now }
    })
    return { rows, soon, classes }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store, tick, t])

  const MAX = 6
  const next = rows.findIndex((r) => !r.past)
  // Lo que ya se jugó y está saldado sale de la vista corta: primero lo que viene y lo que se debe
  const pending = rows.filter((r) => !r.past || r.owe)
  const shown = all ? rows : pending.slice(0, MAX)
  const hidden = rows.length - shown.length
  const toCollect = rows.reduce((n, r) => n + r.owe, 0)
  const overdue = rows.filter((r) => r.tone === 'bad').reduce((n, r) => n + r.owe, 0)
  const cobrar = (r: HoyRow) => {
    if (!r.collect || document.body.classList.contains('tap-shield')) return
    r.collect(); shieldTaps(); setDone(r.k)
    window.setTimeout(() => setDone((d) => (d === r.k ? null : d)), 1600)
  }
  const dayName = `${WEEKDAYS_LONG[now.getDay()]} ${now.getDate()}/${now.getMonth() + 1}`

  const turnsJsx = <>
        {shown.length > 0 && (
          <ul className="mj3-turns">
            {shown.map((r) => (
              <li key={r.k} className={`mj3h-row ${r.tone} ${r.past ? 'past' : ''} ${rows.indexOf(r) === next ? 'next' : ''}`}>
                <span className="mj3-time">{r.time}</span>
                <span className="mj3-court">{r.court}</span>
                <span className="mj3-who"><strong>{r.who}</strong><small>{r.sub}</small></span>
                <span className="mj3-state">{done === r.k ? <><Check size={16} aria-hidden /> Cobrado</> : r.state}</span>
                <span className="mj3-act">
                  {r.phone && r.msg && done !== r.k && (
                    <a className="icon-btn wa" target="_blank" rel="noreferrer" href={waLink(r.phone, r.msg)} aria-label={`Recordar por WhatsApp a ${r.sub.startsWith('titular') ? r.sub.slice(8) : r.who}`} title="Recordar por WhatsApp">
                      <MessageCircle size={18} />
                    </a>
                  )}
                  {r.collect && done !== r.k && (
                    <button className="btn btn-sm btn-ghost-dark" onClick={() => cobrar(r)} aria-label={`Cobré en efectivo ${money(r.owe)} de ${r.who}`}>
                      <Banknote size={16} aria-hidden /> Cobré {money(r.owe)}
                    </button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
        {shown.length === 0 && rows.length > 0 && <p className="mj3-empty">Lo que queda de hoy ya está cobrado.</p>}
        {(hidden > 0 || all) && rows.length > MAX - 1 && (
          <button className="mj3-more" onClick={() => setAll((a) => !a)} aria-expanded={all}>
            {all ? 'Ver solo lo pendiente' : `Ver los ${rows.length} turnos de hoy (${hidden} más)`}
          </button>
        )}
  </>
  const soonJsx = <>
          {soon.length === 0 ? <p className="mj3-empty">Nada vence en las próximas 24 h.</p> : (
            <ul>
              {soon.slice(0, 3).map(({ k, b, d, lim, miss }) => (
                <li key={k}>
                  <span><strong>{b.group}</strong><small>{fmtDay(d)} {timeOn(b, d)} · {courtName(b.courtId)} · {miss === 4 ? 'nadie pagó' : miss === 1 ? 'falta 1' : `faltan ${miss}`} · vence {iso(lim) === t ? 'hoy' : fmtDay(iso(lim))} {hhmm(lim)}</small></span>
                  <a className="icon-btn wa" target="_blank" rel="noreferrer" aria-label={`Recordar por WhatsApp a ${titular(b).name}`} title="Recordar por WhatsApp"
                    href={waLink(titular(b).phone, `Hola ${first(titular(b).name)}, del turno del ${fmtDay(d)} a las ${timeOn(b, d)} ${miss === 1 ? 'falta 1 parte' : `faltan ${miss} partes`} (${money(miss * shareOn(store.settings, d))}). Se paga hasta ${iso(lim) === t ? 'hoy' : `el ${fmtDay(iso(lim))}`} a las ${hhmm(lim)}. Pagá acá: ${payLink(b)}`)}>
                    <MessageCircle size={18} />
                  </a>
                </li>
              ))}
              {soon.length > 3 && <li className="mj3-more-line"><small>y {soon.length - 3} más (en la Agenda)</small></li>}
            </ul>
          )}
  </>
  const classesJsx = <>
          {classes.length === 0 ? <p className="mj3-empty">Hoy no hay clases.</p> : (
            <ul>
              {classes.map((c) => (
                <li key={c.key} className={c.past ? 'past' : ''}>
                  <span><strong>{c.k.time} · {c.k.level}</strong><small>{c.off ? 'Suspendida' : <>con {c.k.coach} · <b className={c.n >= c.k.capacity ? 'mj3-full' : ''}>{c.n}/{c.k.capacity} cupos</b>{c.unpaid ? <> · <span className="mj3-bad">{c.unpaid} sin pagar</span></> : ''}{c.wait ? ` · ${c.wait} en espera` : ''}</>}</small></span>
                </li>
              ))}
            </ul>
          )}
  </>
  const head = rows.length ? <><b>{rows.length}</b> {rows.length === 1 ? 'turno' : 'turnos'}{toCollect ? <> · falta cobrar <b className="mj3-due">{money(toCollect)}</b>{overdue ? <>, <b className="mj3-bad">{money(overdue)} vencido</b></> : ''}</> : ' · todo cobrado'}</> : 'Hoy no hay turnos en las canchas'

  /* PM1-2 Celular: Hoy, Vencen en 24 h y Clases de hoy son tarjetas plegables (arrancan plegadas) con lo importante en
   * la cabecera. Adentro, lo mismo que en la compu. */
  if (mob) {
    const nextRow = rows.find((r) => !r.past && r.tone !== 'off')
    const cupos = classes.filter((c) => !c.off).reduce((n, c) => n + c.n, 0), cap = classes.filter((c) => !c.off).reduce((n, c) => n + c.k.capacity, 0)
    const unpaidCls = classes.reduce((n, c) => n + c.unpaid, 0), waitCls = classes.reduce((n, c) => n + c.wait, 0)
    const first1 = soon[0]
    return (
      <div className="pm-hoy">
        <p className="pm-group" aria-hidden>Hoy · {dayName}</p>
        <Section id="hoy" icon={CalendarDays} title="Turnos de hoy" ord={-1} tone={overdue ? 'bad' : undefined} open={op.includes('hoy')} onToggle={() => tg('hoy')}
          summary={<span>{rows.length ? <><b>{rows.length}</b> {rows.length === 1 ? 'turno' : 'turnos'}{toCollect ? <> · por cobrar <b className={overdue ? 'mj3-bad' : 'mj3-due'}>{money(toCollect)}</b></> : ' · todo cobrado'}{nextRow ? <span className="pm-next"> · sigue {nextRow.time}</span> : ''}</> : 'Hoy no hay turnos en las canchas'}</span>}>
          <div className="mj3-hoy pm-in">{turnsJsx}</div>
        </Section>
        <Section id="vencen" icon={TriangleAlert} title="Vencen en 24 h" ord={-1} open={op.includes('vencen')} onToggle={() => tg('vencen')}
          summary={soon.length ? <span><b>{soon.length}</b> sin completar · vence {iso(first1.lim) === t ? 'hoy' : fmtDay(iso(first1.lim))} {hhmm(first1.lim)}</span> : 'Nada vence en las próximas 24 h'}>
          <div className="mj3-hoy pm-in"><div className="mj3-box">{soonJsx}</div></div>
        </Section>
        <Section id="clases-hoy" icon={GraduationCap} title="Clases de hoy" ord={-1} open={op.includes('clases-hoy')} onToggle={() => tg('clases-hoy')}
          summary={classes.length ? <span><b>{classes.length}</b> {classes.length === 1 ? 'clase' : 'clases'} · {cupos}/{cap} cupos{unpaidCls ? <> · <span className="mj3-bad">{unpaidCls} sin pagar</span></> : ''}{waitCls ? ` · ${waitCls} en espera` : ''}</span> : 'Hoy no hay clases'}>
          <div className="mj3-hoy pm-in"><div className="mj3-box">{classesJsx}</div></div>
        </Section>
      </div>
    )
  }

  return (
    <section className="mj3-hoy" aria-labelledby="mj3-hoy-h" data-anim>
      <div className="mj3-hoy-main">
        <header className="mj3-hoy-head">
          <h2 id="mj3-hoy-h">Hoy <span>{dayName}</span></h2>
          <p>{head}</p>
        </header>
{turnsJsx}      </div>

      <div className="mj3-hoy-side">
        <div className="mj3-box">
          <h3>Vencen en 24 h</h3>
{soonJsx}        </div>
        <div className="mj3-box">
          <h3>Clases de hoy</h3>
{classesJsx}        </div>
      </div>
    </section>
  )
}

/* PM3-2 Ajustes en el celular: los textos largos de las reglas en una línea con "Más info" plegado. En la compu se ven enteros. */
function More({ children }: { children: React.ReactNode }) {
  const mob = useMob()
  const [o, setO] = useState(false)
  if (!mob) return <>{children}</>
  return <div className={`pm3-more ${o ? 'on' : ''}`}>{children}<button type="button" className="pm3-more-btn" aria-expanded={o} onClick={(e) => { e.preventDefault(); e.stopPropagation(); setO(!o) }}>{o ? 'Menos info' : 'Más info'}</button></div>
}
