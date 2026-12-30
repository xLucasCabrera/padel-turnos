import fotoCancha from '../assets/panel-cancha.webp'
import fotoCobrar from '../assets/panel-cobrar.webp'
import fotoAnotar from '../assets/panel-anotar.webp'
import fotoCerrar from '../assets/panel-cerrar.webp'
import fotoSemana from '../assets/panel-semana.webp'
import fotoClases from '../assets/panel-clases.webp'
import fotoNumeros from '../assets/panel-numeros.webp'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import gsap from 'gsap'
import { Flip } from 'gsap/Flip'
import { Banknote, CalendarDays, FileText, ChartNoAxesColumn, ChevronDown, ChevronLeft, ChevronRight, Check, Sun, CalendarPlus, Ban, ClipboardList, LayoutGrid, Search, X, GraduationCap, HelpCircle, ListChecks, MessageCircle, RotateCcw, SlidersHorizontal, TriangleAlert, Users, Wallet, type LucideIcon } from 'lucide-react'
import {
  POLICIES, actions, addDays, fmtDay, money, occurrencesInWeek, paidCount, payKey, share, shareOn, startOfWeek, useStore,
  iso, paidAmount, addMonths, ymOf, debtsOf, debtText, turnStatus, normPhone, classPrice, type Debt, type UnpaidPolicy,
  COURTS, CLASSES, classKey, blockAt, allOccurrencesInWeek, timeOn, turnLimit, missingParts, titular, slotDate, fmtWhen, waitlistFor,
  courtOn, owedOf, slotLive, slotOver, RULES_LEAD_H, priceOn, WEEKDAYS_LONG, courtDays, type FixedBooking,
} from '../store'
import { WeekPicker } from '../WeekPicker'
import { Sheet, CountUp, MoneyInput, shieldTaps, initials, reduced, useReveal, waLink } from '../ui'
import { joinUrl } from './Pay'
import { DayBoard } from './DayBoard'
import { Groups, Movements, useMob } from './AdminLists'
import { Agenda, CashDay, ConfirmButton, Occupancy, OwedList, type Focus } from './AdminOps'
import { UndoBar, cobrarCon } from '../undo'
import { Reports } from './AdminReport'
import { ClassesAdmin } from './AdminClases'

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

/* Fotos de las tarjetas del inicio (pedido de Lucas, 15/12): todas en tono grafito con luz lima
 * (script en /mnt/project-files/maquetas-panel/herramientas/tinte-grafito.py). Todas son fotos suyas de Midjourney/ChatGPT. Cambiar acá el import para reemplazarlas. */
const PC_FOTOS: Record<string, string> = { cobrar: fotoCobrar, suelto: fotoAnotar, bloquear: fotoCerrar, agenda: fotoSemana, clases: fotoClases, numeros: fotoNumeros }

export default function Admin() {
  const store = useStore()
  const { bookings, payments, settings } = store
  // Secciones abiertas: se recuerdan en este dispositivo
  // Pedido de Lucas: el Panel abre siempre con todas las tarjetas plegadas (no recuerda cuáles quedaron abiertas)
  const [openSet, setOpenSet] = useState<Tab[]>([])
  const toolRef = useRef<string | null>(null)
  const isOpen = (t: Tab) => openSet.includes(t)
  /* ADMIN-5 · Ctrl+P (o el menú del navegador): con Reportes abierta sale solo el reporte, como con su botón; si no,
   * una copia prolija del Panel, en blanco, sin barras ni botones (estilos en ed-panel.css, html.pan-print) */
  useEffect(() => {
    const h = document.documentElement
    const before = () => {
      if (h.classList.contains('rep-on')) return // ya lo armó el botón "Imprimir o guardar PDF"
      if (toolRef.current === 'reportes' && document.querySelector('.rep-print .rep-sheet')) h.classList.add('rep-on', 'rep-ctrlp')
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
    const weekSingles = store.singles.filter((x) => x.date >= wStart && x.date <= wEnd && !blockAt(store.blocks, x.courtId, x.date, x.time))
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
    ;[...store.singles, ...(store.gone ?? [])].forEach((x) => add(x.payment, x.price))
    Object.values(store.signups).forEach((l) => l.forEach((x) => add(x.payment, x.payment?.amount ?? 0)))
    return { cash, mp }
  }, [payments, store.singles, store.gone, store.signups, each, tick])

  const fmtMoney = useMemo(() => (n: number) => money(n), [])
  const fmtInt = useMemo(() => (n: number) => `${n}`, [])
  const pct = Math.min(100, Math.round((data.collected / Math.max(1, data.expected)) * 100))
  const weekLabel = week === 0 ? 'Esta semana' : week === -1 ? 'Semana pasada' : week === 1 ? 'Semana que viene' : `Semana del ${fmtDay(iso(ws))}`

  const ajustes = (
          <div className="settings">
          <label className="field">
            <span>Precio del turno (90 minutos)</span>
            <PriceInput key={settings.pricePerSlot} kind="turno" value={settings.pricePerSlot} />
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
            <PriceInput key={classPrice(settings)} kind="clase" value={classPrice(settings)} />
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
  )
  /* ORG-C · Lista de pendientes + barra lateral. El centro es una sola lista de lo que hay que hacer, ordenada por
   * urgencia y escrita en criollo; todo lo demás son herramientas en la barra (compu) o en el menú Herramientas (celular). */
  const pend = useMemo(() => {
    const s = store, now = new Date(), t = iso(now), cw = startOfWeek()
    const out: Pend[] = []
    debt.debtors.forEach((d) => {
      const total = d.debts.reduce((n, x) => n + x.amount, 0)
      const one = d.debts.length === 1 ? d.debts[0] : null
      const detalle = d.debts.map((x) => `${debtText(x)}${d.debts.length > 1 && x.kind !== 'suelto' ? ` de ${x.group}` : ''}`).join(', ')
      const bk = d.debts.find((x) => x.bookingId)
      out.push({
        k: `d|${d.name}|${d.phone}`, tone: 'bad', title: `Cobrarle ${money(total)} a ${d.name}`,
        sub: one ? `${one.group} · ${debtText(one)}` : `${d.debts.length} deudas: ${detalle}`, amount: total,
        phone: d.phone, msg: `Hola ${first(d.name)}, te recordamos que quedó pendiente: ${detalle}. Total: ${money(total)}. ¡Gracias!`,
        collect: () => d.debts.forEach((x) => actions.collect(x)), who: d.name,
        view: bk ? { tool: 'grupos', q: bk.group } : { tool: 'agenda', focus: { date: d.debts[0].dates[0], open: d.debts[0].singleId ?? d.debts[0].classKey?.split('|')[0] } }, find: `${d.name} ${d.phone} ${d.debts.map((x) => x.group).join(' ')}`,
      })
    })
    const soon: Pend[] = []
    for (const b of s.bookings) for (const d of [...allOccurrencesInWeek(b, cw), ...allOccurrencesInWeek(b, addDays(cw, 7))]) {
      if (turnStatus(s, b, d, now) !== 'open') continue
      const lim = turnLimit(b, d, s.settings), miss = missingParts(s.payments, b, d)
      if (+lim - +now > 24 * 3600_000 || !miss.length) continue
      const tit = titular(b), owe = miss.length * shareOn(s.settings, d)
      soon.push({
        k: `v|${b.id}|${d}`, tone: 'due', sort: +lim,
        title: `Vence ${iso(lim) === t ? 'hoy' : fmtDay(iso(lim))} ${hhmm(lim)}: ${b.group}, ${miss.length === 4 ? 'nadie pagó' : miss.length === 1 ? 'falta 1 parte' : `faltan ${miss.length} partes`}`,
        sub: `Juegan ${d === t ? 'hoy' : fmtDay(d)} ${timeOn(b, d)} · ${courtName(courtOn(b, d))} · titular ${tit.name}`, amount: owe, who: tit.name,
        phone: tit.phone, msg: `Hola ${first(tit.name)}, del turno del ${fmtDay(d)} a las ${timeOn(b, d)} ${miss.length === 1 ? 'falta 1 parte' : `faltan ${miss.length} partes`} (${money(owe)}). Se paga hasta ${iso(lim) === t ? 'hoy' : `el ${fmtDay(iso(lim))}`} a las ${hhmm(lim)}. Pagá acá: ${payLink(b)}`,
        collect: () => actions.payParts(b.id, d, miss, 'efectivo', tit.name), view: { tool: 'grupos', q: b.group }, find: `${b.group} ${b.code} ${b.players.map((p) => `${p.name} ${p.phone}`).join(' ')}`,
      })
    }
    for (const x of s.singles) {
      if (x.date !== t || x.payment || blockAt(s.blocks, x.courtId, x.date, x.time) || slotDate(x.date, x.time) < now) continue
      soon.push({
        k: `s|${x.id}`, tone: '', sort: +slotDate(x.date, x.time), title: `Turno suelto ${x.time}`,
        sub: `${x.name} · ${courtName(x.courtId)}`, amount: x.price, who: x.name,
        phone: x.phone, msg: `Hola ${first(x.name)}, te esperamos hoy a las ${x.time} en la ${COURTS.find((c) => c.id === x.courtId)?.name}. El turno sale ${money(x.price)} y se paga en el club. ¡Gracias!`,
        collect: () => actions.paySingle(x.id, 'efectivo'), view: { tool: 'agenda', focus: { date: x.date, open: x.id } }, find: `${x.name} ${x.phone}`,
      })
    }
    for (const k of CLASSES.filter((c) => c.weekday === now.getDay())) {
      const key = classKey(k.id, t), list = s.signups[key] ?? []
      const un = list.filter((p) => !p.payment).length
      if (!un || blockAt(s.blocks, k.courtId, t, k.time) || slotDate(t, k.time) < now) continue
      soon.push({ k: `c|${key}`, tone: '', sort: +slotDate(t, k.time), title: `Clase ${k.time} de ${k.level.toLowerCase()}: ${un} sin pagar`, sub: `con ${k.coach} · ${list.length}/${k.capacity} anotados`, view: { tool: 'agenda', focus: { date: t, open: k.id } }, find: `clase ${k.level} ${k.coach} ${list.map((p) => `${p.name} ${p.phone}`).join(' ')}` })
    }
    soon.sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0))
    return [...out, ...soon]
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store, debt, tick])
  const [gone, setGone] = useState<{ p: Pend; at: number } | null>(null)
  const cobrarP = (p: Pend, at: number) => {
    if (gone || !p.collect || document.body.classList.contains('tap-shield')) return
    setGone({ p, at }); cobrarCon(p.who ?? p.title, p.amount ?? 0, p.collect); shieldTaps()
    if (navigator.vibrate && !reduced()) try { navigator.vibrate(10) } catch {}
    window.setTimeout(() => setGone(null), reduced() ? 500 : 1300)
  }
  const [tool, setTool] = useState<Tool | null>(toolFromHash)
  const [from, setFrom] = useState<Tool | null | undefined>(() => (history.state as PanelStep | null)?.from) // de qué pantalla se vino (undefined: entró directo)
  const [gq, setGq] = useState('')
  const [menu, setMenu] = useState(false)
  const [q, setQ] = useState('')
  const [focus, setFocus] = useState<Focus | null>(null)
  /* Cada pantalla del Panel es un paso del navegador (#admin-cobrar): "atrás" del teléfono vuelve al paso anterior en vez de
   * salir del Panel, y recargar deja en la misma pantalla. `swap` cambia sin sumar un paso (Solo hoy / Toda la semana). */
  const scrolls = useRef<Record<string, number>>({})
  const show = (t: Tool | null, query: string, to: Focus | null, y = 0) => {
    // "Ver" abre la semana, el día y la ficha exactos
    if (to) setWeek(Math.round((startOfWeek(fromIsoLocal(to.date)).getTime() - startOfWeek().getTime()) / (7 * 86400_000)))
    else if (t === 'agenda' || t === 'suelto' || t === 'bloquear') setWeek(0)
    toolRef.current = t
    setFocus(to); setTool(t); setGq(query); setMenu(false)
    requestAnimationFrame(() => { scrollTo(0, y); document.querySelector<HTMLElement>('.tz-screen-h h2, .tz-home-h h1')?.focus({ preventScroll: true }) })
  }
  const go = (t: Tool | null, query = '', to: Focus | null = null, swap = false) => {
    const url = t ? `#admin-${t}` : '#admin', here = history.state as PanelStep | null
    scrolls.current[tool ?? ''] = scrollY
    if (swap) history.replaceState({ ...here, q: query, to }, '', url)
    else history.pushState({ n46: 1, pan: 1, from: tool, q: query, to }, '', url)
    if (!swap) setFrom(tool)
    show(t, query, to)
  }
  useEffect(() => {
    const on = () => {
      if (!/^#admin(-|$)/.test(location.hash)) return
      const t = toolFromHash(), st = history.state as PanelStep | null
      if (t === toolRef.current) return
      setFrom(st?.from)
      show(t, st?.q ?? '', null, scrolls.current[t ?? ''] ?? 0)
    }
    addEventListener('popstate', on); addEventListener('hashchange', on)
    return () => { removeEventListener('popstate', on); removeEventListener('hashchange', on) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => { toolRef.current = tool }, [tool])
  // R1-VISUAL-8 · En el celular queda un solo "Volver" (el de la barra): dentro de una subpantalla del Panel vuelve al Panel, no sale
  const backTo = useRef<() => void>(() => {})
  useEffect(() => {
    if (!tool) return
    const onBack = (e: MouseEvent) => {
      if (!(e.target as HTMLElement | null)?.closest?.('.topbar .p12-back')) return
      // Se llegó derecho desde la pantalla Hoy ("Falta cobrar"): vuelve ahí, no al inicio de Canchas
      const st = history.state as (PanelStep & { n46?: 1 }) | null
      if (st?.n46 && !st.pan) return
      e.preventDefault(); e.stopPropagation(); backTo.current()
    }
    window.addEventListener('click', onBack, true)
    return () => window.removeEventListener('click', onBack, true)
  }, [tool])
  const nq = normQ(q.trim()), dq = q.replace(/\D/g, '')
  const match = (txt: string) => !!nq && (normQ(txt).includes(nq) || (dq.length >= 4 && txt.replace(/\D/g, '').includes(dq)))
  const shownP = useMemo(() => {
    const r = q.trim() ? pend.filter((p) => match(`${p.title} ${p.sub} ${p.find ?? ''}`)) : [...pend]
    if (gone && !r.some((p) => p.k === gone.p.k)) r.splice(Math.min(gone.at, r.length), 0, gone.p)
    return r
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pend, gone, q])
  const found = useMemo((): { k: string; title: string; sub: string; view: { tool: Tool; q: string; focus?: Focus } }[] => !nq ? [] : [
    ...bookings.filter((b) => match(`${b.group} ${b.code} ${b.code.replace(/[^A-Z0-9]/gi, '')} ${b.players.map((p) => `${p.name} ${p.phone}`).join(' ')}`))
      .map((b) => ({ k: b.id, title: b.group, sub: `Turno fijo · ${courtDays(b)} ${b.time} · ${courtName(b.courtId)} · código ${b.code} · titular ${titular(b).name}`, view: { tool: 'grupos' as Tool, q: b.group } })),
    // Primero lo que viene (lo más cercano arriba); después lo ya jugado, del más nuevo al más viejo
    ...[
      ...store.singles.filter((x) => match(`${x.name} ${x.phone}`)).map((x) => ({ date: x.date, time: x.time, mins: 90, k: x.id, title: x.name, sub: `Turno suelto · ${fmtDay(x.date)} ${x.time} · ${courtName(x.courtId)}${blockAt(store.blocks, x.courtId, x.date, x.time) ? ' · suspendido' : x.payment ? ' · pagó' : ''}`, open: x.id })),
      ...CLASSES.flatMap((c) => Object.entries(store.signups).filter(([key]) => key.startsWith(`${c.id}|`) && !key.endsWith('|baja')).flatMap(([key, l]) => l.filter((p) => match(`${p.name} ${p.phone}`)).map((p) => ({ date: key.split('|')[1], time: c.time, mins: 60, k: `${key}|${p.at}`, title: p.name, sub: `Clase de ${c.level.toLowerCase()} · ${fmtDay(key.split('|')[1])} ${c.time}${p.payment ? ' · pagó' : ''}`, open: c.id })))),
    ].map((x) => ({ ...x, over: slotOver(x.date, x.time, x.mins) }))
      .sort((a, b) => Number(a.over) - Number(b.over) || (a.over ? -1 : 1) * `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`))
      .map(({ k, title, sub, date, open }) => ({ k, title, sub, view: { tool: 'agenda' as Tool, q: '', focus: { date, open } } })),
  ].slice(0, 8), [nq, dq, bookings, store.singles, store.signups, store.blocks]) // eslint-disable-line react-hooks/exhaustive-deps

  /* PANEL-C · "¿Qué querés hacer?": el inicio son 6 botones de acción; cada uno abre una pantalla con un solo trabajo.
   * Lo poco usado vive adentro de "Números y reportes" y en "Ajustes", al pie. */
  const TOOLS: { id: Tool; icon: LucideIcon; label: string; hint: string; parent?: Tool }[] = [
    { id: 'cobrar', icon: Banknote, label: 'Cobrar', hint: pend.length ? `${pend.length} ${pend.length === 1 ? 'pendiente' : 'pendientes'}` : 'Todo al día' },
    { id: 'suelto', icon: CalendarPlus, label: 'Anotar un turno', hint: 'Una vez o todas las semanas' },
    { id: 'bloquear', icon: Ban, label: 'Cerrar una cancha', hint: 'Torneo, arreglos, eventos' },
    { id: 'agenda', icon: CalendarDays, label: 'Ver la semana', hint: 'Hoy y cancha por cancha' },
    { id: 'clases', icon: GraduationCap, label: 'Clases', hint: `${CLASSES.length} por semana · profes` },
    { id: 'numeros', icon: ChartNoAxesColumn, label: 'Números y reportes', hint: 'Caja, grupos, PDF' },
    { id: 'hoy', icon: Sun, label: 'Hoy', hint: 'Turnos y clases del día', parent: 'agenda' },
    { id: 'caja', icon: Wallet, label: 'Caja del día', hint: `Hoy ${money(today.cash + today.mp)}`, parent: 'numeros' },
    { id: 'grupos', icon: Users, label: 'Grupos fijos', hint: `${bookings.length} grupos`, parent: 'numeros' },
    { id: 'movimientos', icon: ListChecks, label: 'Movimientos', hint: 'Todo lo que pasó', parent: 'numeros' },
    { id: 'ocupacion', icon: ChartNoAxesColumn, label: 'Ocupación', hint: 'Qué horarios se llenan', parent: 'numeros' },
    { id: 'reportes', icon: FileText, label: 'Reportes', hint: 'PDF o Excel del mes', parent: 'numeros' },
    { id: 'ajustes', icon: SlidersHorizontal, label: 'Ajustes', hint: `${money(settings.pricePerSlot)} el turno · plazos` },
  ]
  const MAIN = TOOLS.slice(0, 6)
  const cur = TOOLS.find((x) => x.id === tool)
  const weekNav = (
    <div className="week-nav compact">
      <button className="icon-btn" onClick={() => setWeek((w) => w - 1)} aria-label="Semana anterior"><ChevronLeft size={20} /></button>
      <WeekPicker week={week} onChange={setWeek} />
      <button className="icon-btn" onClick={() => setWeek((w) => w + 1)} aria-label="Semana siguiente"><ChevronRight size={20} /></button>
    </div>
  )
  void menu; void Flip
  const items = (list: Pend[]) => (
    <ul className="tz-items">
      {list.map((p, at) => {
        const done = gone?.p.k === p.k
        return (
          <li key={p.k} className={`tz-item ${p.tone} ${done ? 'done' : ''}`}>
            <span className="tz-dot" aria-hidden />
            <div className="tz-txt"><strong>{p.tone === 'bad' && p.who ? p.who : p.title}</strong><small>{p.sub}</small></div>
            {!!p.amount && !done && <b className="v5-amt" aria-hidden>{money(p.amount)}</b>}
            {done ? <p className="tz-ok" role="status"><Check size={18} aria-hidden /> Cobrado {p.amount ? money(p.amount) : ''}</p> : (
              <div className="tz-acts">
                {p.collect && <button className="btn btn-sm btn-primary" onClick={() => cobrarP(p, at)} aria-label={`Cobré en efectivo ${p.amount ? money(p.amount) : ''}: ${p.title}`}><Banknote size={16} aria-hidden /> Cobré</button>}
                {p.phone && p.msg && <a className="btn btn-sm btn-ghost-dark" target="_blank" rel="noreferrer" href={waLink(p.phone, p.msg)} aria-label={`Recordar por WhatsApp: ${p.title}`}><MessageCircle size={16} aria-hidden /> Recordar</a>}
                {p.view && <button className="btn btn-sm btn-ghost-dark tz-ver" onClick={() => go(p.view!.tool, p.view!.q, p.view!.focus)} aria-label={`Ver: ${p.title}`}>Ver <ChevronRight size={16} aria-hidden /></button>}
              </div>
            )}
          </li>
        )
      })}
    </ul>
  )
  const allPend = useMemo(() => {
    const r = [...pend]
    if (gone && !r.some((p) => p.k === gone.p.k)) r.splice(Math.min(gone.at, r.length), 0, gone.p)
    return r
  }, [pend, gone])
  // "Volver" lleva a la pantalla de la que se vino; si se entró directo, a la de arriba
  const back = from !== undefined ? from : cur?.parent ?? null
  const backLabel = TOOLS.find((x) => x.id === back)?.label
  const up = () => { if ((history.state as PanelStep | null)?.pan) window.history.back(); else go(cur?.parent ?? null, '', null, true) }
  backTo.current = up
  const subs = TOOLS.filter((x) => x.parent === 'numeros')

  const screen = tool && cur && (
    <div className="tz-screen pc-screen" key={`${tool}|${gq}|${focus?.date ?? ''}${focus?.open ?? ''}`}>
      <header className="tz-screen-h">
        <button className="btn btn-sm btn-ghost-dark tz-back" onClick={up}><ChevronLeft size={18} aria-hidden /> Volver{backLabel ? ` a ${backLabel}` : ''}</button>
        <h2 tabIndex={-1}><cur.icon size={20} aria-hidden /> {cur.label}</h2>
        {(tool === 'agenda' || tool === 'suelto' || tool === 'bloquear') && weekNav}
      </header>
      {(tool === 'agenda' || tool === 'hoy') && (
        <div className="pc-seg" role="group" aria-label="Qué mirar">
          <button aria-pressed={tool === 'hoy'} onClick={() => go('hoy', '', null, true)}>Solo hoy</button>
          <button aria-pressed={tool === 'agenda'} onClick={() => go('agenda', '', null, true)}>Toda la semana</button>
        </div>
      )}
      {tool === 'hoy' ? <Hoy tick={tick} mob={mob} /> : tool === 'cobrar' ? (
        <section className="tz-list">
          <p className="pc-lead">{pend.length ? 'Lo más urgente primero. Tocá “Cobré” si te pagaron en efectivo (tenés unos segundos para deshacerlo), o mandale un recordatorio por WhatsApp.' : ''}</p>
          {allPend.length ? items(allPend) : <div className="tz-done"><Check size={28} aria-hidden /><div><strong>Todo al día</strong><small>No hay nada para cobrar ni por vencer.</small></div></div>}
          <OwedList />
        </section>
      ) : tool === 'numeros' ? (
        <div className="pc-sub">
          <div className="pc-sub-nums">
            <div><strong>{money(data.collected)}</strong><small>pagado de los turnos de esta semana ({pct}% de {money(data.expected)})</small></div>
            <div><strong>{data.complete}/{data.live.length}</strong><small>turnos fijos con los 4 pagos</small></div>
          </div>
          {/* R3-QA-3 · No es lo mismo que "Entró en caja" del reporte: se explica la diferencia */}
          <p className="hint fx-nota">Es lo pagado de los turnos con fecha en esta semana. “Entró en caja”, en el reporte, es la plata que entró cada día (con clases y pagos de otras semanas).</p>
          <ul className="pc-sublist">
            {subs.map(({ id, icon: I, label, hint }) => (
              <li key={id}><button className="pc-subbtn" onClick={() => go(id)}><I size={20} aria-hidden /><span><strong>{label}</strong><small>{hint}</small></span><ChevronRight size={18} aria-hidden /></button></li>
            ))}
          </ul>
        </div>
      ) : (
        <section className="acc card open tz-panel"><div className="acc-body">
          {(tool === 'agenda' || tool === 'suelto' || tool === 'bloquear') && <Agenda ws={ws} focus={focus} start={tool === 'suelto' ? 'single' : tool === 'bloquear' ? 'block' : null} />}
          {tool === 'caja' && <CashDay />}
          {tool === 'movimientos' && <Movements />}
          {tool === 'grupos' && <Groups initialQ={gq} />}
          {tool === 'ocupacion' && <Occupancy />}
          {tool === 'reportes' && <Reports />}
          {tool === 'ajustes' && ajustes}
          {tool === 'clases' && <ClassesAdmin />}
        </div></section>
      )}
    </div>
  )
  const owedN = owedOf(store)
  const hi = new Date().getHours()
  const saludo = hi < 13 ? 'Buen día' : hi < 20 ? 'Buenas tardes' : 'Buenas noches'

  return (
    <div ref={ref} className={`view admin tz pc ${tool ? 'tz-in-tool' : 'tz-at-home'}`}>
      <UndoBar />
      <div className="pc-shell">
          {screen || (
            <div className="tz-home pc-home">
              <header className="pc-hello">
                <h1 className="view-title" tabIndex={-1}>{saludo}</h1>
                <p className="muted">Hoy es {WEEKDAYS_LONG[new Date().getDay()]} {new Date().getDate()}/{new Date().getMonth() + 1}. ¿Qué querés hacer?</p>
              </header>
              <div className="pc-two">
                <div className="pc-n"><small>Cobrado hoy</small><strong>{money(today.cash + today.mp)}</strong></div>
                <button className={`pc-n ${debt.total ? 'bad' : ''}`} onClick={() => go('cobrar')} aria-label={`Deuda vencida ${money(debt.total)}: ver a quién cobrar`}>
                  <small>Deuda vencida</small><strong>{money(debt.total)}</strong>
                  <em>{debt.total ? `${debt.debtors.length} ${debt.debtors.length === 1 ? 'persona' : 'personas'}` : 'nadie debe'}</em>
                </button>
              </div>
              <DayBoard onOpen={() => go('hoy')} />
              {owedN.length > 0 && <button className="r22-hoy r22-dev" onClick={() => go('cobrar')}>
                <span><b>Devolver o reprogramar: {money(owedN.reduce((n, o) => n + o.amount, 0))}</b>{` · ${owedN.length} ${owedN.length === 1 ? 'pago' : 'pagos'}`}</span>
                <ChevronRight size={18} aria-hidden />
              </button>}
              <label className="tz-search pc-search">
                <Search size={20} aria-hidden />
                <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar persona, grupo, código o teléfono" aria-label="Buscar persona, grupo, código o teléfono"
                  enterKeyHint="search" autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false} />
                {q && <button className="tz-clear" onClick={() => setQ('')} aria-label="Borrar búsqueda"><X size={16} /></button>}
              </label>
              {q ? (
                <section className="tz-list">
                  <h2 className="tz-list-h">Lo que encontré</h2>
                  {shownP.length > 0 && items(shownP)}
                  {found.length > 0 && (
                    <ul className="tz-items tz-found">
                      {found.map((f) => (
                        <li key={f.k} className="tz-item">
                          <span className="tz-dot" aria-hidden />
                          <div className="tz-txt"><strong>{f.title}</strong><small>{f.sub}</small></div>
                          <div className="tz-acts"><button className="btn btn-sm btn-ghost-dark tz-ver" onClick={() => go(f.view.tool, f.view.q, f.view.focus)}>Ver <ChevronRight size={16} aria-hidden /></button></div>
                        </li>
                      ))}
                    </ul>
                  )}
                  {!shownP.length && !found.length && <p className="tz-none">No encontré nada con “{q}”. Probá con otra parte del nombre o los últimos números del teléfono.</p>}
                </section>
              ) : (
                <>
                  <nav className="pc-acts" aria-label="Qué querés hacer">
                    {MAIN.map(({ id, label, hint }, i) => id === 'cobrar' ? (
                      <button key={id} data-id={id} className="pc-act pc-foto pc-hero" style={{ '--i': i } as React.CSSProperties} onClick={() => go(id)}>
                        <span className="pc-ph" style={{ backgroundImage: `url(${PC_FOTOS[id]})` }} aria-hidden /><i className="pc-line" aria-hidden />
                        {pend.length > 0 && <em className="pc-badge" aria-label={`${pend.length} pendientes`}>{pend.length}</em>}
                        <strong>{label}</strong>
                        <small>{hint}{debtShown > 0 ? ` · ${money(debtShown)} vencidos` : ''}</small>
                        <span className="pc-cta" aria-hidden>Ver los cobros</span>
                      </button>
                    ) : (
                      <button key={id} data-id={id} className={`pc-act pc-foto${i === MAIN.length - 1 && MAIN.length % 2 === 0 ? ' pc-ancho' : ''}`} style={{ '--i': i } as React.CSSProperties} onClick={() => go(id)}>
                        <span className="pc-ph" style={{ backgroundImage: `url(${PC_FOTOS[id]})` }} aria-hidden /><i className="pc-line" aria-hidden />
                        <strong>{label}</strong><small>{hint}</small>
                      </button>
                    ))}
                  </nav>
                  <button className="pc-aj" style={{ '--i': MAIN.length } as React.CSSProperties} onClick={() => go('ajustes')}>
                    <SlidersHorizontal size={24} aria-hidden />
                    <span><strong>Ajustes</strong><small>Precio del turno y de la clase, plazo para pagar y qué pasa si no pagan</small></span>
                    <ChevronRight size={20} aria-hidden />
                  </button>
                  <section className="tz-list pc-urg" aria-labelledby="pc-urg-h">
                    <div className="pc-urg-h">
                      <h2 id="pc-urg-h" className="tz-list-h">Lo más urgente</h2>
                      {pend.length > 3 && <button className="pc-link" onClick={() => go('cobrar')}>Ver todos ({pend.length}) <ChevronRight size={16} aria-hidden /></button>}
                    </div>
                    {allPend.length ? items(allPend.slice(0, 3)) : <div className="tz-done"><Check size={28} aria-hidden /><div><strong>Todo al día</strong><small>No hay nada para cobrar ni por vencer.</small></div></div>}
                  </section>
                </>
              )}
            </div>
          )}
      </div>
    </div>
  )
}
type Tool = 'cobrar' | 'clases' | 'numeros' | 'hoy' | 'agenda' | 'caja' | 'movimientos' | 'grupos' | 'ocupacion' | 'reportes' | 'ajustes' | 'suelto' | 'bloquear'
const TOOL_IDS: Tool[] = ['cobrar', 'clases', 'numeros', 'hoy', 'agenda', 'caja', 'movimientos', 'grupos', 'ocupacion', 'reportes', 'ajustes', 'suelto', 'bloquear']
/** Paso del historial que abrió el Panel: de qué pantalla se vino y qué se buscaba. */
type PanelStep = { pan?: 1; from?: Tool | null; q?: string; to?: Focus | null }
const toolFromHash = (): Tool | null => TOOL_IDS.find((t) => location.hash === `#admin-${t}`) ?? null
type Pend = {
  k: string; tone: 'bad' | 'due' | ''; title: string; sub: string; amount?: number; phone?: string; msg?: string; sort?: number
  collect?: () => void; view?: { tool: Tool; q?: string; focus?: Focus }; find?: string; who?: string
}
const normQ = (t: string) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
/** R22 · El precio no cambia al salir del campo: muestra desde cuándo rige y pide guardar. */
export function PriceInput({ value, kind }: { value: number; kind: 'turno' | 'clase' }) {
  const [draft, setDraft] = useState<number | ''>(value)
  const n = draft === '' ? 0 : draft, turno = kind === 'turno', id = `err-price-${kind}`
  const err = turno ? (n < 1000 ? 'Ingresá un precio de al menos $ 1.000.' : n % 4 ? 'Usá un precio divisible por 4 para que la división sea pareja.' : '')
    : n < 500 ? 'Ingresá un precio de al menos $ 500.' : ''
  const changed = n !== value
  const save = () => { if (!err && changed) actions.settings(turno ? { pricePerSlot: n } : { classPrice: n }) }
  return (
    <>
      <MoneyInput value={draft} onChange={setDraft} aria-invalid={!!err} aria-describedby={err ? id : undefined} enterKeyHint="done"
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); save() } else if (e.key === 'Escape') setDraft(value) }} />
      {err && <em className="field-err" id={id} role="alert">{err}</em>}
      {changed && !err && (
        <span className="r22-price" role="status">
          <span>Pasa de {money(value)} a <b>{money(n)}</b>{turno ? ` (${money(n / 4)} cada uno)` : ' por persona'} desde el {fmtDay(iso(addDays(new Date(), 3)))}. Lo ya pagado no cambia.</span>
          <span className="mj3-row"><button type="button" className="btn btn-sm btn-primary" onClick={save}>Guardar precio</button><button type="button" className="btn btn-sm btn-ghost-dark" onClick={() => setDraft(value)}>Cancelar</button></span>
        </span>
      )}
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
// El link lleva el turno adentro: abre en cualquier celular, no solo en el que reservó
const payLink = joinUrl
const first = (n: string) => n.split(' ')[0]

type HoyRow = {
  k: string; time: string; court: string; who: string; sub: string; tone: 'ok' | 'bad' | 'off' | ''; state: string
  owe: number; phone?: string; msg?: string; collect?: () => void; past: boolean; live: boolean; name: string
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
          k: `${b.id}|${d}`, time, court: courtName(courtOn(b, d)), who: b.group, sub: `titular ${tit.name}`, name: tit.name, past: slotOver(d, time, 90, now), live: slotLive(d, time, 90, now) && st !== 'suspended' && st !== 'released',
          tone: st === 'confirmed' ? 'ok' : st === 'late' ? 'bad' : st === 'open' ? '' : 'off', state, owe: live ? owe : 0,
          phone: live ? tit.phone : undefined,
          msg: `Hola ${first(tit.name)}, del turno de hoy a las ${time} (${COURTS.find((c) => c.id === courtOn(b, d))?.name}) ${miss.length === 1 ? 'falta 1 parte' : `faltan ${miss.length} partes`}: ${money(owe)}. ${st === 'late' ? 'Ya venció el plazo, quedó a tu nombre.' : `Se paga hasta las ${hhmm(lim)}.`} Pagá acá: ${payLink(b)}`,
          collect: live ? () => actions.payParts(b.id, d, miss, 'efectivo', tit.name) : undefined,
        })
      }
    }
    for (const x of s.singles.filter((y) => y.date === t)) {
      const bl = blockAt(s.blocks, x.courtId, x.date, x.time)
      const past = slotDate(x.date, x.time) <= now // ya empezó: si no pagó, debe
      rows.push({
        k: x.id, time: x.time, court: courtName(x.courtId), who: x.name, sub: 'turno suelto', name: x.name, past: slotOver(x.date, x.time, 90, now), live: !bl && slotLive(x.date, x.time, 90, now),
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
      return { k, key, n: list.length, unpaid: list.filter((p) => !p.payment).length, wait: waitlistFor(key).length, off: !!blockAt(s.blocks, k.courtId, t, k.time), past: slotOver(t, k.time, 60, now), live: slotLive(t, k.time, 60, now) }
    })
    return { rows, soon, classes }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store, tick, t])

  const MAX = 6
  const next = rows.findIndex((r) => !r.past && !r.live && r.tone !== 'off')
  // Lo que ya se jugó y está saldado sale de la vista corta: primero lo que viene y lo que se debe
  const pending = rows.filter((r) => !r.past || r.owe)
  const shown = all ? rows : pending.slice(0, MAX)
  const hidden = rows.length - shown.length
  const toCollect = rows.reduce((n, r) => n + r.owe, 0)
  const overdue = rows.filter((r) => r.tone === 'bad').reduce((n, r) => n + r.owe, 0)
  const cobrar = (r: HoyRow) => {
    if (!r.collect || document.body.classList.contains('tap-shield')) return
    cobrarCon(r.name, r.owe, r.collect); shieldTaps(); setDone(r.k)
    window.setTimeout(() => setDone((d) => (d === r.k ? null : d)), 1600)
  }
  const dayName = `${WEEKDAYS_LONG[now.getDay()]} ${now.getDate()}/${now.getMonth() + 1}`

  const on = rows.filter((r) => r.tone !== 'off').length, offN = rows.length - on
  const offTxt = offN ? ` · ${offN} ${offN === 1 ? 'suspendido o liberado' : 'suspendidos o liberados'}` : ''
  const turnsJsx = <>
        {shown.length > 0 && (
          <ul className="mj3-turns">
            {shown.map((r) => (
              <li key={r.k} className={`mj3h-row ${r.tone} ${r.past ? 'past' : ''} ${rows.indexOf(r) === next ? 'next' : ''} ${r.live ? 'r22-live' : ''}`}>
                <span className="mj3-time">{r.time}</span>
                <span className="mj3-court">{r.court}</span>
                <span className="mj3-who"><strong>{r.who}</strong><small>{r.live && <b className="r22-now">Jugando ahora</b>}{r.live && ' · '}{r.sub}</small></span>
                <span className="mj3-state">{done === r.k ? <><Check size={16} aria-hidden /> Cobrado</> : r.state}</span>
                <span className="mj3-act">
                  {r.phone && r.msg && done !== r.k && (
                    <a className="icon-btn wa" target="_blank" rel="noreferrer" href={waLink(r.phone, r.msg)} aria-label={`Recordar por WhatsApp a ${r.name}`} title="Recordar por WhatsApp">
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
        {shown.length === 0 && rows.length > 0 && <p className="mj3-empty">{on ? 'Ya se jugaron todos los turnos de hoy y no quedó nada por cobrar.' : 'Hoy no hay turnos en juego.'}</p>}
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
                  <span><strong>{b.group}</strong><small>{fmtDay(d)} {timeOn(b, d)} · {courtName(courtOn(b, d))} · {miss === 4 ? 'nadie pagó' : miss === 1 ? 'falta 1' : `faltan ${miss}`} · vence {iso(lim) === t ? 'hoy' : fmtDay(iso(lim))} {hhmm(lim)}</small></span>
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
                  <span><strong>{c.k.time} · {c.k.level}</strong><small>{c.off ? 'Suspendida' : <>{c.live && <b className="r22-now">Ahora</b>}{c.live && ' · '}con {c.k.coach} · <b className={c.n >= c.k.capacity ? 'mj3-full' : ''}>{c.n}/{c.k.capacity} cupos</b>{c.unpaid ? <> · <span className="mj3-bad">{c.unpaid} sin pagar</span></> : ''}{c.wait ? ` · ${c.wait} en espera` : ''}</>}</small></span>
                </li>
              ))}
            </ul>
          )}
  </>
  const head = rows.length ? !on ? <>Hoy no se juega{offTxt}</> : <><b>{on}</b> {on === 1 ? 'turno' : 'turnos'}{offTxt}{toCollect ? <> · falta cobrar <b className="mj3-due">{money(toCollect)}</b>{overdue ? <>, <b className="mj3-bad">{money(overdue)} vencido</b></> : ''}</> : ' · todo cobrado'}</> : 'Hoy no hay turnos en las canchas'

  /* PM1-2 Celular: Hoy, Vencen en 24 h y Clases de hoy son tarjetas plegables (arrancan plegadas) con lo importante en
   * la cabecera. Adentro, lo mismo que en la compu. */
  if (mob) {
    const nextRow = rows[next]
    const cupos = classes.filter((c) => !c.off).reduce((n, c) => n + c.n, 0), cap = classes.filter((c) => !c.off).reduce((n, c) => n + c.k.capacity, 0)
    const unpaidCls = classes.filter((c) => !c.off).reduce((n, c) => n + c.unpaid, 0), waitCls = classes.reduce((n, c) => n + c.wait, 0)
    const first1 = soon[0]
    return (
      <div className="pm-hoy">
        <p className="pm-group" aria-hidden>Hoy · {dayName}</p>
        <Section id="hoy" icon={CalendarDays} title="Turnos de hoy" ord={-1} tone={overdue ? 'bad' : undefined} open={op.includes('hoy')} onToggle={() => tg('hoy')}
          summary={<span>{rows.length ? !on ? <>Hoy no se juega{offTxt}</> : <><b>{on}</b> {on === 1 ? 'turno' : 'turnos'}{toCollect ? <> · por cobrar <b className={overdue ? 'mj3-bad' : 'mj3-due'}>{money(toCollect)}</b></> : ' · todo cobrado'}{nextRow ? <span className="pm-next"> · sigue {nextRow.time}</span> : ''}</> : 'Hoy no hay turnos en las canchas'}</span>}>
          <div className="mj3-hoy pm-in">{turnsJsx}</div>
        </Section>
        <Section id="vencen" icon={TriangleAlert} title="Vencen en 24 h" ord={-1} open={op.includes('vencen')} onToggle={() => tg('vencen')}
          summary={soon.length ? <span><b>{soon.length}</b> sin completar · vence {iso(first1.lim) === t ? 'hoy' : fmtDay(iso(first1.lim))} {hhmm(first1.lim)}</span> : 'Nada vence en las próximas 24 h'}>
          <div className="mj3-hoy pm-in"><div className="mj3-box">{soonJsx}</div></div>
        </Section>
        <Section id="clases-hoy" icon={GraduationCap} title="Clases de hoy" ord={-1} open={op.includes('clases-hoy')} onToggle={() => tg('clases-hoy')}
          summary={classes.length ? <span><b>{classes.length}</b> {classes.length === 1 ? 'clase' : 'clases'} · {cap ? `${cupos}/${cap} cupos` : 'suspendidas'}{unpaidCls ? <> · <span className="mj3-bad">{unpaidCls} sin pagar</span></> : ''}{waitCls ? ` · ${waitCls} en espera` : ''}</span> : 'Hoy no hay clases'}>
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
