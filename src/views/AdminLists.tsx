import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowRightLeft, Ban, Wallet, Banknote, CalendarPlus, ChevronDown, CreditCard, Download, ExternalLink, MessageCircle, Search, Settings2, Share2, UserMinus } from 'lucide-react'
import { CLASSES, classPrice, COURTS, courtLabel, iso, timeOn, paymentGroups, monthName, ymOf, addMonths, debtsOf, fmtCode, fmtDay, fromIso, isOverdue, money, openSpots, paidAmount, payKey, playerAt, useStore, occurrencesInWeek, addDays, startOfWeek, shareOn, type FixedBooking, type LogKind } from '../store'
import { initials, waLink } from '../ui'
import { shareLink } from './Pay'

/**
 * PR6-06 Fila de filtros que se desliza: marca de qué lado sigue habiendo más (data-more = "l", "r", "lr" o "") y
 * p6-panel.css desvanece ese borde. Lo usan los filtros de Movimientos y los días de la Agenda.
 */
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
type Kind = 'mp' | 'efectivo' | LogKind
type Move = { id: string; at: Date; kind: Kind; text: string; amount: number; bookingId?: string; group: string; slot?: string }

const KINDS: { id: Kind | 'todo'; label: string }[] = [
  { id: 'todo', label: 'Todo' },
  { id: 'mp', label: 'Mercado Pago' },
  { id: 'efectivo', label: 'Efectivo' },
  { id: 'baja', label: 'Bajas' },
  { id: 'reemplazo', label: 'Reemplazos' },
  { id: 'reserva', label: 'Reservas' },
  { id: 'bloqueo', label: 'Bloqueos' },
  { id: 'caja', label: 'Caja' },
  { id: 'ajuste', label: 'Ajustes' },
]
const KIND_NAME: Record<Kind, string> = { mp: 'Pago Mercado Pago', efectivo: 'Cobro en efectivo', baja: 'Baja', reemplazo: 'Reemplazo', reserva: 'Reserva', ajuste: 'Ajuste', bloqueo: 'Bloqueo', caja: 'Cierre de caja' }
const ICON: Record<Kind, typeof CreditCard> = { mp: CreditCard, efectivo: Banknote, baja: UserMinus, reemplazo: ArrowRightLeft, reserva: CalendarPlus, ajuste: Settings2, bloqueo: Ban, caja: Wallet }
const PERIODS = [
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
  const [q, setQ] = useState('')
  const [kind, setKind] = useState<Kind | 'todo'>('todo')
  const [group, setGroup] = useState('all')
  const [period, setPeriod] = useState<(typeof PERIODS)[number]['id']>('7')
  const [limit, setLimit] = useState(40)
  const [note, setNote] = useState('')
  const chipsRow = useEdgeFade<HTMLDivElement>()

  const all = useMemo<Move[]>(() => {
    const byId = new Map(bookings.map((b) => [b.id, b]))
    const moves: Move[] = []
    for (const g of paymentGroups(payments, settings)) {
      const b = byId.get(g.bookingId)
      if (!b) continue
      const name = g.p.name || b.players[g.idx]?.name || 'Jugador'
      moves.push({
        id: g.id, at: new Date(g.p.paidAt), kind: g.p.method === 'efectivo' ? 'efectivo' : 'mp', amount: g.amount, bookingId: g.bookingId, group: b.group,
        slot: g.month ? `cuota de ${monthName(g.month)} (${g.dates.length} turnos)` : `${fmtDay(g.dates[0])} ${timeOn(b, g.dates[0])}${g.p.batch ? (g.amount >= 4 * (g.p.amount ?? 0) ? ' · turno entero' : ' · varias partes') : ''}`,
        text: name,
      })
    }
    for (const x of singles) {
      if (!x.payment) continue
      const court = COURTS.find((c) => c.id === x.courtId)!.name
      moves.push({
        id: x.id, at: new Date(x.payment.paidAt), kind: x.payment.method === 'efectivo' ? 'efectivo' : 'mp', amount: x.payment.amount ?? x.price, group: 'Turno suelto', slot: `${court} ${fmtDay(x.date)} ${x.time}`,
        text: x.name,
      })
    }
    for (const [key, list] of Object.entries(signups)) {
      const [classId, day] = key.split('|'); const k = CLASSES.find((c) => c.id === classId)
      list.forEach((p, i) => {
        if (!p.payment) return
        moves.push({ id: `${key}|${i}`, at: new Date(p.payment.paidAt), kind: p.payment.method === 'efectivo' ? 'efectivo' : 'mp', amount: p.payment.amount ?? classPrice(settings), group: 'Clase', slot: `${k ? k.level.toLowerCase() : ''} ${fmtDay(day)} ${k?.time ?? ''}`.trim(), text: p.name })
      })
    }
    for (const e of log) {
      const b = e.bookingId ? byId.get(e.bookingId) : undefined
      moves.push({ id: e.id, at: new Date(e.at), kind: e.kind, text: e.text, amount: 0, bookingId: e.bookingId, group: b?.group ?? '', slot: e.date && b ? `${fmtDay(e.date)} ${timeOn(b, e.date)}` : undefined })
    }
    return moves.sort((a, b) => +b.at - +a.at)
  }, [bookings, payments, settings, log, singles, signups])

  const list = useMemo(() => {
    const days = PERIODS.find((x) => x.id === period)!.days
    // Días enteros: "últimos 7 días" arranca a las 00:00 de hace 6 días (igual que la Caja de cada día)
    const t0 = new Date(); t0.setHours(0, 0, 0, 0)
    const since = t0.getTime() - (days - 1) * 86400_000
    const nq = norm(q.trim())
    return all.filter((m) =>
      (kind === 'todo' || m.kind === kind) &&
      (group === 'all' || m.bookingId === group) &&
      +m.at >= since &&
      (!nq || norm(`${m.text} ${m.group}`).includes(nq)))
  }, [all, kind, group, period, q])

  const mp = list.reduce((s, m) => s + (m.kind === 'mp' ? m.amount : 0), 0)
  const cash = list.reduce((s, m) => s + (m.kind === 'efectivo' ? m.amount : 0), 0)
  const shown = list.slice(0, limit)
  const days: [string, Move[]][] = []
  for (const m of shown) {
    const d = dayLong(m.at)
    if (days.at(-1)?.[0] === d) days.at(-1)![1].push(m)
    else days.push([d, [m]])
  }

  const download = async () => {
    const rows = [['Fecha', 'Hora', 'Tipo', 'Detalle', 'Grupo', 'Turno', 'Monto']]
    for (const m of list) rows.push([m.at.toLocaleDateString('es-AR'), hhmm(m.at), KIND_NAME[m.kind], m.text, m.group, m.slot ?? '', m.amount ? String(m.amount) : ''])
    const csv = '﻿' + rows.map((r) => r.map((c) => `"${(/^[=+\-@\t\r]/.test(c) ? `'${c}` : c).replace(/"/g, '""')}"`).join(';')).join('\r\n')
    const filename = `nexo46-movimientos-${iso(new Date())}.csv`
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
          <input type="search" value={q} onChange={(e) => { setQ(e.target.value); setLimit(40) }} placeholder="Buscar jugador o grupo" aria-label="Buscar jugador o grupo" enterKeyHint="search" autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false}
            onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }} />
        </label>
        <div className="chips" ref={chipsRow} role="group" aria-label="Tipo de movimiento">
          {KINDS.map((k) => (
            <button key={k.id} className="chip" aria-pressed={kind === k.id} onClick={() => { setKind(k.id); setLimit(40) }}>{k.label}</button>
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
          <label className="field compact">
            <span>Período</span>
            <select value={period} onChange={(e) => setPeriod(e.target.value as typeof period)}>
              {PERIODS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
            </select>
          </label>
        </div>
      </div>

      <div className="moves-sum" aria-live="polite">
        <div>
          <strong>{list.length} {list.length === 1 ? 'movimiento' : 'movimientos'}</strong>
          <small>Cobrado {money(mp + cash)} · Mercado Pago {money(mp)} · Efectivo {money(cash)}</small>
        </div>
        <button className="btn btn-sm btn-ghost-dark" onClick={download} disabled={!list.length}><Download size={16} /> Excel</button>
      </div>

      {note && <p className="field-err" role="alert">{note}</p>}
      {list.length === 0 && (
        <div className="empty empty-box" role="status">
          <Search size={22} aria-hidden />
          <p><strong>No hay movimientos con estos filtros.</strong>{period !== 'todo' && ` Estás mirando ${PERIODS.find((x) => x.id === period)!.label.toLowerCase()}.`}</p>
          {(q || kind !== 'todo' || group !== 'all' || period !== 'todo') && <button className="btn btn-sm btn-ghost-dark" onClick={() => { setQ(''); setKind('todo'); setGroup('all'); setPeriod('todo'); setLimit(40) }}>Quitar filtros y ver todo</button>}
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
                      {(m.group || m.slot) && <small>{[m.group, m.slot && `${m.slot.startsWith('cuota') || m.group === 'Turno suelto' || m.group === 'Clase' ? '' : 'turno '}${m.slot}`].filter(Boolean).join(' · ')}</small>}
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
      {list.length > limit && <button className="btn btn-ghost-dark btn-block" onClick={() => setLimit((l) => l + 40)}>Ver más ({list.length - limit})</button>}
    </section>
  )
}

/* ───────────── Grupos: estado de cada turno fijo ───────────── */
type GFilter = 'todos' | 'deuda' | 'libres' | 'aldia'

export function Groups() {
  const store = useStore()
  const { bookings, payments, settings } = store
  const [q, setQ] = useState('')
  const [f, setF] = useState<GFilter>('todos')
  const [open, setOpen] = useState<string | null>(null)

  const all = useMemo(() => debtsOf(store), [store])
  const rows = useMemo(() => bookings.map((b) => {
    let debt = 0, collected = 0
    for (const [k, p] of Object.entries(payments)) if (k.startsWith(`${b.id}|`)) collected += paidAmount(p, settings)
    // La misma cuenta que "Quién debe"
    debt = all.filter((d) => d.bookingId === b.id).reduce((t, d) => t + d.amount, 0)
    const free = openSpots(store, b).reduce((n, o) => n + o.spots.length, 0)
    return { b, debt, collected, free }
  }), [bookings, payments, settings, store, all])

  const nq = norm(q.trim())
  const list = rows.filter(({ b, debt, free }) =>
    (f === 'todos' || (f === 'deuda' && debt > 0) || (f === 'libres' && free > 0) || (f === 'aldia' && debt === 0)) &&
    (!nq || norm(`${b.group} ${b.code} ${b.players.map((p) => p.name).join(' ')}`).includes(nq)))
  const count = (x: GFilter) => rows.filter(({ debt, free }) => x === 'todos' || (x === 'deuda' && debt > 0) || (x === 'libres' && free > 0) || (x === 'aldia' && debt === 0)).length

  return (
    <section className="groups">
      <div className="filters card">
        <label className="search">
          <Search size={18} aria-hidden />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar grupo, jugador o código" aria-label="Buscar grupo, jugador o código" enterKeyHint="search" autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false}
            onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }} />
        </label>
        <div className="chips" role="group" aria-label="Filtrar grupos">
          {([['todos', 'Todos'], ['deuda', 'Con deuda'], ['libres', 'Con lugares libres'], ['aldia', 'Al día']] as [GFilter, string][]).map(([id, label]) => (
            <button key={id} className="chip" aria-pressed={f === id} onClick={() => setF(id)}>{label} <span>{count(id)}</span></button>
          ))}
        </div>
      </div>

      {list.length === 0 && (
        <div className="empty empty-box" role="status">
          <Search size={22} aria-hidden />
          <p><strong>Ningún grupo coincide con estos filtros.</strong></p>
          {(q || f !== 'todos') && <button className="btn btn-sm btn-ghost-dark" onClick={() => { setQ(''); setF('todos') }}>Ver todos los grupos</button>}
        </div>
      )}
      <ul className="group-list">
        {list.map(({ b, debt, collected, free }) => (
          <li key={b.id} className="card">
            <button className="group-row" aria-expanded={open === b.id} onClick={() => setOpen(open === b.id ? null : b.id)}>
              <div className="pname">
                <strong>{b.group}</strong>
                <small>{courtLabel(b)} · {fmtCode(b.code)}</small>
                <span className="group-badges">
                  {debt > 0 ? <span className="badge bad">Debe {money(debt)}</span> : <span className="badge ok">Al día</span>}
                  {free > 0 && <span className="badge free">{free === 1 ? '1 lugar libre' : `${free} lugares libres`}</span>}
                </span>
              </div>
              <ChevronDown size={20} className="chev" aria-hidden />
            </button>
            {open === b.id && <GroupDetail b={b} collected={collected} />}
          </li>
        ))}
      </ul>
    </section>
  )
}

function GroupDetail({ b, collected }: { b: FixedBooking; collected: number }) {
  const since = b.createdAt ? fromIso(iso(new Date(b.createdAt))) : null
  return (
    <div className="group-detail">
      <dl className="group-stats">
        <div><dt>Cobrado en total</dt><dd>{money(collected)}</dd></div>
        <div><dt>Cancha</dt><dd>{COURTS.find((c) => c.id === b.courtId)!.name}</dd></div>
        <div><dt>Desde</dt><dd>{since ? fmtDay(iso(new Date(b.createdAt))) : 'Grupo de ejemplo'}</dd></div>
      </dl>
      <ul className="plist">
        {b.players.map((p, i) => (
          <li key={i} className={p.name ? 'paid' : 'free'}>
            <span className={`avatar ${p.name ? '' : 'free'}`}>{p.name ? initials(p.name) : '+'}</span>
            <div className="pname"><strong>{p.name || 'Lugar libre'}</strong><small>{p.name ? (i === 0 ? 'Reservó el turno' : 'Jugador fijo') : 'Se suma con el código'}</small></div>
            {p.phone && <a className="icon-btn wa" href={waLink(p.phone, `Hola ${p.name.split(' ')[0]}, te escribimos de Nexo 46.`)} target="_blank" rel="noreferrer" aria-label={`WhatsApp a ${p.name}`}><MessageCircle size={18} /></a>}
          </li>
        ))}
      </ul>
      <div className="group-actions">
        <a className="btn btn-sm btn-ghost-dark" href={`#pay-${b.code}`}><ExternalLink size={16} /> Ver pagos</a>
        <a className="btn btn-sm btn-ghost-dark" href={shareLink(b)} target="_blank" rel="noreferrer"><Share2 size={16} /> Compartir código</a>
      </div>
    </div>
  )
}
