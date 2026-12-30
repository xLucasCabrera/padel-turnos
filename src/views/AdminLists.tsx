import { useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, ArrowRightLeft, Pencil, Crown, History, Users, GraduationCap, X, Ban, Wallet, Banknote, CalendarPlus, ChevronDown, CreditCard, Download, ExternalLink, MessageCircle, Search, Settings2, Share2, UserMinus } from 'lucide-react'
import { cobrarCon } from '../undo'
import { FALTAS, FALTAS_POR_MES, absencesOf, monthOf, classPriceOn, normPhone, classById, futurePaid as paidAhead, editPlayer, moveBooking, moveIssue, moveFrom, timeOfDay, TIMES, WEEK_ORDER, blockAt, CLASSES, classPrice, COURTS, courtNameOn, slotDate, scheduleText, iso, timeOn, paymentGroups, monthName, ymOf, addMonths, debtsOf, fmtCode, fmtDay, fromIso, goneBookings, changeTitular, cancelBooking, turnStatus, turnDates, titular, actions, waitlistFor, leaveWaitlist, classKey, WEEKDAYS_LONG, type Debt, isOverdue, money, openSpots, paidAmount, payKey, playerAt, useStore, occurrencesInWeek, addDays, startOfWeek, type FixedBooking, type LogKind } from '../store'
import { initials, waLink, Sheet } from '../ui'
import { shareLink } from './Pay'
import { Mes } from './elegir'

/**
 * PR6-06 Fila de filtros que se desliza: marca de qué lado sigue habiendo más (data-more = "l", "r", "lr" o "") y
 * p6-panel.css desvanece ese borde. Lo usan los filtros de Movimientos y los días de la Agenda.
 */
/* PM2-1 Celular (menos de 900 px): listas cortas con "Ver más" y filas que abren su ficha. La compu no cambia. */
const MOB = '(max-width: 899px)'
export function useMob() {
  const [m, setM] = useState(() => matchMedia(MOB).matches)
  useEffect(() => { const q = matchMedia(MOB), f = () => setM(q.matches); q.addEventListener('change', f); return () => q.removeEventListener('change', f) }, [])
  return m
}

export function useEdgeFade<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const mark = () => {
      const l = el.scrollLeft > 2, r = el.scrollLeft + el.clientWidth < el.scrollWidth - 2
      const v = `${l ? 'l' : ''}${r ? 'r' : ''}`
      if (el.dataset.more !== v) el.dataset.more = v
    }
    mark()
    el.addEventListener('scroll', mark, { passive: true })
    const ro = new ResizeObserver(mark)
    ro.observe(el)
    return () => { el.removeEventListener('scroll', mark); ro.disconnect() }
  }, [])
  return ref
}

/* ───────────── Movimientos: todo lo que pasó, con filtros ───────────── */
type DownloadsApi = { save: (r: { filename: string; data: string }) => Promise<unknown> }
type Kind = 'mp' | 'efectivo' | 'deuda' | LogKind
type Move = { id: string; at: Date; kind: Kind; text: string; amount: number; bookingId?: string; group: string; slot?: string }

const KINDS: { id: Kind | 'todo'; label: string }[] = [
  { id: 'todo', label: 'Todo' },
  { id: 'mp', label: 'Mercado Pago' },
  { id: 'efectivo', label: 'Efectivo' },
  { id: 'deuda', label: 'Deudas' },
  { id: 'baja', label: 'Bajas' },
  { id: 'reemplazo', label: 'Reemplazos' },
  { id: 'reserva', label: 'Reservas' },
  { id: 'bloqueo', label: 'Bloqueos' },
  { id: 'caja', label: 'Caja' },
  { id: 'ajuste', label: 'Ajustes' },
]
const KIND_NAME: Record<Kind, string> = { deuda: 'Debe', mp: 'Pago Mercado Pago', efectivo: 'Cobro en efectivo', baja: 'Baja', reemplazo: 'Reemplazo', reserva: 'Reserva', ajuste: 'Ajuste', bloqueo: 'Bloqueo', caja: 'Caja' }
const ICON: Record<Kind, typeof CreditCard> = { deuda: AlertTriangle, mp: CreditCard, efectivo: Banknote, baja: UserMinus, reemplazo: ArrowRightLeft, reserva: CalendarPlus, ajuste: Settings2, bloqueo: Ban, caja: Wallet }
// MJ3-listas: Hoy y Esta semana (desde el lunes) primero, que es lo que se mira en el día
const PERIODS = [
  { id: 'hoy', label: 'Hoy', days: 1 },
  { id: 'semana', label: 'Esta semana', days: 0 },
  { id: '7', label: 'Últimos 7 días', days: 7 },
  { id: '30', label: 'Últimos 30 días', days: 30 },
  { id: 'todo', label: 'Todo', days: Infinity },
] as const

const dayLong = (d: Date) => d.toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'numeric' })
const hhmm = (d: Date) => d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false })
const norm = (t: string) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')

export function Movements() {
  const store = useStore()
  const { bookings, payments, settings, log, singles, signups } = store
  const debts = useMemo(() => debtsOf(store), [store])
  const [q, setQ] = useState('')
  const [kind, setKind] = useState<Kind | 'todo'>('todo')
  const [group, setGroup] = useState('all')
  const [period, setPeriod] = useState<(typeof PERIODS)[number]['id']>('7')
  const mob = useMob()
  const step = mob ? 12 : 40 // PM2-3 en el celular, 12 por tanda
  const [limit, setLimit] = useState(step)
  const [note, setNote] = useState('')
  const chipsRow = useEdgeFade<HTMLDivElement>()

  const all = useMemo<Move[]>(() => {
    const byId = new Map([...goneBookings(), ...bookings].map((b) => [b.id, b]))
    const moves: Move[] = []
    for (const g of paymentGroups(payments, settings)) {
      const b = byId.get(g.bookingId)
      if (!b) continue
      const name = g.p.name || b.players[g.idx]?.name || 'Jugador'
      moves.push({
        id: g.id, at: new Date(g.p.paidAt), kind: g.p.method === 'efectivo' ? 'efectivo' : 'mp', amount: g.amount, bookingId: g.bookingId, group: b.group,
        slot: g.month ? `cuota de ${monthName(g.month)} (${g.dates.length} turnos)` : `${fmtDay(g.dates[0])} ${timeOn(b, g.dates[0])}`,
        text: name,
      })
    }
    for (const x of [...singles, ...(store.gone ?? [])]) {
      if (!x.payment) continue
      const court = COURTS.find((c) => c.id === x.courtId)!.name
      moves.push({
        id: x.id, at: new Date(x.payment.paidAt), kind: x.payment.method === 'efectivo' ? 'efectivo' : 'mp', amount: x.payment.amount ?? x.price, group: 'Turno suelto', slot: `${court} ${fmtDay(x.date)} ${x.time}`,
        text: x.name,
      })
    }
    for (const [key, list] of Object.entries(signups)) {
      const [classId, day] = key.split('|'); const k = classById(classId)
      list.forEach((p, i) => {
        if (!p.payment) return
        moves.push({ id: `${key}|${i}`, at: new Date(p.payment.paidAt), kind: p.payment.method === 'efectivo' ? 'efectivo' : 'mp', amount: p.payment.amount ?? classPrice(settings), group: 'Clase', slot: `${k ? k.level.toLowerCase() : ''} ${fmtDay(day)} ${k?.time ?? ''}`.trim(), text: p.name })
      })
    }
    for (const e of log) {
      const b = e.bookingId ? byId.get(e.bookingId) : undefined
      moves.push({ id: e.id, at: new Date(e.at), kind: e.kind, text: e.text, amount: 0, bookingId: e.bookingId, group: b?.group ?? '', slot: e.date && b ? `${fmtDay(e.date)} ${timeOn(b, e.date)}` : undefined })
    }
    // MJ3-listas: lo que se debe también se busca acá (filtro Deudas), con la fecha del turno más reciente
    for (const d of debts) {
      const b = d.bookingId ? byId.get(d.bookingId) : undefined
      const last = d.dates.at(-1)!
      moves.push({ id: `debt-${d.id}`, at: fromIso(last), kind: 'deuda', amount: d.amount, bookingId: d.bookingId, group: d.group, text: d.name, slot: d.dates.length > 1 ? `${d.dates.length} turnos (${d.dates.map(fmtDay).join(', ')})` : `${fmtDay(last)}${b ? ` ${timeOn(b, last)}` : ''}` })
    }
    return moves.sort((a, b) => +b.at - +a.at)
  }, [bookings, payments, settings, log, singles, store.gone, signups, debts])

  const list = useMemo(() => {
    const days = PERIODS.find((x) => x.id === period)!.days
    // Días enteros: "últimos 7 días" arranca a las 00:00 de hace 6 días (igual que la Caja de cada día)
    const t0 = new Date(); t0.setHours(0, 0, 0, 0)
    // Las deudas se ven todas, sin importar el período (una deuda vieja sigue siendo deuda)
    const since = kind === 'deuda' ? -Infinity : period === 'semana' ? startOfWeek().getTime() : t0.getTime() - (days - 1) * 86400_000
    const nq = norm(q.trim())
    return all.filter((m) =>
      (kind === 'todo' ? m.kind !== 'deuda' : m.kind === kind) &&
      (group === 'all' || m.bookingId === group) &&
      +m.at >= since &&
      (!nq || norm(`${m.text} ${m.group}`).includes(nq)))
  }, [all, kind, group, period, q])

  const mp = list.reduce((s, m) => s + (m.kind === 'mp' ? m.amount : 0), 0)
  const cash = list.reduce((s, m) => s + (m.kind === 'efectivo' ? m.amount : 0), 0)
  const owed = list.reduce((s, m) => s + (m.kind === 'deuda' ? m.amount : 0), 0)
  const periodLabel = PERIODS.find((x) => x.id === period)!.label
  const shown = list.slice(0, limit)
  const days: [string, Move[]][] = []
  for (const m of shown) {
    const d = dayLong(m.at)
    if (days.at(-1)?.[0] === d) days.at(-1)![1].push(m)
    else days.push([d, [m]])
  }

  const download = async () => {
    const rows = [['Fecha', 'Hora', 'Tipo', 'Detalle', 'Grupo', 'Turno', 'Monto']]
    for (const m of list) rows.push([m.at.toLocaleDateString('es-AR'), m.kind === 'deuda' ? '' : hhmm(m.at), KIND_NAME[m.kind], m.text, m.group, m.slot ?? '', m.amount ? String(m.amount) : ''])
    // MJ3-listas: totales del filtro al pie, para que el Excel cierre igual que la pantalla
    rows.push([])
    if (owed) rows.push(['', '', 'Total adeudado', '', '', '', String(owed)])
    else rows.push(['', '', 'Entró en caja', '', '', '', String(mp + cash)], ['', '', 'Mercado Pago', '', '', '', String(mp)], ['', '', 'Efectivo', '', '', '', String(cash)])
    const csv = '﻿' + rows.map((r) => r.map((c) => `"${(/^[=+\-@\t\r]/.test(c) ? `'${c}` : c).replace(/"/g, '""')}"`).join(';')).join('\r\n')
    const filename = `nexo46-${kind === 'deuda' ? 'deudas' : 'movimientos'}-${kind === 'deuda' ? '' : `${norm(periodLabel).replace(/\s+/g, '-')}-`}${iso(new Date())}.csv`
    setNote('')
    // Dentro del visor de Claude, las descargas pasan por su permiso; fuera, un link común
    const claude = (window as unknown as { claude?: { use?: (n: string) => Promise<DownloadsApi | null> } }).claude
    const api = claude?.use ? await claude.use('downloads') : null
    if (api) {
      try { await api.save({ filename, data: csv }) } catch (e) {
        const code = (e as { code?: string }).code
        if (code === 'host_unavailable') setNote('Desde esta app no se pueden guardar archivos. Abrilo en el navegador o en la compu.')
        else if (code !== 'declined') setNote('No se pudo descargar. Probá de nuevo en un rato.')
      }
      return
    }
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    a.download = filename
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }

  return (
    <section className="moves">
      <div className="filters card">
        <label className="search">
          <Search size={18} aria-hidden />
          <input type="search" value={q} onChange={(e) => { setQ(e.target.value); setLimit(step) }} placeholder="Buscar jugador o grupo" aria-label="Buscar jugador o grupo" enterKeyHint="search" autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false}
            onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }} />
        </label>
        <div className="chips" ref={chipsRow} role="group" aria-label="Tipo de movimiento">
          {KINDS.map((k) => (
            <button key={k.id} className="chip" aria-pressed={kind === k.id} onClick={() => { setKind(k.id); setLimit(step) }}>{k.label}</button>
          ))}
        </div>
        <div className="filter-row">
          <label className="field compact">
            <span>Grupo</span>
            <select value={group} onChange={(e) => setGroup(e.target.value)}>
              <option value="all">Todos</option>
              {bookings.map((b) => <option key={b.id} value={b.id}>{b.group}</option>)}
            </select>
          </label>
        </div>
        <div className="chips mj3-period" role="group" aria-label="Período">
          {PERIODS.map((p) => (
            <button key={p.id} className="chip" aria-pressed={period === p.id} disabled={kind === 'deuda'} onClick={() => { setPeriod(p.id); setLimit(step) }}>{p.label}</button>
          ))}
        </div>
      </div>

      <div className="moves-sum" aria-live="polite">
        <div>
          <strong>{list.length} {list.length === 1 ? 'movimiento' : 'movimientos'}</strong>
          {kind === 'deuda'
            ? <small>Deben en total <b className="mj3-owed">{money(owed)}</b> · todas las fechas</small>
            : <small>{periodLabel}: entró en caja {money(mp + cash)} · Mercado Pago {money(mp)} · Efectivo {money(cash)}</small>}
        </div>
        <button className="btn btn-sm btn-ghost-dark" onClick={download} disabled={!list.length}><Download size={16} /> Descargar Excel</button>
      </div>

      {note && <p className="field-err" role="alert">{note}</p>}
      {list.length === 0 && (
        <div className="empty empty-box" role="status">
          <Search size={22} aria-hidden />
          <p><strong>No hay movimientos con estos filtros.</strong>{kind === 'deuda' ? ' Nadie debe nada.' : period !== 'todo' && ` Estás mirando: ${periodLabel.toLowerCase()}.`}</p>
          {(q || kind !== 'todo' || group !== 'all' || period !== 'todo') && <button className="btn btn-sm btn-ghost-dark" onClick={() => { setQ(''); setKind('todo'); setGroup('all'); setPeriod('todo'); setLimit(step) }}>Quitar filtros y ver todo</button>}
        </div>
      )}
      {days.map(([d, moves]) => (
        <div key={d} className="moves-day">
          <h3>{d}</h3>
          <ul className="card">
            {moves.map((m) => {
              const Icon = ICON[m.kind]
              return (
                <li key={m.id} className={`move k-${m.kind}`}>
                  <span className="move-icon" aria-hidden><Icon size={18} /></span>
                  <div className="pname">
                    <strong>{m.text}</strong>
                    <span className="move-meta">
                      <small>{hhmm(m.at)} · {KIND_NAME[m.kind]}</small>
                      {(m.group || m.slot) && <small>{[m.group, m.slot && `${m.slot.startsWith('cuota') || m.kind === 'deuda' || m.group === 'Turno suelto' || m.group === 'Clase' ? '' : 'turno '}${m.slot}`].filter(Boolean).join(' · ')}</small>}
                    </span>
                  </div>
                  {/* PR5-03 El mismo cobro se escribe igual que en la Caja del día: sin signo (acá todo monto es un cobro) */}
                  {m.amount > 0 && <strong className="move-amount">{money(m.amount)}</strong>}
                </li>
              )
            })}
          </ul>
        </div>
      ))}
      {list.length > limit && <button className="btn btn-ghost-dark btn-block pm-more" onClick={() => setLimit((l) => l + step)}>Ver más ({list.length - limit})</button>}
    </section>
  )
}

/* ───────────── Grupos: estado de cada turno fijo ───────────── */
type GFilter = 'todos' | 'deuda' | 'libres' | 'aldia'
const digits = (t: string) => t.replace(/\D/g, '')

export function Groups({ initialQ = '' }: { initialQ?: string } = {}) {
  const store = useStore()
  const { bookings, payments, settings } = store
  const [q, setQ] = useState(initialQ)
  const [f, setF] = useState<GFilter>('todos')
  const [open, setOpen] = useState<string | null>(null)
  const gMob = useMob()
  const [tab, setTab] = useState<'fijos' | 'clases'>('fijos')
  const [gone, setGone] = useState('')

  const all = useMemo(() => debtsOf(store), [store])
  const rows = useMemo(() => bookings.map((b) => {
    let debt = 0, collected = 0
    for (const [k, p] of Object.entries(payments)) if (k.startsWith(`${b.id}|`)) collected += paidAmount(p, settings)
    // La misma cuenta que "Quién debe"
    debt = all.filter((d) => d.bookingId === b.id).reduce((t, d) => t + d.amount, 0)
    const free = openSpots(store, b).reduce((n, o) => n + o.spots.length, 0)
    return { b, debt, collected, free }
  }), [bookings, payments, settings, store, all])

  // MJ3-listas: busca por nombre, grupo, código (con o sin guion) o teléfono (cualquier parte de los números)
  const nq = norm(q.trim()), dq = digits(q), cq = q.toUpperCase().replace(/[^A-Z0-9]/g, '')
  const hit = (b: FixedBooking) => !nq ||
    norm(`${b.group} ${b.code} ${b.players.map((p) => p.name).join(' ')}`).includes(nq) ||
    (cq.length >= 3 && b.code.includes(cq)) ||
    (dq.length >= 4 && b.players.some((p) => digits(p.phone).includes(dq)))
  const list = rows.filter(({ b, debt, free }) =>
    (f === 'todos' || (f === 'deuda' && debt > 0) || (f === 'libres' && free > 0) || (f === 'aldia' && debt === 0)) && hit(b))
  const count = (x: GFilter) => rows.filter(({ debt, free }) => x === 'todos' || (x === 'deuda' && debt > 0) || (x === 'libres' && free > 0) || (x === 'aldia' && debt === 0)).length

  return (
    <section className="groups">
      <div className="mj3-tabs" role="group" aria-label="Qué mirar">
        <button className="chip" aria-pressed={tab === 'fijos'} onClick={() => setTab('fijos')}><Users size={16} aria-hidden /> Turnos fijos</button>
        <button className="chip" aria-pressed={tab === 'clases'} onClick={() => setTab('clases')}><GraduationCap size={16} aria-hidden /> Clases</button>
      </div>
      <div className="filters card">
        <label className="search">
          <Search size={18} aria-hidden />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={tab === 'fijos' ? 'Nombre, teléfono o código' : 'Nombre o teléfono del alumno'} aria-label={tab === 'fijos' ? 'Buscar por nombre, teléfono o código del grupo' : 'Buscar alumno por nombre o teléfono'} enterKeyHint="search" autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false}
            onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }} />
          {q && <button className="mj3-clear" onClick={() => setQ('')} aria-label="Borrar búsqueda"><X size={16} /></button>}
        </label>
        {tab === 'fijos' && <div className="chips" role="group" aria-label="Filtrar grupos">
          {([['todos', 'Todos'], ['deuda', 'Con deuda'], ['libres', 'Con lugares libres'], ['aldia', 'Al día']] as [GFilter, string][]).map(([id, label]) => (
            <button key={id} className="chip" aria-pressed={f === id} onClick={() => setF(id)}>{label} <span>{count(id)}</span></button>
          ))}
        </div>}
      </div>

      {tab === 'clases' ? <ClassLists q={q} /> : <>
      {gone && <p className="mj3-done" role="status">{gone} <button className="btn btn-sm btn-ghost-dark" onClick={() => setGone('')}>Listo</button></p>}
      {list.length === 0 && (
        <div className="empty empty-box" role="status">
          <Search size={22} aria-hidden />
          <p><strong>Ningún grupo coincide con estos filtros.</strong>{q && ' Probá con el apellido, los últimos números del teléfono o el código (ej. K7P).'}</p>
          {(q || f !== 'todos') && <button className="btn btn-sm btn-ghost-dark" onClick={() => { setQ(''); setF('todos') }}>Ver todos los grupos</button>}
        </div>
      )}
      <ul className="group-list">
        {list.map(({ b, debt, collected, free }) => (
          <li key={b.id} className="card">
            <button className="group-row" aria-expanded={open === b.id} onClick={() => setOpen(open === b.id ? null : b.id)}>
              <div className="pname">
                <strong>{b.group}</strong>
                <small>{scheduleText(b)} · {fmtCode(b.code)} · titular {titular(b).name}</small>
                <span className="group-badges">
                  {debt > 0 ? <span className="badge bad">Debe {money(debt)}</span> : <span className="badge ok">Al día</span>}
                  {free > 0 && <span className="badge free">{free === 1 ? '1 lugar libre' : `${free} lugares libres`}</span>}
                </span>
              </div>
              <ChevronDown size={20} className="chev" aria-hidden />
            </button>
            {open === b.id && !gMob && <GroupDetail b={b} collected={collected} debts={all.filter((d) => d.bookingId === b.id)} onGone={(msg) => { setOpen(null); setGone(msg) }} />}
          </li>
        ))}
      </ul>
      {/* PM3-1 En el celular el grupo se abre en una hoja (como la ficha del turno); en la compu sigue desplegándose en la lista */}
      {gMob && (() => { const g = list.find((x) => x.b.id === open); return (
        <Sheet open={!!g} onClose={() => setOpen(null)} title={g ? g.b.group : 'Grupo'}>
          {g && <div className="pm3-gsheet" id="pm3g"><p className="pm3-gsub">{scheduleText(g.b)} · {fmtCode(g.b.code)}</p><GroupDetail b={g.b} collected={g.collected} debts={all.filter((d) => d.bookingId === g.b.id)} onGone={(msg) => { setOpen(null); setGone(msg) }} /></div>}
        </Sheet>) })()}
      </>}
    </section>
  )
}

const STATUS_TXT = { confirmed: 'Pagado', open: 'A tiempo', late: 'Debe', released: 'Liberado', suspended: 'Suspendido' } as const

function GroupDetail({ b, collected, debts, onGone }: { b: FixedBooking; collected: number; debts: Debt[]; onGone: (msg: string) => void }) {
  const store = useStore()
  const mob = useMob()
  const [allH, setAllH] = useState(false) // PM2-4 en el celular, las 4 fechas más cercanas y "Ver más fechas"
  const { payments, settings, freed, subs } = store
  const since = b.createdAt ? fromIso(iso(new Date(b.createdAt))) : null
  const [ask, setAsk] = useState<'' | 'baja' | 'mover' | `tit${number}`>('')
  const [edit, setEdit] = useState<number | null>(null)
  const moving = b.prev?.at(-1) && b.prev.at(-1)!.until > iso(new Date()) ? b.prev.at(-1)! : null
  const t = titular(b)
  const debt = debts.reduce((n, d) => n + d.amount, 0)
  const today = iso(new Date())
  const nextDate = turnDates(b, startOfWeek(), 5).find((d) => slotDate(d, timeOn(b, d)) > new Date() && turnStatus(store, b, d) !== 'suspended')

  // Historial: las últimas 8 fechas jugadas o por jugar esta semana, de la más nueva a la más vieja
  const faltas = absencesOf(store, b.id)
  const history = turnDates(b, addDays(startOfWeek(), -7 * 7), 9).filter((d) => d <= iso(addDays(new Date(), 6))).reverse().slice(0, 8).map((d) => {
    const paid = [0, 1, 2, 3].filter((i) => payments[payKey(b.id, d, i)])
    const amount = paid.reduce((n, i) => n + paidAmount(payments[payKey(b.id, d, i)], settings), 0)
    return { d, who: paid.length ? payments[payKey(b.id, d, paid[0])].name ?? t.name : '', amount, st: turnStatus(store, b, d), cash: paid.some((i) => payments[payKey(b.id, d, i)].method === 'efectivo') }
  })
  // Quién suele faltar: fechas en que se bajó (lugar liberado o con reemplazo)
  const missed = b.players.map((_, i) => [...Object.keys(freed), ...Object.keys(subs)].filter((k) => { const [id, , idx] = k.split('|'); return id === b.id && +idx === i }).length)
  const futurePaid = paidAhead(b).reduce((n, [, p]) => n + paidAmount(p, settings), 0)
  const remind = `Hola ${t.name.split(' ')[0]}, te escribimos de Nexo 46. Del turno de ${b.group} quedan ${money(debt)} sin pagar (${debts.map((d) => d.dates.map(fmtDay).join(', ')).join(', ')}). Lo podés pagar en el club o con el código ${fmtCode(b.code)}.`

  return (
    <div className="group-detail">
      <dl className="group-stats">
        <div><dt>Cobrado en total</dt><dd>{money(collected)}</dd></div>
        <div><dt>Cancha</dt><dd>{nextDate ? <>{courtNameOn(b, nextDate)} <small>el {fmtDay(nextDate).toLowerCase()}, va cambiando</small></> : 'Va cambiando'}</dd></div>
        <div><dt>Horario</dt><dd>{scheduleText(b)}</dd></div>
        <div><dt>Desde</dt><dd>{since ? fmtDay(iso(new Date(b.createdAt))) : 'Grupo de ejemplo'}</dd></div>
        {faltas.length > 0 && <div><dt>Faltas{FALTAS_POR_MES ? ' del mes' : ''}</dt><dd>{faltas.length} de {FALTAS} <small>{faltas.map(fmtDay).join(', ')}</small></dd></div>}
      </dl>

      <div className={`mj3-holder ${debt > 0 ? 'bad' : ''}`}>
        <div className="pname">
          <small>Titular (responde por el turno)</small>
          <strong>{t.name}</strong>
          {debt > 0 ? <span className="mj3-debt">Debe {money(debt)} · {debts.map((d) => d.dates.map(fmtDay).join(', ')).join(', ')}</span> : <span className="mj3-ok">No debe nada</span>}
        </div>
        {debt > 0 && <div className="mj3-row">
          <button className="btn btn-sm btn-primary" onClick={() => cobrarCon(t.name, debt, () => debts.forEach((d) => actions.collect(d, 'efectivo')))}><Banknote size={16} /> Cobrar {money(debt)} en efectivo</button>
          {t.phone && <a className="btn btn-sm btn-ghost-dark" href={waLink(t.phone, remind)} target="_blank" rel="noreferrer"><MessageCircle size={16} /> Avisarle por WhatsApp</a>}
        </div>}
      </div>

      {moving && <p className="mj3-note">Esta semana todavía juegan {moving.weekdays.map((w) => `${WEEKDAYS_LONG[w]} ${moving.times?.[w] ?? moving.time}`).join(' y ')}. El horario nuevo rige desde el {fmtDay(moving.until)}.</p>}

      <Mes dates={monthOf(b)} title="Próximas fechas en la agenda" />

      <h4 className="mj3-h">Jugadores</h4>
      <ul className="plist">
        {b.players.map((p, i) => edit === i ? (
          <li key={i} className="r22-edit"><PlayerForm name={p.name} phone={p.phone} onCancel={() => setEdit(null)} onSave={(v) => { editPlayer(b.id, i, v); setEdit(null) }} /></li>
        ) : (
          <li key={i} className={p.name ? 'paid' : 'free'}>
            <span className={`avatar ${p.name ? '' : 'free'}`}>{p.name ? initials(p.name) : '+'}</span>
            <div className="pname">
              <strong>{p.name || 'Lugar libre'}</strong>
              <small>{p.name ? (i === 0 ? 'Titular' : 'Jugador fijo') : 'Se suma con el código'}{p.phone ? ` · ${p.phone}` : ''}</small>
              {missed[i] > 0 && <small className={missed[i] >= 2 ? 'mj3-miss' : ''}>{missed[i] === 1 ? 'Se bajó 1 vez' : `Se bajó ${missed[i]} veces`}</small>}
            </div>
            <button className="icon-btn" onClick={() => { setAsk(''); setEdit(i) }} aria-label={p.name ? `Corregir nombre o WhatsApp de ${p.name}` : 'Anotar a un jugador en este lugar'}><Pencil size={16} /></button>
            {i > 0 && p.name && (ask === `tit${i}`
              ? <span className="mj3-confirm-inline">
                  <button className="btn btn-sm btn-primary" onClick={() => { changeTitular(b.id, i); setAsk('') }}>Sí, que sea titular</button>
                  <button className="btn btn-sm btn-ghost-dark" onClick={() => setAsk('')}>No</button>
                </span>
              : <button className="btn btn-sm btn-ghost-dark" onClick={() => setAsk(`tit${i}`)} aria-label={`Hacer titular a ${p.name}`}><Crown size={16} aria-hidden /> Hacer titular</button>)}
            {p.phone && <a className="icon-btn wa" href={waLink(p.phone, `Hola ${p.name.split(' ')[0]}, te escribimos de Nexo 46.`)} target="_blank" rel="noreferrer" aria-label={`WhatsApp a ${p.name}`}><MessageCircle size={18} /></a>}
          </li>
        ))}
      </ul>
      {ask.startsWith('tit') && <p className="mj3-note">{b.players[+ask.slice(3)].name} pasa a responder por el turno{debt > 0 ? `, incluidos los ${money(debt)} que hoy debe ${t.name}: si no corresponde, cobralos antes` : ''}. {t.name} sigue en el grupo como jugador.</p>}

      <h4 className="mj3-h"><History size={16} aria-hidden /> Pagos por fecha</h4>
      <table className="mj3-hist">
        <thead><tr><th scope="col">Fecha</th><th scope="col">Pagó</th><th scope="col">Entró</th><th scope="col">Estado</th></tr></thead>
        <tbody>
          {(mob && !allH ? history.slice(0, 4) : history).map((h) => (
            <tr key={h.d} className={`st-${h.st}`}>
              <td>{fmtDay(h.d)} {timeOn(b, h.d)}{h.d === today && ' (hoy)'}</td>
              <td>{h.who || '—'}</td>
              <td>{h.amount ? `${money(h.amount)}${h.cash ? ' · efectivo' : ''}` : '—'}</td>
              <td>{store.absent?.[`${b.id}|${h.d}`] ? 'No vino' : STATUS_TXT[h.st]}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {mob && !allH && history.length > 4 && <button className="btn btn-ghost-dark btn-block pm-more" onClick={() => setAllH(true)}>Ver más fechas ({history.length - 4})</button>}

      <div className="group-actions">
        <a className="btn btn-sm btn-ghost-dark" href={`#pay-${b.code}`}><ExternalLink size={16} /> Ver pagos</a>
        <a className="btn btn-sm btn-ghost-dark" href={shareLink(b)} target="_blank" rel="noreferrer"><Share2 size={16} /> Pasar link por WhatsApp</a>
        <button className="btn btn-sm btn-ghost-dark" onClick={() => setAsk(ask === 'mover' ? '' : 'mover')} aria-expanded={ask === 'mover'}><ArrowRightLeft size={16} /> Cambiar día u hora</button>
        <button className="btn btn-sm btn-ghost-dark mj3-danger" onClick={() => setAsk(ask === 'baja' ? '' : 'baja')} aria-expanded={ask === 'baja'}><UserMinus size={16} /> Dar de baja el turno fijo</button>
      </div>
      {ask === 'mover' && <div ref={showNow}><MoveForm b={b} onDone={() => setAsk('')} /></div>}
      {ask === 'baja' && (
        <div className="mj3-confirm" role="group" aria-label="Confirmar baja" ref={showNow}>
          <strong>¿Dar de baja {b.group} ({scheduleText(b)})?</strong>
          <ul>
            <li>El horario queda libre desde hoy para otra reserva.</li>
            {debt > 0 ? <li className="bad">{t.name} debe {money(debt)}. Cobralo ahora o queda sin cobrar (no se le puede reclamar después desde el Panel).</li> : <li>No hay deuda pendiente.</li>}
            {futurePaid > 0 && <li>Ya pagaron {money(futurePaid)} de fechas que vienen: te queda en “Devolver o reprogramar”, dentro de Cobrar.</li>}
            <li>Lo cobrado antes sigue en Movimientos.</li>
          </ul>
          <div className="mj3-row">
            {debt > 0 && <button className="btn btn-sm btn-primary" onClick={() => { cancelBooking(b.id, true); onGone(`Baja de ${b.group} hecha: cobraste ${money(debt)} en efectivo y el horario quedó libre.`) }}>Cobrar {money(debt)} y dar de baja</button>}
            <button className={`btn btn-sm ${debt > 0 ? 'btn-ghost-dark mj3-danger' : 'btn-primary'}`} onClick={() => { cancelBooking(b.id, false); onGone(`Baja de ${b.group} hecha: el horario quedó libre.${debt > 0 ? ` Quedaron ${money(debt)} sin cobrar.` : ''}`) }}>{debt > 0 ? 'Dar de baja sin cobrar' : 'Sí, dar de baja'}</button>
            <button className="btn btn-sm btn-ghost-dark" onClick={() => setAsk('')}>No, volver</button>
          </div>
        </div>
      )}
    </div>
  )
}

/* MJ3-listas · Clases: alumnos de cada clase de esta semana y la que viene, con su lista de espera */
function ClassLists({ q }: { q: string }) {
  const store = useStore()
  const { signups } = store
  const [, bump] = useState(0)
  const nq = norm(q.trim()), dq = digits(q)
  const match = (p: { name: string; phone: string }) => !nq || norm(p.name).includes(nq) || (dq.length >= 4 && digits(p.phone).includes(dq))
  const today = iso(new Date())
  const items = [0, 7].flatMap((w) => CLASSES.map((k) => {
    const d = iso(addDays(startOfWeek(), w + ((k.weekday + 6) % 7)))
    const key = classKey(k.id, d)
    return { k, d, key, list: signups[key] ?? [], wait: waitlistFor(key) }
  })).filter((x) => x.d >= today).sort((a, b) => (a.d + a.k.time).localeCompare(b.d + b.k.time))
    .filter((x) => !nq && !dq ? true : x.list.some(match) || x.wait.some(match))
  if (!items.length) return <div className="empty empty-box" role="status"><Search size={22} aria-hidden /><p><strong>Nadie con ese nombre o teléfono en las clases de estas dos semanas.</strong></p></div>
  return (
    <ul className="group-list mj3-classes">
      {items.map(({ k, d, key, list, wait }) => {
        const freeSpots = k.capacity - list.length
        return (
          <li key={key} className="card">
            <div className="mj3-class-h">
              <strong>{k.level} · {WEEKDAYS_LONG[k.weekday]} {fmtDay(d)} {k.time}</strong>
              <small>{k.coach} · {list.length}/{k.capacity} anotados{wait.length ? ` · ${wait.length} en espera` : ''}</small>
            </div>
            <ul className="plist">
              {list.map((p, i) => (
                <li key={i} className={match(p) && (nq || dq) ? 'mj3-hit' : ''}>
                  <span className="avatar">{initials(p.name)}</span>
                  <div className="pname"><strong>{p.name}</strong><small>{p.payment ? `Pagó (${p.payment.method === 'efectivo' ? 'efectivo' : 'Mercado Pago'})` : blockAt(store.blocks, k.courtId, d, k.time) ? 'Suspendida: no se cobra' : 'Paga en el club'}</small></div>
                  {!p.payment && !blockAt(store.blocks, k.courtId, d, k.time) && <button className="btn btn-sm btn-ghost-dark" onClick={() => cobrarCon(p.name, classPriceOn(store.settings, d), () => actions.payClass(key, i, 'efectivo'))}><Banknote size={16} /> Cobró en efectivo</button>}
                  {p.phone && <a className="icon-btn wa" href={waLink(p.phone, `Hola ${p.name.split(' ')[0]}, te escribimos de Nexo 46 por la clase de ${k.level.toLowerCase()} del ${fmtDay(d)} a las ${k.time}.`)} target="_blank" rel="noreferrer" aria-label={`WhatsApp a ${p.name}`}><MessageCircle size={18} /></a>}
                </li>
              ))}
              {freeSpots > 0 && <li className="free"><span className="avatar free">+</span><div className="pname"><strong>{freeSpots === 1 ? '1 lugar libre' : `${freeSpots} lugares libres`}</strong><small>{wait.length ? 'Avisale al primero de la lista de espera' : 'Se anotan desde Clases'}</small></div></li>}
            </ul>
            {wait.length > 0 && <>
              <h4 className="mj3-h">Lista de espera</h4>
              <ol className="plist mj3-wait">
                {wait.map((w, i) => (
                  <li key={w.phone}>
                    <span className="avatar">{i + 1}</span>
                    <div className="pname"><strong>{w.name}</strong><small>{w.phone} · desde {fmtDay(iso(new Date(w.at)))}</small></div>
                    <a className="btn btn-sm btn-ghost-dark" href={waLink(w.phone, freeSpots > 0
                      ? `Hola ${w.name.split(' ')[0]}, se liberó un lugar en la clase de ${k.level.toLowerCase()} del ${fmtDay(d)} a las ${k.time} en Nexo 46. ¿Lo querés? Anotate desde la web en Clases.`
                      : `Hola ${w.name.split(' ')[0]}, te escribimos de Nexo 46: seguís en la lista de espera de la clase de ${k.level.toLowerCase()} del ${fmtDay(d)}.`)} target="_blank" rel="noreferrer"><MessageCircle size={16} /> {freeSpots > 0 ? 'Avisar lugar libre' : 'Escribirle'}</a>
                    <button className="icon-btn" onClick={() => { leaveWaitlist(key, w.phone); bump((n) => n + 1) }} aria-label={`Sacar a ${w.name} de la lista de espera`}><X size={18} /></button>
                  </li>
                ))}
              </ol>
            </>}
          </li>
        )
      })}
    </ul>
  )
}

/** R22 · Corregir el nombre o el WhatsApp de un jugador, o anotar a alguien en un lugar libre. */
function PlayerForm({ name: n0, phone: p0, onSave, onCancel }: { name: string; phone: string; onSave: (v: { name: string; phone: string }) => void; onCancel: () => void }) {
  const [name, setName] = useState(n0), [phone, setPhone] = useState(p0), [tried, setTried] = useState(false)
  const badPhone = !!phone.trim() && phone !== p0 && !normPhone(phone)
  return (
    <form className="r22-add" noValidate onSubmit={(e) => { e.preventDefault(); setTried(true); if (!name.trim() || badPhone) return; onSave({ name: name.trim(), phone: phone === p0 ? p0 : normPhone(phone) ?? '' }) }}>
      <label className="field"><span>Nombre</span><input value={name} onChange={(e) => setName(e.target.value)} maxLength={30} autoFocus autoComplete="off" aria-invalid={(tried && !name.trim()) || undefined} />
        {tried && !name.trim() && <em className="field-err" role="alert">Escribí el nombre.</em>}</label>
      <label className="field"><span>WhatsApp</span><input value={phone} onChange={(e) => setPhone(e.target.value)} type="tel" inputMode="tel" maxLength={24} autoComplete="off" aria-invalid={(tried && badPhone) || undefined} />
        {tried && badPhone && <em className="field-err" role="alert">Va con código de área. Si es de otro país, con + adelante.</em>}</label>
      <div className="mj3-row"><button className="btn btn-sm btn-primary" type="submit">Guardar</button><button className="btn btn-sm btn-ghost-dark" type="button" onClick={onCancel}>Cancelar</button></div>
    </form>
  )
}

/** R22 · Mudar un turno fijo a otro día, hora o cancha, con control de choques. Rige desde el lunes que viene. */
/** Lo que se abre debajo del botón queda a la vista (en el celular aparecía tapado). */
const showNow = (el: HTMLElement | null) => el?.scrollIntoView({ block: 'nearest' })
function MoveForm({ b, onDone }: { b: FixedBooking; onDone: () => void }) {
  const store = useStore()
  const [from, setFrom] = useState(b.weekdays[0])
  const [to, setTo] = useState({ weekday: b.weekdays[0], time: timeOfDay(b, b.weekdays[0]) })
  const same = to.weekday === from && to.time === timeOfDay(b, from)
  const issue = moveIssue(store, b, from, to)
  const cap = (x: string) => x[0].toUpperCase() + x.slice(1)
  const pickFrom = (wd: number) => { setFrom(wd); setTo({ weekday: wd, time: timeOfDay(b, wd) }) }
  return (
    <div className="mj3-confirm r22-move" role="group" aria-label="Cambiar el turno fijo">
      <strong>Pasar {b.group} a otro horario</strong>
      {b.weekdays.length > 1 && <label className="field"><span>Qué día cambia</span>
        <select value={from} onChange={(e) => pickFrom(+e.target.value)}>{WEEK_ORDER.filter((w) => b.weekdays.includes(w)).map((w) => <option key={w} value={w}>{cap(WEEKDAYS_LONG[w])} {timeOfDay(b, w)}</option>)}</select></label>}
      <div className="r22-three">
        <label className="field"><span>Día</span><select value={to.weekday} onChange={(e) => setTo({ ...to, weekday: +e.target.value })}>{WEEK_ORDER.map((w) => <option key={w} value={w}>{cap(WEEKDAYS_LONG[w])}</option>)}</select></label>
        <label className="field"><span>Horario</span><select value={to.time} onChange={(e) => setTo({ ...to, time: e.target.value })}>{TIMES.map((t) => <option key={t}>{t}</option>)}</select></label>
      </div>
      {issue ? <p className="field-err" role="alert">{issue}</p> : <p className="hint">Rige desde el {fmtDay(moveFrom())}: esta semana se juega como siempre. Lo ya pagado de fechas que vienen pasa a la fecha nueva. La cancha se sigue sorteando en cada fecha.</p>}
      <div className="mj3-row">
        <button className="btn btn-sm btn-primary" disabled={same || !!issue} onClick={() => { if (moveBooking(b.id, from, to)) onDone() }}>Guardar el cambio</button>
        <button className="btn btn-sm btn-ghost-dark" onClick={onDone}>Cancelar</button>
      </div>
    </div>
  )
}
