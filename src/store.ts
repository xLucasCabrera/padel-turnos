import { useSyncExternalStore } from 'react'

/* ───────────── Modelo ─────────────
 * Un "turno fijo" es un grupo de 4 jugadores que reserva una cancha
 * a una hora, uno o más días de la semana (ej. lunes y jueves 20:00).
 * Cada fecha concreta (ocurrencia) se cobra por separado a cada jugador:
 * precio del turno / 4. La ocurrencia queda "pagada" cuando pagan los 4.
 */

export type Player = { name: string; phone: string }
export type FixedBooking = {
  id: string
  courtId: string
  weekdays: number[] // 0=dom … 6=sáb
  time: string // "20:00"
  group: string
  players: Player[] // siempre 4
  createdAt: string
}
export type UnpaidPolicy = 'keep' | 'release' | 'cover'
export type Settings = {
  pricePerSlot: number
  policy: UnpaidPolicy
  deadlineHours: number
}
type Payment = { paidAt: string; method: 'mercadopago' | 'efectivo' }
type State = {
  bookings: FixedBooking[]
  payments: Record<string, Payment> // `${bookingId}|${fecha}|${jugador}`
  settings: Settings
}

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
    { id: 'b1', courtId: 'c1', weekdays: [1, 4], time: '20:00', group: 'Los del Lunes', createdAt: '', players: [P('Martín R.', '11 5555-0101'), P('Juan P.', '11 5555-0102'), P('Nico G.', '11 5555-0103'), P('Fede L.', '11 5555-0104')] },
    { id: 'b2', courtId: 'c2', weekdays: [2, 5], time: '18:30', group: 'Chicas del Martes', createdAt: '', players: [P('Sofi M.', '11 5555-0201'), P('Caro D.', '11 5555-0202'), P('Lu B.', '11 5555-0203'), P('Agus T.', '11 5555-0204')] },
    { id: 'b3', courtId: 'c1', weekdays: [3], time: '21:30', group: 'After Office', createdAt: '', players: [P('Pablo S.', '11 5555-0301'), P('Diego A.', '11 5555-0302'), P('Tomi V.', '11 5555-0303'), P('Rama C.', '11 5555-0304')] },
    { id: 'b4', courtId: 'c3', weekdays: [1, 3, 5], time: '09:30', group: 'Mañaneros', createdAt: '', players: [P('Ricardo F.', '11 5555-0401'), P('Hugo M.', '11 5555-0402'), P('Carlos E.', '11 5555-0403'), P('Jorge Z.', '11 5555-0404')] },
    { id: 'b5', courtId: 'c2', weekdays: [6], time: '17:00', group: 'Sábado Mixto', createdAt: '', players: [P('Vale R.', '11 5555-0501'), P('Gonza P.', '11 5555-0502'), P('Meli S.', '11 5555-0503'), P('Lucho K.', '11 5555-0504')] },
    { id: 'b6', courtId: 'c3', weekdays: [4], time: '20:00', group: 'Jueves Picante', createdAt: '', players: [P('Emi C.', '11 5555-0601'), P('Santi O.', '11 5555-0602'), P('Bruno H.', '11 5555-0603'), P('Maxi N.', '11 5555-0604')] },
  ]
  // Pagos de ejemplo: casi todos pagaron, algunos deben
  const payments: State['payments'] = {}
  const owe = new Set(['b1:2', 'b2:1', 'b2:3', 'b3:0', 'b4:2', 'b6:1', 'b6:3', 'b5:2'])
  const ws = startOfWeek()
  for (const b of bookings) {
    for (const date of occurrencesInWeek(b, ws)) {
      const future = fromIso(date) > new Date()
      b.players.forEach((_, i) => {
        // Fechas pasadas: pagaron todos menos los deudores. Futuras: van pagando de a poco.
        const paid = future ? (i + fromIso(date).getDate()) % 3 !== 0 : !owe.has(`${b.id}:${i}`)
        if (paid) payments[`${b.id}|${date}|${i}`] = { paidAt: new Date().toISOString(), method: i === 3 ? 'efectivo' : 'mercadopago' }
      })
    }
  }
  return { bookings, payments, settings: { pricePerSlot: 48000, policy: 'keep', deadlineHours: 24 } }
}

export function occurrencesInWeek(b: FixedBooking, weekStart: Date) {
  return WEEK_ORDER.filter((wd) => b.weekdays.includes(wd)).map((wd) => iso(addDays(weekStart, (wd + 6) % 7)))
}

/* ───────────── Store (localStorage) ───────────── */
const KEY = 'vivi-padel-demo-v1'
let state: State = load()
const subs = new Set<() => void>()
function load(): State {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return JSON.parse(raw)
  } catch {}
  return seed()
}
function set(next: State) {
  state = next
  try { localStorage.setItem(KEY, JSON.stringify(state)) } catch {}
  subs.forEach((f) => f())
}
export function useStore() {
  return useSyncExternalStore(
    (f) => (subs.add(f), () => subs.delete(f)),
    () => state,
  )
}

export const payKey = (bookingId: string, date: string, idx: number) => `${bookingId}|${date}|${idx}`
export const share = (s: Settings) => Math.round(s.pricePerSlot / 4)

export const actions = {
  addBooking(b: Omit<FixedBooking, 'id' | 'createdAt'>) {
    const nb = { ...b, id: `b${Date.now()}`, createdAt: new Date().toISOString() }
    set({ ...state, bookings: [...state.bookings, nb] })
    return nb
  },
  pay(bookingId: string, date: string, idx: number, method: Payment['method'] = 'mercadopago') {
    set({ ...state, payments: { ...state.payments, [payKey(bookingId, date, idx)]: { paidAt: new Date().toISOString(), method } } })
  },
  settings(patch: Partial<Settings>) {
    set({ ...state, settings: { ...state.settings, ...patch } })
  },
  reset() {
    set(seed())
  },
}

/** ¿Hay un turno fijo que ocupa esta cancha/día/hora? */
export function slotOwner(bookings: FixedBooking[], courtId: string, weekday: number, time: string) {
  return bookings.find((b) => b.courtId === courtId && b.time === time && b.weekdays.includes(weekday))
}

export function paidCount(payments: State['payments'], b: FixedBooking, date: string) {
  return b.players.reduce((n, _, i) => n + (payments[payKey(b.id, date, i)] ? 1 : 0), 0)
}
