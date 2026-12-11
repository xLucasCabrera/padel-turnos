import { useSyncExternalStore } from 'react'

/* ───────────── Modelo ─────────────
 * Un "turno fijo" es un grupo de 4 jugadores que reserva una cancha
 * a una hora, uno o más días de la semana (ej. lunes y jueves 20:00).
 * Cada fecha concreta (ocurrencia) se cobra por separado a cada jugador:
 * precio del turno / 4. La ocurrencia queda "pagada" cuando pagan los 4.
 */

/** `since` y `before`: un reemplazo fijo juega desde esa fecha; antes sigue contando el titular anterior. */
export type Player = { name: string; phone: string; since?: string; before?: Player }
export type FixedBooking = {
  id: string
  courtId: string
  weekdays: number[] // 0=dom … 6=sáb
  time: string // "20:00"
  group: string
  players: Player[] // siempre 4
  createdAt: string
  code: string // código del grupo: con él, alguien de afuera ve los lugares libres y se suma
}
export type UnpaidPolicy = 'keep' | 'release' | 'cover'
export type Settings = {
  pricePerSlot: number
  policy: UnpaidPolicy
  deadlineHours: number
  /** Desde qué fecha rige cada precio: las fechas ya pasadas conservan el precio que tenían. */
  priceHistory?: { since: string; price: number }[]
}
export type Payment = { paidAt: string; method: 'mercadopago' | 'efectivo'; amount?: number; name?: string }

/** Registro de todo lo que pasa (los pagos se registran en `payments`, con fecha, medio, monto y quién pagó). */
export type LogKind = 'reserva' | 'baja' | 'reemplazo' | 'ajuste' | 'bloqueo' | 'caja'
export type LogEntry = { id: string; at: string; kind: LogKind; text: string; bookingId?: string; date?: string; field?: string }
type State = {
  bookings: FixedBooking[]
  payments: Record<string, Payment> // `${bookingId}|${fecha}|${jugador}`
  settings: Settings
  seededWeek?: string // semana en la que se generaron los pagos de ejemplo
  /** Reemplazos de una fecha: `${bookingId}|${fecha}|${jugador}` → quien juega y paga en lugar del titular */
  subs: Record<string, Player>
  /** Lugares que el titular liberó para una fecha ("me bajo") y todavía nadie tomó */
  freed: Record<string, true>
  log: LogEntry[]
  singles: Single[]
  blocks: Block[]
  closes: CashClose[]
}
/** Turno suelto: una sola fecha, lo paga una persona entera (lo carga recepción). */
export type Single = { id: string; courtId: string; date: string; time: string; name: string; phone: string; price: number; payment?: Payment; createdAt: string }
/** Bloqueo: canchas que no se pueden usar una fecha en un rango de horarios (torneo, mantenimiento…). */
export type Block = { id: string; courtIds: string[]; date: string; times: string[]; reason: string; createdAt: string }
/** Cierre de caja de un día. */
export type CashClose = { date: string; expected: number; counted: number; closedAt: string }

export const COURTS = [
  { id: 'c1', name: 'Cancha 1', kind: 'Panorámica' },
  { id: 'c2', name: 'Cancha 2', kind: 'Panorámica' },
  { id: 'c3', name: 'Cancha 3', kind: 'Techada' },
]
export const TIMES = ['08:00', '09:30', '11:00', '12:30', '14:00', '15:30', '17:00', '18:30', '20:00', '21:30']
export const WEEKDAYS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb']
export const WEEKDAYS_LONG = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']
// Orden de la grilla: lunes a domingo
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0]

export const POLICIES: Record<UnpaidPolicy, { title: string; desc: string }> = {
  keep: {
    title: 'Se juega igual, queda la deuda',
    desc: 'El turno se mantiene y el jugador que no pagó queda debiendo su parte.',
  },
  release: {
    title: 'Se libera la cancha',
    desc: 'Si no pagaron los 4 antes del límite, el turno de esa fecha se libera para otros.',
  },
  cover: {
    title: 'Los demás cubren la diferencia',
    desc: 'Al vencer el plazo, la parte que falta se reparte entre los que sí pagaron.',
  },
}

/* ───────────── Fechas ───────────── */
export const iso = (d: Date) => {
  const y = d.getFullYear(), m = `${d.getMonth() + 1}`.padStart(2, '0'), dd = `${d.getDate()}`.padStart(2, '0')
  return `${y}-${m}-${dd}`
}
export const fromIso = (s: string) => {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}
export const startOfWeek = (d = new Date()) => {
  const r = new Date(d.getFullYear(), d.getMonth(), d.getDate())
  const diff = (r.getDay() + 6) % 7 // lunes
  r.setDate(r.getDate() - diff)
  return r
}
export const addDays = (d: Date, n: number) => {
  const r = new Date(d)
  r.setDate(r.getDate() + n)
  return r
}
export const fmtDay = (s: string) => {
  const d = fromIso(s)
  return `${WEEKDAYS[d.getDay()]} ${d.getDate()}/${d.getMonth() + 1}`
}
export const money = (n: number) =>
  new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 }).format(n)

/* ───────────── Datos de ejemplo ───────────── */
const P = (name: string, phone: string): Player => ({ name, phone })
function seed(): State {
  const bookings: FixedBooking[] = [
    { id: 'b1', code: 'K7P2QM', courtId: 'c1', weekdays: [1, 4], time: '20:00', group: 'Los del Lunes', createdAt: '', players: [P('Martín R.', '11 5555-0101'), P('Juan P.', '11 5555-0102'), P('Nico G.', '11 5555-0103'), P('Fede L.', '11 5555-0104')] },
    { id: 'b2', code: 'LN4R8X', courtId: 'c2', weekdays: [2, 5], time: '18:30', group: 'Chicas del Martes', createdAt: '', players: [P('Sofi M.', '11 5555-0201'), P('Caro D.', '11 5555-0202'), P('Lu B.', '11 5555-0203'), P('Agus T.', '11 5555-0204')] },
    { id: 'b3', code: 'AF9T3W', courtId: 'c1', weekdays: [3], time: '21:30', group: 'After Office', createdAt: '', players: [P('Pablo S.', '11 5555-0301'), P('Diego A.', '11 5555-0302'), P('Tomi V.', '11 5555-0303'), P('Rama C.', '11 5555-0304')] },
    { id: 'b4', code: 'M2H6YD', courtId: 'c3', weekdays: [1, 3, 5], time: '09:30', group: 'Mañaneros', createdAt: '', players: [P('Ricardo F.', '11 5555-0401'), P('Hugo M.', '11 5555-0402'), P('Carlos E.', '11 5555-0403'), P('Jorge Z.', '11 5555-0404')] },
    { id: 'b5', code: 'S5V8JC', courtId: 'c2', weekdays: [6], time: '17:00', group: 'Sábado Mixto', createdAt: '', players: [P('Vale R.', '11 5555-0501'), P('Gonza P.', '11 5555-0502'), P('Meli S.', '11 5555-0503'), P('Lucho K.', '11 5555-0504')] },
    { id: 'b6', code: 'JP3E7K', courtId: 'c3', weekdays: [4], time: '20:00', group: 'Jueves Picante', createdAt: '', players: [P('Emi C.', '11 5555-0601'), P('Santi O.', '11 5555-0602'), P('Bruno H.', '11 5555-0603'), P('Maxi N.', '11 5555-0604')] },
  ]
  const settings: Settings = { pricePerSlot: 48000, policy: 'keep', deadlineHours: 24 }
  const payments = demoPayments(bookings, settings)
  const freed = demoFreed(bookings[0], payments)
  const blocks = demoBlocks()
  return { bookings, payments, settings, seededWeek: iso(startOfWeek()), subs: {}, freed, log: demoLog(bookings, freed), singles: demoSingles(bookings, blocks, settings), blocks, closes: [] }
}

const SEED_IDS = new Set(['b1', 'b2', 'b3', 'b4', 'b5', 'b6'])
/** Pagos de ejemplo creíbles: semanas pasadas pagas, esta semana con algunos deudores. */
function demoPayments(bookings: FixedBooking[], settings: Settings): State['payments'] {
  const payments: State['payments'] = {}
  const owe = new Set(['b1:2', 'b2:3', 'b4:1'])
  const amount = Math.round(settings.pricePerSlot / 4)
  const now = new Date()
  for (const k of [-3, -2, -1, 0]) {
    const ws = addDays(startOfWeek(), k * 7)
    for (const b of bookings.filter((x) => SEED_IDS.has(x.id))) {
      for (const date of occurrencesInWeek(b, ws)) {
        const future = fromIso(date) > now
        b.players.forEach((_, i) => {
          const paid = k < 0 ? true : future ? (i + fromIso(date).getDate()) % 4 !== 0 : !owe.has(`${b.id}:${i}`)
          // Hora creíble: entre 2 y 60 horas antes del turno (nunca en el futuro)
          const at = new Date(Math.min(now.getTime(), slotDate(date, b.time).getTime() - (2 + ((i * 17 + fromIso(date).getDate() * 7) % 58)) * 3600_000))
          if (paid) payments[`${b.id}|${date}|${i}`] = { paidAt: at.toISOString(), method: i === 3 ? 'efectivo' : 'mercadopago', amount, name: b.players[i].name }
        })
      }
    }
  }
  return payments
}

/** Registro de ejemplo: las reservas de los grupos y la baja de Nico. */
function demoLog(bookings: FixedBooking[], freed: State['freed']): LogEntry[] {
  const start = addDays(startOfWeek(), -28)
  const log: LogEntry[] = bookings.map((b, k) => {
    const at = addDays(start, -k - 1); at.setHours(10 + k, 15 * k)
    return { id: `l-r${b.id}`, at: at.toISOString(), kind: 'reserva', bookingId: b.id, text: `${b.players[0].name} reservó ${courtLabel(b)}` }
  })
  for (const k of Object.keys(freed)) {
    const [bookingId, date, idx] = k.split('|')
    const b = bookings.find((x) => x.id === bookingId)!
    log.push({ id: `l-b${k}`, at: new Date(Date.now() - 5 * 3600_000).toISOString(), kind: 'baja', bookingId, date, text: `${b.players[+idx].name} se bajó del ${fmtDay(date)}` })
  }
  return log
}
export const courtLabel = (b: FixedBooking) =>
  `${COURTS.find((c) => c.id === b.courtId)?.name ?? ''}, ${WEEK_ORDER.filter((d) => b.weekdays.includes(d)).map((d) => WEEKDAYS[d].toLowerCase()).join(' y ')} ${b.time}`

/** Ejemplo: en el próximo turno de "Los del Lunes", Nico se bajó y hay una vacante. */
function demoFreed(b: FixedBooking, payments: State['payments']): State['freed'] {
  const now = new Date()
  for (const k of [0, 1]) for (const date of occurrencesInWeek(b, addDays(startOfWeek(now), k * 7))) {
    if (slotDate(date, b.time) > now) {
      const key = payKey(b.id, date, 2)
      delete payments[key]
      return { [key]: true }
    }
  }
  return {}
}

/** Fechas del turno en una semana. Un turno nuevo empieza el día que se reservó: no hay deudas de antes. */
export function occurrencesInWeek(b: FixedBooking, weekStart: Date) {
  return allOccurrencesInWeek(b, weekStart).filter((d) => !blockAt(state?.blocks ?? [], b.courtId, d, b.time))
}
/** Incluye las fechas suspendidas por un bloqueo (para avisar en Pagar). */
export function allOccurrencesInWeek(b: FixedBooking, weekStart: Date) {
  const from = b.createdAt ? new Date(b.createdAt).getTime() : 0
  return WEEK_ORDER.filter((wd) => b.weekdays.includes(wd)).map((wd) => iso(addDays(weekStart, (wd + 6) % 7))).filter((d) => slotDate(d, b.time).getTime() >= from)
}
export const blockAt = (blocks: Block[], courtId: string, date: string, time: string) =>
  blocks.find((x) => x.date === date && x.courtIds.includes(courtId) && x.times.includes(time))
export const singleAt = (singles: Single[], courtId: string, date: string, time: string) =>
  singles.find((x) => x.date === date && x.courtId === courtId && x.time === time)
/** Turno fijo que juega esa fecha (respeta desde cuándo existe el turno). */
export const fixedAt = (bookings: FixedBooking[], courtId: string, date: string, time: string) =>
  bookings.find((b) => b.courtId === courtId && b.time === time && b.weekdays.includes(fromIso(date).getDay()) && (!b.createdAt || slotDate(date, time) >= new Date(b.createdAt)))
/** Qué hay en una cancha, una fecha y un horario. */
export function slotAt(s: Pick<State, 'bookings' | 'singles' | 'blocks'>, courtId: string, date: string, time: string) {
  const bl = blockAt(s.blocks, courtId, date, time)
  if (bl) return { kind: 'block' as const, block: bl }
  const b = fixedAt(s.bookings, courtId, date, time)
  if (b) return { kind: 'fixed' as const, booking: b }
  const x = singleAt(s.singles, courtId, date, time)
  if (x) return { kind: 'single' as const, single: x }
  return null
}

/* ───────────── Ejemplos: turnos sueltos y un bloqueo ───────────── */
const NAMES = ['Lucía F.', 'Mateo B.', 'Valen R.', 'Joaquín P.', 'Cami S.', 'Facu M.', 'Flor G.', 'Nacho D.', 'Pili A.', 'Tincho L.', 'Juli V.', 'Ramiro T.', 'Belu C.', 'Seba K.', 'Mica O.']
const WEIGHT: Record<string, number> = { '08:00': .12, '09:30': .16, '11:00': .16, '12:30': .1, '14:00': .07, '15:30': .12, '17:00': .32, '18:30': .55, '20:00': .66, '21:30': .48 }
const hash = (t: string) => { let h = 2166136261; for (const c of t) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return (h >>> 0) / 4294967295 }
function demoSingles(bookings: FixedBooking[], blocks: Block[], settings: Settings): Single[] {
  const out: Single[] = []
  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  for (let d = -27; d <= 6; d++) {
    const date = iso(addDays(today, d))
    const weekend = [0, 6].includes(fromIso(date).getDay())
    for (const c of COURTS) for (const t of TIMES) {
      if (fixedAt(bookings, c.id, date, t) || blockAt(blocks, c.id, date, t)) continue
      const w = WEIGHT[t] + (weekend && t < '17:00' ? 0.18 : 0) - (d > 0 ? 0.12 : 0)
      const r = hash(`${date}${c.id}${t}`)
      if (r > w) continue
      const name = NAMES[Math.floor(hash(`n${date}${c.id}${t}`) * NAMES.length)]
      const slot = slotDate(date, t)
      const played = slot <= now
      const cash = hash(`m${date}${c.id}${t}`) < 0.45
      // Lo pagado: todo lo ya jugado (en recepción o por Mercado Pago) y parte de lo que viene
      const paid = played || hash(`p${date}${c.id}${t}`) < 0.5
      // Cuándo pagó: en recepción un rato antes de jugar, o por Mercado Pago unas horas/días antes (repartido, nunca en el futuro)
      const wanted = played && cash ? slot.getTime() - 20 * 60_000 : slot.getTime() - (3 + Math.floor(r * 40)) * 3600_000
      const at = new Date(wanted < now.getTime() ? wanted : now.getTime() - (1 + hash(`t${date}${c.id}${t}`) * 70) * 3600_000)
      out.push({
        id: `ds${date}${c.id}${t}`, courtId: c.id, date, time: t, name, phone: '', price: settings.pricePerSlot,
        payment: paid ? { paidAt: at.toISOString(), method: cash ? 'efectivo' : 'mercadopago', amount: settings.pricePerSlot, name } : undefined,
        createdAt: new Date(slot.getTime() - 3 * 86400_000).toISOString(),
      })
    }
  }
  return out
}
/** El sábado que viene hay torneo a la tarde en las 3 canchas. */
function demoBlocks(): Block[] {
  const sat = iso(addDays(startOfWeek(), 12))
  return [{ id: 'db1', courtIds: COURTS.map((c) => c.id), date: sat, times: ['17:00', '18:30', '20:00', '21:30'], reason: 'Torneo de verano', createdAt: new Date().toISOString() }]
}

/* ───────────── Store (localStorage) ───────────── */
const KEY = 'nexo46-demo-v5'
let state: State // se carga al final del módulo, cuando ya existen todas las funciones
const subs = new Set<() => void>()
function load(): State {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const s = JSON.parse(raw) as State
      const ok = s && Array.isArray(s.bookings) && s.payments && typeof s.payments === 'object' && s.settings && typeof s.settings.pricePerSlot === 'number'
      const sane = ok && s.settings.policy in POLICIES && Number.isFinite(s.settings.deadlineHours) && s.bookings.every((b) => Array.isArray(b.players) && b.players.length === 4 && Array.isArray(b.weekdays))
      if (sane && s.subs && s.freed && Array.isArray(s.log) && Array.isArray(s.singles) && Array.isArray(s.blocks) && Array.isArray(s.closes) && s.bookings.every((b) => b.code)) {
        // Si cambió la semana, se regeneran los pagos de ejemplo (los pagos reales de la demo se conservan)
        const wk = iso(startOfWeek())
        if (s.seededWeek !== wk) {
          // Turnos sueltos de ejemplo nuevos para la semana; los cargados en la demo se conservan
          const singles = [...demoSingles(s.bookings, s.blocks, s.settings), ...s.singles.filter((x) => !x.id.startsWith('ds'))]
          // Solo se agregan pagos de ejemplo de semanas nuevas: las que ya pasaron conservan sus deudas reales
          const fresh = Object.fromEntries(Object.entries(demoPayments(s.bookings, s.settings)).filter(([k]) => !s.seededWeek || k.split('|')[1] >= iso(addDays(fromIso(s.seededWeek), 7))))
          return { ...s, payments: { ...fresh, ...s.payments }, singles, seededWeek: wk }
        }
        return s
      }
    }
  } catch {}
  return seed()
}
function set(next: State) {
  state = next
  try { localStorage.setItem(KEY, JSON.stringify(state)) } catch {}
  subs.forEach((f) => f())
}
const subscribe = (f: () => void) => (subs.add(f), () => { subs.delete(f) })
export function useStore() {
  return useSyncExternalStore(subscribe, () => state)
}
// Si la demo está abierta en dos pestañas, la otra se actualiza sola
if (typeof window !== 'undefined') window.addEventListener('storage', (e) => {
  if (e.key !== KEY) return
  state = load()
  subs.forEach((f) => f())
})

export const payKey = (bookingId: string, date: string, idx: number) => `${bookingId}|${date}|${idx}`
export const share = (s: Settings) => Math.round(s.pricePerSlot / 4)
/** Precio del turno en una fecha concreta (según el historial de precios). */
export const priceOn = (s: Settings, date: string) => {
  const h = s.priceHistory
  if (!h?.length) return s.pricePerSlot
  let price = h[0].price
  for (const e of h) if (e.since <= date) price = e.price
  return price
}
export const shareOn = (s: Settings, date: string) => Math.round(priceOn(s, date) / 4)

export const actions = {
  addBooking(b: Omit<FixedBooking, 'id' | 'createdAt' | 'code'>) {
    const nb = { ...b, id: `b${Date.now()}`, createdAt: new Date().toISOString(), code: newCode(state.bookings) }
    const who = nb.players[0].name
    set({ ...state, bookings: [...state.bookings, nb], log: addLog({ kind: 'reserva', bookingId: nb.id, text: `${who} reservó ${courtLabel(nb)} (${nb.group})` }) })
    return nb
  },
  pay(bookingId: string, date: string, idx: number, method: Payment['method'] = 'mercadopago') {
    const b = state.bookings.find((x) => x.id === bookingId)
    const name = b ? playerAt(state, b, date, idx)?.name || b.players[idx].name : ''
    set({ ...state, payments: { ...state.payments, [payKey(bookingId, date, idx)]: { paidAt: new Date().toISOString(), method, amount: shareOn(state.settings, date), name } } })
  },
  /** El titular se baja de una fecha: su lugar queda libre para que lo tome otro con el código. */
  free(bookingId: string, date: string, idx: number) {
    const k = payKey(bookingId, date, idx)
    const b = state.bookings.find((x) => x.id === bookingId)
    const who = b ? playerAt(state, b, date, idx)?.name : ''
    const subs = { ...state.subs }; delete subs[k]
    set({ ...state, subs, freed: { ...state.freed, [k]: true }, log: addLog({ kind: 'baja', bookingId, date, text: `${who || 'Un jugador'} se bajó del ${fmtDay(date)}` }) })
  },
  /** Alguien se suma con el código y toma un lugar. `fixed`: se queda en el grupo todas las semanas. */
  takeSpot(bookingId: string, date: string, idx: number, player: Player, fixed: boolean) {
    const k = payKey(bookingId, date, idx)
    const freed = { ...state.freed }; delete freed[k]
    const prev = state.bookings.find((x) => x.id === bookingId)?.players[idx].name
    const log = addLog({ kind: 'reemplazo', bookingId, date, text: `${player.name} tomó ${prev ? `el lugar de ${prev}` : 'un lugar libre'} ${fixed ? 'de forma fija' : `el ${fmtDay(date)}`}` })
    if (fixed) {
      // Rige desde esta fecha: lo anterior (pagos y deudas) sigue siendo del titular
      const bookings = state.bookings.map((b) => (b.id === bookingId ? { ...b, players: b.players.map((p, i) => (i === idx ? { ...player, since: date, before: p.name ? p : undefined } : p)) } : b))
      const subs = { ...state.subs }; delete subs[k]
      set({ ...state, bookings, subs, freed, log })
    } else {
      set({ ...state, subs: { ...state.subs, [k]: player }, freed, log })
    }
  },
  addSingle(x: Omit<Single, 'id' | 'createdAt'>) {
    const ns: Single = { ...x, id: `s${Date.now()}`, createdAt: new Date().toISOString() }
    const court = COURTS.find((c) => c.id === x.courtId)!.name
    set({ ...state, singles: [...state.singles, ns], log: addLog({ kind: 'reserva', date: x.date, text: `Turno suelto para ${x.name}: ${court}, ${fmtDay(x.date)} ${x.time}` }) })
    return ns
  },
  paySingle(id: string, method: Payment['method']) {
    set({ ...state, singles: state.singles.map((x) => (x.id === id ? { ...x, payment: { paidAt: new Date().toISOString(), method, amount: x.price, name: x.name } } : x)) })
  },
  cancelSingle(id: string) {
    const x = state.singles.find((y) => y.id === id)
    if (!x) return
    const court = COURTS.find((c) => c.id === x.courtId)!.name
    set({ ...state, singles: state.singles.filter((y) => y.id !== id), log: addLog({ kind: 'reserva', date: x.date, text: `Se canceló el turno suelto de ${x.name}: ${court}, ${fmtDay(x.date)} ${x.time}` }) })
  },
  addBlock(x: Omit<Block, 'id' | 'createdAt'>) {
    const nb: Block = { ...x, id: `bl${Date.now()}`, createdAt: new Date().toISOString() }
    set({ ...state, blocks: [...state.blocks, nb], log: addLog({ kind: 'bloqueo', date: x.date, text: `Bloqueo: ${blockText(nb)}` }) })
  },
  removeBlock(id: string) {
    const x = state.blocks.find((y) => y.id === id)
    if (!x) return
    set({ ...state, blocks: state.blocks.filter((y) => y.id !== id), log: addLog({ kind: 'bloqueo', date: x.date, text: `Se quitó el bloqueo: ${blockText(x)}` }) })
  },
  closeCash(date: string, expected: number, counted: number) {
    const c: CashClose = { date, expected, counted, closedAt: new Date().toISOString() }
    const diff = counted - expected
    set({ ...state, closes: [...state.closes.filter((x) => x.date !== date), c],
      log: addLog({ kind: 'caja', date, text: `Cierre de caja del ${fmtDay(date)}: efectivo ${money(counted)}${diff ? ` (${diff > 0 ? 'sobran' : 'faltan'} ${money(Math.abs(diff))})` : ', sin diferencia'}` }) })
  },
  settings(patch: Partial<Settings>) {
    let log = state.log
    for (const [field, value] of Object.entries(patch) as [keyof Settings, never][]) {
      if (field === 'priceHistory') continue
      const before = state.settings[field]
      if (before === value) continue
      // Mientras se escribe el precio se actualiza el mismo registro (no uno por tecla)
      const last = log.at(-1)
      const merge = last?.kind === 'ajuste' && last.field === field && Date.now() - +new Date(last.at) < 15_000
      const from = merge ? last!.text.split(': ')[1].split(' → ')[0] : settingText(field, before)
      const entry = { id: merge ? last!.id : `l${Date.now()}${field}`, at: new Date().toISOString(), kind: 'ajuste' as const, field, text: `${SETTING_NAMES[field]}: ${from} → ${settingText(field, value)}` }
      log = merge ? [...log.slice(0, -1), entry] : [...log, entry]
    }
    const next = { ...state.settings, ...patch }
    if (patch.pricePerSlot !== undefined && patch.pricePerSlot !== state.settings.pricePerSlot) {
      const today = iso(new Date())
      const hist = state.settings.priceHistory?.length ? state.settings.priceHistory : [{ since: '2000-01-01', price: state.settings.pricePerSlot }]
      next.priceHistory = [...hist.filter((e) => e.since !== today), { since: today, price: patch.pricePerSlot }]
    }
    set({ ...state, settings: next, log })
  },
  reset() {
    set(seed())
  },
}

export const blockText = (x: Block) => {
  const courts = x.courtIds.length === COURTS.length ? 'Todas las canchas' : x.courtIds.map((id) => COURTS.find((c) => c.id === id)!.name).join(' y ')
  const first = x.times[0], last = x.times.at(-1)!
  return `${courts}, ${fmtDay(x.date)} ${x.times.length > 1 ? `de ${first} a ${addMinutes(last, 90)}` : `a las ${first}`} · ${x.reason}`
}
export const addMinutes = (t: string, m: number) => {
  const [h, mm] = t.split(':').map(Number)
  const tot = h * 60 + mm + m
  return `${`${Math.floor(tot / 60) % 24}`.padStart(2, '0')}:${`${tot % 60}`.padStart(2, '0')}`
}

const SETTING_NAMES: Record<'pricePerSlot' | 'policy' | 'deadlineHours', string> = { pricePerSlot: 'Precio del turno', policy: 'Si no pagan', deadlineHours: 'Plazo para pagar' }
const settingText = (f: keyof Settings, v: unknown) =>
  f === 'pricePerSlot' ? money(v as number) : f === 'policy' ? POLICIES[v as UnpaidPolicy].title.toLowerCase() : `${v} h antes`
function addLog(e: Omit<LogEntry, 'id' | 'at'>): LogEntry[] {
  return [...state.log, { ...e, id: `l${Date.now()}${Math.random().toString(36).slice(2, 6)}`, at: new Date().toISOString() }]
}

/** ¿Hay un turno fijo que ocupa esta cancha/día/hora? */
export function slotOwner(bookings: FixedBooking[], courtId: string, weekday: number, time: string) {
  return bookings.find((b) => b.courtId === courtId && b.time === time && b.weekdays.includes(weekday))
}

export function paidCount(payments: State['payments'], b: FixedBooking, date: string) {
  return b.players.reduce((n, _, i) => n + (payments[payKey(b.id, date, i)] ? 1 : 0), 0)
}

/** Monto efectivamente cobrado en un pago (guardado al pagar; si es viejo, el precio actual). */
export const paidAmount = (p: Payment | undefined, s: Settings) => (p ? p.amount ?? share(s) : 0)

/** Fecha y hora de un turno concreto. */
export const slotDate = (date: string, time: string) => {
  const d = fromIso(date)
  const [h, m] = time.split(':').map(Number)
  d.setHours(h, m, 0, 0)
  return d
}
/** ¿Ya venció el plazo para pagar esta fecha? */
export const isOverdue = (date: string, time: string, s: Settings, now = new Date()) =>
  slotDate(date, time).getTime() - s.deadlineHours * 3600_000 <= now.getTime()

/** Normaliza un celular argentino a 10 dígitos (código de área + número), o null si no es válido. */
export function normPhone(raw: string) {
  let d = raw.replace(/\D/g, '')
  if (d.startsWith('54')) d = d.slice(2)
  if (d.startsWith('9') && d.length === 11) d = d.slice(1)
  if (d.startsWith('0')) d = d.slice(1)
  // 11 15 5555 0101 → 11 5555 0101
  const m = d.match(/^(\d{2,4})15(\d{6,8})$/)
  if (m && (m[1] + m[2]).length === 10) d = m[1] + m[2]
  return d.length === 10 ? d : null
}

/* ───────────── Código del grupo ───────────── */
// Sin letras ni números que se confundan (0/O, 1/I/L)
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
function newCode(bookings: FixedBooking[]) {
  let c = ''
  do {
    const r = crypto.getRandomValues(new Uint32Array(6))
    c = Array.from(r, (n) => CODE_CHARS[n % CODE_CHARS.length]).join('')
  } while (bookings.some((b) => b.code === c))
  return c
}
/** Normaliza lo que escribe la persona: mayúsculas, sin espacios ni guiones. */
export const cleanCode = (raw: string) => raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6)
/** Para mostrar: K7P-2QM */
export const fmtCode = (c: string) => `${c.slice(0, 3)}-${c.slice(3)}`
export const findByCode = (bookings: FixedBooking[], raw: string) => bookings.find((b) => b.code === cleanCode(raw))
/** El hash de Pagar puede traer el id del turno o el código del grupo (links compartidos). */
export const findBooking = (bookings: FixedBooking[], ref: string | null) =>
  ref ? bookings.find((b) => b.id === ref) ?? findByCode(bookings, ref) : undefined

/* Grupos que se abrieron en este celular, para entrar sin volver a escribir el código */
const MINE = 'nexo46-mis-grupos'
export const myCodes = (): string[] => { try { return JSON.parse(localStorage.getItem(MINE) || '[]') } catch { return [] } }
export const rememberCode = (code: string) => {
  try { localStorage.setItem(MINE, JSON.stringify([code, ...myCodes().filter((c) => c !== code)].slice(0, 5))) } catch {}
}

/** Quién ocupa un lugar en una fecha: el reemplazo, nadie (lo liberó el titular) o el titular. */
export function playerAt(s: Pick<State, 'subs' | 'freed'>, b: FixedBooking, date: string, idx: number): Player | null {
  const k = payKey(b.id, date, idx)
  let p: Player | undefined = b.players[idx]
  while (p?.since && date < p.since && p.before) p = p.before
  return s.subs[k] ?? (s.freed[k] || !p?.name ? null : p)
}
export const isSub = (s: Pick<State, 'subs'>, b: FixedBooking, date: string, idx: number) => !!s.subs[payKey(b.id, date, idx)]

/** Vacantes: lugares que alguien liberó ("me bajo") en las próximas 2 semanas. Es lo que ve quien entra con el código. */
export function openSpots(s: State, b: FixedBooking, now = new Date()) {
  const out: { date: string; spots: { idx: number; left: Player }[]; paid: boolean[] }[] = []
  for (const k of [0, 1]) {
    for (const date of occurrencesInWeek(b, addDays(startOfWeek(now), k * 7))) {
      if (slotDate(date, b.time) <= now) continue
      const paid = b.players.map((_, i) => !!s.payments[payKey(b.id, date, i)])
      const spots = paid.flatMap((p, idx) => (p || playerAt(s, b, date, idx) ? [] : [{ idx, left: b.players[idx] }]))
      if (spots.length) out.push({ date, spots, paid })
    }
  }
  return out
}

// Cargar el estado recién acá: seed() usa funciones definidas más arriba
state = load()
