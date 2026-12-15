import { useSyncExternalStore } from 'react'

/* ───────────── Modelo ─────────────
 * Un "turno fijo" es un grupo de 4 jugadores que reserva una cancha
 * a una hora, uno o más días de la semana (ej. lunes y jueves 20:00).
 * Cada jugador paga el MES junto: todas las fechas del mes × (precio del turno / 4).
 * Por dentro se registra fecha por fecha (así un reemplazo de una sola fecha paga solo esa).
 * El mes vence antes del primer turno del mes (con el plazo de Ajustes).
 */

/** `since` y `before`: un reemplazo fijo juega desde esa fecha; antes sigue contando el titular anterior. */
export type Player = { name: string; phone: string; since?: string; before?: Player }
export type FixedBooking = {
  id: string
  courtId: string
  weekdays: number[] // 0=dom … 6=sáb
  time: string // "20:00": horario de todos los días…
  /** …salvo los que tengan uno propio: { 4: "18:30" } = el jueves a las 18:30 */
  times?: Record<number, string>
  group: string
  players: Player[] // siempre 4
  createdAt: string
  code: string // código del grupo: con él, alguien de afuera ve los lugares libres y se suma
}
export type UnpaidPolicy = 'keep' | 'release'
export type Settings = {
  pricePerSlot: number
  policy: UnpaidPolicy
  deadlineHours: number
  /** Desde qué fecha rige cada precio: las fechas ya pasadas conservan el precio que tenían. */
  priceHistory?: { since: string; price: number }[]
  /** Cambios de regla (qué pasa si no pagan y plazo): rigen para los turnos que empiezan 48 h después del cambio. */
  rulesHistory?: { at: string; policy: UnpaidPolicy; deadlineHours: number }[]
  /** Precio de una clase por persona. */
  classPrice?: number
  /** R1-QA-4 · Desde qué fecha rige cada precio de la clase (como priceHistory). */
  classPriceHistory?: { since: string; price: number }[]
}
/** `month`: si se pagó junto con el resto del mes ("2026-12"), para mostrarlo como un solo pago. */
export type Payment = { paidAt: string; method: 'mercadopago' | 'efectivo'; amount?: number; name?: string; month?: string; batch?: string }

/** Registro de todo lo que pasa (los pagos se registran en `payments`, con fecha, medio, monto y quién pagó). */
export type LogKind = 'reserva' | 'baja' | 'reemplazo' | 'ajuste' | 'bloqueo' | 'caja'
export type LogEntry = { id: string; at: string; kind: LogKind; text: string; bookingId?: string; date?: string; field?: string }
type State = {
  bookings: FixedBooking[]
  payments: Record<string, Payment> // `${bookingId}|${fecha}|${jugador}`
  settings: Settings
  seededWeek?: string // semana en la que se generaron los pagos de ejemplo
  seededMonth?: string // último mes para el que se generaron pagos de ejemplo
  /** Reemplazos de una fecha: `${bookingId}|${fecha}|${jugador}` → quien juega y paga en lugar del titular */
  subs: Record<string, Player>
  /** Lugares que el titular liberó para una fecha ("me bajo") y todavía nadie tomó */
  freed: Record<string, true>
  log: LogEntry[]
  singles: Single[]
  blocks: Block[]
  closes: CashClose[]
  /** Anotados a cada clase: `${claseId}|${fecha}` → personas (máximo el cupo). */
  signups: Record<string, Signup[]>
}
/** Turno suelto: una sola fecha, lo paga una persona entera (lo carga recepción). */
/* ───────────── Clases de 1 hora ─────────────
 * Clases semanales con profe en una cancha (la clase dura 60 min y ocupa ese horario de la cancha).
 * Cada persona se anota a una fecha y paga su lugar; los cupos son de 4. */
export type Level = 'Iniciación' | 'Intermedio' | 'Avanzado' | 'Menores'
export type ClassSlot = { id: string; weekday: number; time: string; level: Level; coach: string; courtId: string; capacity: number }
export type Signup = { name: string; phone: string; at: string; payment?: Payment }
export const LEVELS: Level[] = ['Iniciación', 'Intermedio', 'Avanzado', 'Menores']
export const DEFAULT_CLASSES: ClassSlot[] = [
  { id: 'k1', weekday: 1, time: '11:00', level: 'Iniciación', coach: 'Laura', courtId: 'c3', capacity: 4 },
  { id: 'k2', weekday: 1, time: '18:30', level: 'Intermedio', coach: 'Diego', courtId: 'c3', capacity: 4 },
  { id: 'k3', weekday: 2, time: '17:00', level: 'Menores', coach: 'Laura', courtId: 'c3', capacity: 4 },
  { id: 'k4', weekday: 3, time: '18:30', level: 'Iniciación', coach: 'Diego', courtId: 'c3', capacity: 4 },
  { id: 'k5', weekday: 4, time: '17:00', level: 'Avanzado', coach: 'Martín', courtId: 'c3', capacity: 4 },
  { id: 'k6', weekday: 5, time: '18:30', level: 'Iniciación', coach: 'Laura', courtId: 'c3', capacity: 4 },
  { id: 'k7', weekday: 6, time: '11:00', level: 'Menores', coach: 'Martín', courtId: 'c3', capacity: 4 },
  { id: 'k8', weekday: 6, time: '12:30', level: 'Intermedio', coach: 'Diego', courtId: 'c3', capacity: 4 },
]
/* PANEL-C · Las clases y los profes se editan desde el Panel (Clases). Se guardan en este dispositivo y arrancan con las
 * de ejemplo. CLASSES es la misma lista de siempre (se cambia en el lugar), así todo lo que la lee ve lo nuevo. */
const CLS_KEY = 'nexo46-clases', PROF_KEY = 'nexo46-profes'
export type Coach = { name: string; phone: string }
export const DEFAULT_COACHES: Coach[] = [{ name: 'Laura', phone: '11 5555-0101' }, { name: 'Diego', phone: '11 5555-0102' }, { name: 'Martín', phone: '11 5555-0103' }]
const readJson = <T,>(k: string, ok: (v: unknown) => boolean, d: T): T => {
  try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return ok(v) ? v as T : d } catch { return d }
}
export const CLASSES: ClassSlot[] = readJson(CLS_KEY, (v) => Array.isArray(v) && v.every((k) => k && typeof k.id === 'string' && typeof k.time === 'string'), DEFAULT_CLASSES.map((k) => ({ ...k })))
export const COACHES: Coach[] = readJson(PROF_KEY, (v) => Array.isArray(v) && v.every((c) => c && typeof c.name === 'string'), DEFAULT_COACHES.map((c) => ({ ...c })))
export function saveClasses(list: ClassSlot[]) {
  CLASSES.splice(0, CLASSES.length, ...[...list].sort((a, b) => a.weekday - b.weekday || a.time.localeCompare(b.time)))
  try { localStorage.setItem(CLS_KEY, JSON.stringify(CLASSES)) } catch {}
  set({ ...state })
}
export function saveCoaches(list: Coach[]) {
  COACHES.splice(0, COACHES.length, ...list)
  try { localStorage.setItem(PROF_KEY, JSON.stringify(COACHES)) } catch {}
  set({ ...state })
}
export const classKey = (classId: string, date: string) => `${classId}|${date}`
export const classPrice = (s: Settings) => s.classPrice ?? 15000
/** R1-QA-4 · Precio de la clase en una fecha (las fechas anteriores al cambio conservan el precio de antes). */
export const classPriceOn = (s: Settings, date: string) => {
  const h = s.classPriceHistory
  if (!h?.length) return classPrice(s)
  let price = h[0].price
  for (const e of h) if (e.since <= date) price = e.price
  return price
}
/* R1-QA-3 · Clases borradas: se guardan aparte para que las deudas vencidas de sus anotados sigan en Cobrar. */
const CLS_GONE = 'nexo46-clases-bajas'
const goneClasses = (): ClassSlot[] => { try { const v = JSON.parse(localStorage.getItem(CLS_GONE) || '[]'); return Array.isArray(v) ? v : [] } catch { return [] } }
export const classById = (id: string) => CLASSES.find((c) => c.id === id) ?? goneClasses().find((c) => c.id === id)
/** Anotados a fechas que todavía no empezaron (para avisar antes de mover o borrar). */
export function futureSignups(k: ClassSlot, now = new Date()) {
  return Object.entries(state.signups).filter(([key, l]) => key.startsWith(`${k.id}|`) && !key.endsWith('|baja') && l.length && slotDate(key.split('|')[1], k.time) > now)
    .map(([key, list]) => ({ key, date: key.split('|')[1], list }))
}
/** R1-QA-3 · Borrar una clase: se va de la grilla; los anotados futuros se liberan; las deudas ya vencidas quedan para cobrar. */
export function deleteClass(id: string) {
  const k = CLASSES.find((c) => c.id === id)
  if (!k) return
  const fut = new Set(futureSignups(k).map((x) => x.key))
  try { localStorage.setItem(CLS_GONE, JSON.stringify([...goneClasses().filter((c) => c.id !== id), k])) } catch {}
  CLASSES.splice(0, CLASSES.length, ...CLASSES.filter((c) => c.id !== id))
  try { localStorage.setItem(CLS_KEY, JSON.stringify(CLASSES)) } catch {}
  const signups = Object.fromEntries(Object.entries(state.signups).filter(([key]) => !fut.has(key)))
  set({ ...state, signups })
}
/** R1-QA-2 · Mover una clase (día u horario): los anotados de fechas futuras pasan a la fecha nueva de esa misma semana en adelante. */
export function moveClass(next: ClassSlot) {
  const old = CLASSES.find((c) => c.id === next.id)
  if (!old) return saveClasses([...CLASSES, next])
  const shift = (next.weekday - old.weekday + 7) % 7
  const fut = futureSignups(old)
  const wait = readWait()
  const signups = { ...state.signups }
  for (const x of fut) delete signups[x.key]
  for (const x of fut) {
    const nk = classKey(next.id, iso(addDays(fromIso(x.date), shift)))
    signups[nk] = [...(signups[nk] ?? []), ...x.list]
    if (wait[x.key] && nk !== x.key) { wait[nk] = wait[x.key]; delete wait[x.key] }
  }
  try { localStorage.setItem(WAIT, JSON.stringify(wait)) } catch {}
  CLASSES.splice(0, CLASSES.length, ...CLASSES.map((c) => (c.id === next.id ? next : c)).sort((a, b) => a.weekday - b.weekday || a.time.localeCompare(b.time)))
  try { localStorage.setItem(CLS_KEY, JSON.stringify(CLASSES)) } catch {}
  set({ ...state, signups })
}
/** La clase que ocupa una cancha en una fecha y horario (si hay). */
export const classAt = (courtId: string, date: string, time: string) =>
  CLASSES.find((k) => k.courtId === courtId && k.time === time && k.weekday === fromIso(date).getDay())
export const classEnd = (k: ClassSlot) => addMinutes(k.time, 60)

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
  release: {
    title: 'Sin ningún pago, se libera',
    desc: 'Si a la hora límite nadie pagó nada, el turno de esa fecha se libera y el club lo puede vender. Si pagaron una parte, se juega y lo que falta lo debe el titular.',
  },
  keep: {
    title: 'Se juega siempre',
    desc: 'El turno nunca se libera. Todo lo que falte pagar a la hora límite queda como deuda del titular.',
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
  // Los grupos de ejemplo existen desde el primer día del mes pasado (ahí empiezan sus pagos)
  const t = new Date()
  const since = new Date(t.getFullYear(), t.getMonth() - 1, 1).toISOString()
  const bookings: FixedBooking[] = [
    { id: 'b1', code: 'K7P2QM', courtId: 'c1', weekdays: [1], time: '20:00', group: 'Los del Lunes', createdAt: since, players: [P('Martín R.', '11 5555-0101'), P('Juan P.', '11 5555-0102'), P('Nico G.', '11 5555-0103'), P('Fede L.', '11 5555-0104')] },
    { id: 'b2', code: 'LN4R8X', courtId: 'c2', weekdays: [2, 5], time: '18:30', group: 'Chicas del Martes', createdAt: since, players: [P('Sofi M.', '11 5555-0201'), P('Caro D.', '11 5555-0202'), P('Lu B.', '11 5555-0203'), P('Agus T.', '11 5555-0204')] },
    { id: 'b3', code: 'AF9T3W', courtId: 'c1', weekdays: [3], time: '21:30', group: 'After Office', createdAt: since, players: [P('Pablo S.', '11 5555-0301'), P('Diego A.', '11 5555-0302'), P('Tomi V.', '11 5555-0303'), P('Rama C.', '11 5555-0304')] },
    { id: 'b4', code: 'M2H6YD', courtId: 'c3', weekdays: [1, 3, 5], time: '09:30', group: 'Mañaneros', createdAt: since, players: [P('Ricardo F.', '11 5555-0401'), P('Hugo M.', '11 5555-0402'), P('Carlos E.', '11 5555-0403'), P('Jorge Z.', '11 5555-0404')] },
    { id: 'b5', code: 'S5V8JC', courtId: 'c2', weekdays: [6], time: '17:00', group: 'Sábado Mixto', createdAt: since, players: [P('Vale R.', '11 5555-0501'), P('Gonza P.', '11 5555-0502'), P('Meli S.', '11 5555-0503'), P('Lucho K.', '11 5555-0504')] },
    { id: 'b6', code: 'JP3E7K', courtId: 'c3', weekdays: [4], time: '20:00', group: 'Jueves Picante', createdAt: since, players: [P('Emi C.', '11 5555-0601'), P('Santi O.', '11 5555-0602'), P('Bruno H.', '11 5555-0603'), P('Maxi N.', '11 5555-0604')] },
  ]
  const settings: Settings = { pricePerSlot: 60000, policy: 'release', deadlineHours: 24 }
  const payments = demoPayments(bookings, settings)
  const freed = demoFreed(bookings[0], payments)
  const blocks = demoBlocks()
  return { bookings, payments, settings, seededWeek: iso(startOfWeek()), seededMonth: ymOf(iso(new Date())), subs: {}, freed, log: demoLog(bookings, freed), singles: demoSingles(bookings, blocks, settings), blocks, closes: [], signups: demoSignups() }
}

const SEED_IDS = new Set(['b1', 'b2', 'b3', 'b4', 'b5', 'b6'])
/** Pagos de ejemplo, turno por turno: lo ya jugado está pago (salvo tres partes que quedaron a nombre del titular)
 *  y lo que viene esta semana está a medio pagar. A veces paga todo el titular y a veces cada uno su parte. */
function demoPayments(bookings: FixedBooking[], settings: Settings): State['payments'] {
  const payments: State['payments'] = {}
  const holes: Record<string, number> = { b1: 2, b2: 3, b4: 1 }
  const now = new Date()
  for (const b of bookings.filter((x) => SEED_IDS.has(x.id))) {
    const dates: string[] = []
    for (let ws = startOfWeek(new Date(b.createdAt)); ws <= addDays(startOfWeek(now), 7); ws = addDays(ws, 7)) dates.push(...allOccurrencesInWeek(b, ws))
    const past = dates.filter((d) => slotDate(d, timeOn(b, d)) <= now)
    for (const date of dates) {
      const slot = slotDate(date, timeOn(b, date))
      const amount = Math.round(priceOn(settings, date) / 4)
      const r = hash(`${b.id}${date}`)
      const hours = (slot.getTime() - now.getTime()) / 3600_000
      // Cuántas partes están pagas: todo lo jugado; lo que vence pronto casi todo; lo de más adelante, poco o nada
      let n = hours <= 0 ? 4 : hours <= settings.deadlineHours ? (b.id === 'b3' ? 0 : 2 + Math.floor(r * 3)) : hours <= 96 ? Math.floor(r * 4) : 0
      const whole = r < 0.4 && n === 4 // el titular pagó el turno entero
      const at = new Date(Math.min(now.getTime() - 3600_000 * (1 + r * 5), slot.getTime() - (6 + r * 40) * 3600_000))
      for (let i = 0; i < n; i++) {
        if (hours <= 0 && holes[b.id] === i && past.slice(b.id === 'b2' ? -2 : -1).includes(date)) continue
        const paidAt = new Date(at.getTime() - (whole ? 0 : i * 47 * 60_000)).toISOString()
        payments[`${b.id}|${date}|${i}`] = { paidAt, method: !whole && i === 3 ? 'efectivo' : 'mercadopago', amount, name: b.players[whole ? 0 : i].name, ...(whole ? { batch: paidAt } : {}) }
      }
    }
  }
  return payments
}

/* ───────────── Meses ───────────── */
/** Pagos agrupados: una cuota del mes (varias fechas pagadas juntas) cuenta como un solo pago. */
export function paymentGroups(payments: Record<string, Payment>, settings: Settings) {
  const out = new Map<string, { id: string; bookingId: string; idx: number; dates: string[]; month?: string; p: Payment; amount: number }>()
  for (const [k, p] of Object.entries(payments)) {
    const [bookingId, date, idx] = k.split('|')
    const g = p.month ? `${bookingId}|${p.month}|${idx}|${p.paidAt}` : p.batch ? `${bookingId}|${date}|${p.batch}` : k
    const cur = out.get(g)
    const amount = p.amount ?? Math.round(settings.pricePerSlot / 4)
    if (cur) { cur.dates.push(date); cur.amount += amount }
    else out.set(g, { id: g, bookingId, idx: +idx, dates: [date], month: p.month, p, amount })
  }
  return [...out.values()]
}

export const ymOf = (date: string) => date.slice(0, 7)
export const addMonths = (ym: string, n: number) => {
  const [y, m] = ym.split('-').map(Number)
  const d = new Date(y, m - 1 + n, 1)
  return `${d.getFullYear()}-${`${d.getMonth() + 1}`.padStart(2, '0')}`
}
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
export const monthName = (ym: string) => MONTHS[+ym.slice(5) - 1]
export const monthLabel = (ym: string) => { const n = monthName(ym); return `${n[0].toUpperCase()}${n.slice(1)} ${ym.slice(0, 4)}` }
/** Fechas que se juegan en un mes (sin las suspendidas). */
export function monthDates(b: FixedBooking, ym: string) {
  const out: string[] = []
  let ws = startOfWeek(fromIso(`${ym}-01`))
  for (let k = 0; k < 6; k++, ws = addDays(ws, 7)) out.push(...occurrencesInWeek(b, ws).filter((d) => ymOf(d) === ym))
  return out
}
/** Incluye las suspendidas (para avisar). */
export function monthAllDates(b: FixedBooking, ym: string) {
  const out: string[] = []
  let ws = startOfWeek(fromIso(`${ym}-01`))
  for (let k = 0; k < 6; k++, ws = addDays(ws, 7)) out.push(...allOccurrencesInWeek(b, ws).filter((d) => ymOf(d) === ym))
  return out
}
/** El jugador fijo de un lugar en una fecha (sin mirar bajas ni reemplazos de una fecha). */
export function holderAt(b: FixedBooking, date: string, idx: number): Player | null {
  let p: Player | undefined = b.players[idx]
  while (p?.since && date < p.since) p = p.before
  return p?.name ? p : null
}
type Dues = Pick<State, 'freed' | 'subs' | 'payments' | 'settings'>
/** Fechas del mes que le tocan al lugar i: sin las que dejó libres, las que cubre un reemplazo y las que no tienen jugador. */
export const memberDates = (s: Pick<State, 'freed' | 'subs'>, b: FixedBooking, ym: string, i: number) =>
  monthDates(b, ym).filter((d) => { const k = payKey(b.id, d, i); return !s.freed[k] && !s.subs[k] && !!holderAt(b, d, i) })
export const monthDue = (s: Dues, b: FixedBooking, ym: string, i: number) =>
  memberDates(s, b, ym, i).filter((d) => !s.payments[payKey(b.id, d, i)])
/** Las fechas de un lugar en el mes, separadas por quién las juega de fijo (si alguien se quedó fijo a mitad de mes, son dos). */
export function spotOwners(s: Dues, b: FixedBooking, ym: string, i: number) {
  const out: { who: Player; mine: string[]; due: string[] }[] = []
  for (const d of memberDates(s, b, ym, i)) {
    const who = holderAt(b, d, i)!
    let row = out.find((r) => r.who === who)
    if (!row) out.push((row = { who, mine: [], due: [] }))
    row.mine.push(d)
    if (!s.payments[payKey(b.id, d, i)]) row.due.push(d)
  }
  return out
}
const dueLimit = (b: FixedBooking, first: string, settings: Settings, joined?: number) => {
  const start = slotDate(first, timeOn(b, first)).getTime()
  const limit = start - settings.deadlineHours * 3600_000
  // Quien reservó (o entró) con el plazo ya corrido tiene hasta que empieza el turno
  return joined && joined > limit ? start : limit
}
/** El mes vence antes del primer turno del mes. */
export const monthOverdue = (b: FixedBooking, ym: string, settings: Settings, now = new Date()) => {
  const first = monthDates(b, ym)[0]
  return !!first && dueLimit(b, first, settings, b.createdAt ? +new Date(b.createdAt) : 0) <= now.getTime()
}
export const monthPaidCount = (s: Dues, b: FixedBooking, ym: string) =>
  b.players.filter((_, i) => memberDates(s, b, ym, i).length > 0 && monthDue(s, b, ym, i).length === 0).length

/* ───────────── Turno por turno: un titular responsable ─────────────
 * El turno se cobra entero ($ precio) por fecha. El grupo puede dividirlo en 4 partes, pero para el club
 * responde el titular (el que reservó, lugar 0): lo que falte a la hora límite queda a su nombre. */
export const titular = (b: FixedBooking) => b.players[0]
/** Hora límite para pagar una fecha (si se reservó con el plazo ya corrido, hasta que empieza el turno). */
/** Las reglas que valen para una fecha: las que estaban vigentes 48 h antes de que empiece el turno.
 *  Así un cambio en Ajustes no mueve deudas ni turnos ya liberados, ni sorprende a un turno que ya estaba a tiempo. */
export const RULES_LEAD_H = 48
export function rulesFor(settings: Settings, b: FixedBooking, date: string): Settings {
  const h = settings.rulesHistory
  if (!h?.length) return settings
  const cut = slotDate(date, timeOn(b, date)).getTime() - RULES_LEAD_H * 3600_000
  let r = h[0]
  for (const e of h) if (+new Date(e.at) <= cut) r = e
  return { ...settings, policy: r.policy, deadlineHours: r.deadlineHours }
}
export const turnLimit = (b: FixedBooking, date: string, settings: Settings) => new Date(dueLimit(b, date, rulesFor(settings, b, date), b.createdAt ? +new Date(b.createdAt) : 0))
export const missingParts = (payments: State['payments'], b: FixedBooking, date: string) => [0, 1, 2, 3].filter((i) => !payments[payKey(b.id, date, i)])
export type TurnStatus = 'suspended' | 'confirmed' | 'released' | 'late' | 'open'
type Turns = Pick<State, 'payments' | 'settings' | 'blocks'>
/** Estado de una fecha: suspendida por el club, confirmada (pago completo), liberada (venció sin ningún pago),
 *  con deuda del titular (venció con pago parcial) o todavía a tiempo. */
export function turnStatus(s: Turns, b: FixedBooking, date: string, now = new Date()): TurnStatus {
  if (blockAt(s.blocks, b.courtId, date, timeOn(b, date))) return 'suspended'
  const miss = missingParts(s.payments, b, date).length
  if (!miss) return 'confirmed'
  if (turnLimit(b, date, s.settings) > now) return 'open'
  return miss === 4 && rulesFor(s.settings, b, date).policy === 'release' ? 'released' : 'late'
}
/** Fechas del turno entre dos semanas (incluye suspendidas), en orden. */
export function turnDates(b: FixedBooking, fromWeek: Date, weeks: number) {
  const out: string[] = []
  for (let k = 0, ws = fromWeek; k < weeks; k++, ws = addDays(ws, 7)) out.push(...allOccurrencesInWeek(b, ws))
  return out
}
/** Fechas vencidas con partes sin pagar (deuda del titular), de las últimas 26 semanas. */
export function lateTurns(s: Turns, b: FixedBooking, now = new Date()) {
  const first = b.createdAt ? startOfWeek(new Date(b.createdAt)) : addDays(startOfWeek(now), -35)
  const from = addDays(startOfWeek(now), -182)
  const start = first > from ? first : from
  const weeks = Math.round((startOfWeek(now).getTime() - start.getTime()) / (7 * 86400_000)) + 2
  return turnDates(b, start, weeks).filter((d) => turnStatus(s, b, d, now) === 'late')
}

/* ───────────── Deudas: un solo cálculo para todo el Panel ───────────── */
export type Debt = {
  id: string; name: string; phone: string; i: number; kind: 'turno' | 'suelto' | 'clase'
  bookingId?: string; singleId?: string; classKey?: string; group: string; dates: string[]; parts: number; amount: number
}
/** Todo lo vencido al día de hoy, a nombre de quien responde: el titular de cada turno fijo y quien pidió un turno suelto. */
export function debtsOf(s: State, now = new Date()): Debt[] {
  const out: Debt[] = []
  for (const b of s.bookings) {
    const dates = lateTurns(s, b, now)
    if (!dates.length) continue
    const t = titular(b)
    const parts = dates.reduce((n, d) => n + missingParts(s.payments, b, d).length, 0)
    out.push({ id: b.id, name: t.name, phone: t.phone, i: 0, kind: 'turno', bookingId: b.id, group: b.group, dates, parts, amount: dates.reduce((n, d) => n + missingParts(s.payments, b, d).length * shareOn(s.settings, d), 0) })
  }
  for (const x of s.singles) {
    if (x.payment || slotDate(x.date, x.time) > now) continue
    out.push({ id: x.id, name: x.name, phone: x.phone, i: 0, kind: 'suelto', singleId: x.id, group: 'Turno suelto', dates: [x.date], parts: 4, amount: x.price })
  }
  for (const [key, list] of Object.entries(s.signups ?? {})) {
    const [classId, date] = key.split('|'); const k = classById(classId)
    if (!k || slotDate(date, k.time) > now || blockAt(s.blocks, k.courtId, date, k.time)) continue
    list.forEach((p, i) => { if (!p.payment) out.push({ id: `${key}|${i}`, name: p.name, phone: p.phone, i: 0, kind: 'clase', classKey: key, group: `Clase de ${k.level.toLowerCase()}`, dates: [date], parts: 1, amount: classPriceOn(s.settings, date) }) })
  }
  return out
}
export const debtText = (d: Debt) =>
  d.kind === 'suelto' ? `turno suelto del ${fmtDay(d.dates[0])}`
    : d.kind === 'clase' ? `clase del ${fmtDay(d.dates[0])}`
    : d.dates.length === 1 ? `turno del ${fmtDay(d.dates[0])}, ${d.parts === 4 ? 'sin pagar' : d.parts === 1 ? 'falta 1 parte' : `faltan ${d.parts} partes`}`
    : `${d.dates.length} turnos con partes sin pagar`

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
/** Horario del turno un día de la semana, o una fecha. */
export const timeOfDay = (b: FixedBooking, wd: number) => b.times?.[wd] ?? b.time
export const timeOn = (b: FixedBooking, date: string) => timeOfDay(b, fromIso(date).getDay())
/** "lun y jue 20:00" o, si cambian, "lun 20:00 y jue 18:30". */
export const scheduleText = (b: FixedBooking) => {
  const ds = WEEK_ORDER.filter((d) => b.weekdays.includes(d))
  const same = ds.every((d) => timeOfDay(b, d) === timeOfDay(b, ds[0]))
  const join = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} y ${xs.at(-1)}` : xs[0] ?? '')
  return same ? `${join(ds.map((d) => WEEKDAYS[d].toLowerCase()))} ${timeOfDay(b, ds[0])}` : join(ds.map((d) => `${WEEKDAYS[d].toLowerCase()} ${timeOfDay(b, d)}`))
}
export const courtDays = (b: FixedBooking) => WEEK_ORDER.filter((d) => b.weekdays.includes(d)).map((d) => WEEKDAYS[d].toLowerCase()).join(' y ')
export const courtLabel = (b: FixedBooking) =>
  `${COURTS.find((c) => c.id === b.courtId)?.name ?? ''}, ${scheduleText(b)}`

/** Ejemplo: en el próximo turno de "Los del Lunes", Nico se bajó y hay una vacante. */
function demoFreed(b: FixedBooking, payments: State['payments']): State['freed'] {
  const now = new Date()
  for (const k of [0, 1]) for (const date of occurrencesInWeek(b, addDays(startOfWeek(now), k * 7))) {
    if (slotDate(date, timeOn(b, date)) > now) {
      const key = payKey(b.id, date, 2)
      delete payments[key]
      return { [key]: true }
    }
  }
  return {}
}

/** Fechas del turno en una semana. Un turno nuevo empieza el día que se reservó: no hay deudas de antes. */
export function occurrencesInWeek(b: FixedBooking, weekStart: Date) {
  return allOccurrencesInWeek(b, weekStart).filter((d) => !blockAt(state?.blocks ?? [], b.courtId, d, timeOn(b, d)))
}
/** Incluye las fechas suspendidas por un bloqueo (para avisar en Pagar). */
export function allOccurrencesInWeek(b: FixedBooking, weekStart: Date) {
  const from = b.createdAt ? new Date(b.createdAt).getTime() : 0
  return WEEK_ORDER.filter((wd) => b.weekdays.includes(wd)).map((wd) => iso(addDays(weekStart, (wd + 6) % 7))).filter((d) => slotDate(d, timeOn(b, d)).getTime() >= from)
}
export const blockAt = (blocks: Block[], courtId: string, date: string, time: string) =>
  blocks.find((x) => x.date === date && x.courtIds.includes(courtId) && x.times.includes(time))
export const singleAt = (singles: Single[], courtId: string, date: string, time: string) =>
  singles.find((x) => x.date === date && x.courtId === courtId && x.time === time)
/** Turno fijo que juega esa fecha (respeta desde cuándo existe el turno). */
export const fixedAt = (bookings: FixedBooking[], courtId: string, date: string, time: string) =>
  bookings.find((b) => b.courtId === courtId && b.weekdays.includes(fromIso(date).getDay()) && timeOn(b, date) === time && (!b.createdAt || slotDate(date, time) >= new Date(b.createdAt)) && !(state && turnStatus(state, b, date) === 'released'))
/** Qué hay en una cancha, una fecha y un horario. */
export function slotAt(s: Pick<State, 'bookings' | 'singles' | 'blocks'>, courtId: string, date: string, time: string) {
  const bl = blockAt(s.blocks, courtId, date, time)
  if (bl) return { kind: 'block' as const, block: bl }
  const b = fixedAt(s.bookings, courtId, date, time)
  if (b) return { kind: 'fixed' as const, booking: b }
  const x = singleAt(s.singles, courtId, date, time)
  if (x) return { kind: 'single' as const, single: x }
  const k = classAt(courtId, date, time)
  if (k) return { kind: 'class' as const, klass: k }
  return null
}

/** Anotados de ejemplo: las clases que ya pasaron, casi llenas y pagas; las que vienen, a medio llenar. */
function demoSignups(): State['signups'] {
  const out: State['signups'] = {}
  const now = new Date()
  for (let w = -2; w <= 1; w++) {
    const ws = addDays(startOfWeek(now), w * 7)
    for (const k of CLASSES) {
      const date = iso(addDays(ws, (k.weekday + 6) % 7))
      const slot = slotDate(date, k.time)
      const past = slot <= now
      const r = hash(`${k.id}${date}`)
      const n = past ? 3 + (r < 0.5 ? 1 : 0) : Math.floor(r * 4)
      const list: Signup[] = []
      for (let i = 0; i < n; i++) {
        const name = NAMES[(Math.floor(hash(`c${k.id}${date}`) * NAMES.length) + i * 4) % NAMES.length]
        const at = new Date(Math.min(now.getTime() - 3600_000 * (i + 1), slot.getTime() - (8 + i * 11) * 3600_000))
        // Lo ya jugado está pago salvo un caso; lo que viene, la mitad pagó al anotarse
        const paid = past ? !(w === -1 && k.id === 'k2' && i === 0) : hash(`p${k.id}${date}${i}`) < 0.55
        list.push({ name, phone: '', at: at.toISOString(), ...(paid ? { payment: { paidAt: at.toISOString(), method: hash(`m${k.id}${date}${i}`) < 0.4 ? 'efectivo' : 'mercadopago', amount: 15000, name } } : {}) })
      }
      if (list.length) out[classKey(k.id, date)] = list
    }
  }
  return out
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
      if (fixedAt(bookings, c.id, date, t) || blockAt(blocks, c.id, date, t) || classAt(c.id, date, t)) continue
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
const KEY = 'nexo46-demo-v11' // R2-QA-5 · v11: Los del Lunes juega solo los lunes
let state: State // se carga al final del módulo, cuando ya existen todas las funciones
const subs = new Set<() => void>()
/** Los turnos sueltos de ejemplo que ya se jugaron quedan cobrados en recepción (los cargados a mano no se tocan). */
function settle(s: State): State {
  const now = startOfWeek() // solo semanas anteriores: lo de esta semana que no se cobró sigue siendo deuda
  return { ...s, singles: s.singles.map((x) => {
    const slot = slotDate(x.date, x.time)
    return x.id.startsWith('ds') && !x.payment && slot <= now ? { ...x, payment: { paidAt: new Date(slot.getTime() - 20 * 60_000).toISOString(), method: 'efectivo' as const, amount: x.price, name: x.name } } : x
  }) }
}
function load(): State {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const s = JSON.parse(raw) as State
      const ok = s && Array.isArray(s.bookings) && s.payments && typeof s.payments === 'object' && s.settings && typeof s.settings.pricePerSlot === 'number'
      const sane = ok && s.settings.policy in POLICIES && Number.isFinite(s.settings.deadlineHours) && s.bookings.every((b) => Array.isArray(b.players) && b.players.length === 4 && Array.isArray(b.weekdays))
      if (sane && s.subs && s.freed && Array.isArray(s.log) && Array.isArray(s.singles) && Array.isArray(s.blocks) && Array.isArray(s.closes) && s.bookings.every((b) => b.code)) {
        if (!s.signups || typeof s.signups !== 'object') s.signups = demoSignups()
        // Si cambió la semana, se regeneran los pagos de ejemplo (los pagos reales de la demo se conservan)
        const wk = iso(startOfWeek())
        if (s.seededWeek !== wk) {
          // Turnos sueltos de ejemplo nuevos para la semana; los cargados en la demo se conservan
          const singles = [...demoSingles(s.bookings, s.blocks, s.settings), ...s.singles.filter((x) => !x.id.startsWith('ds'))]
          // Pagos de ejemplo solo de semanas que todavía no se habían generado: lo ya mostrado no cambia solo
          const cur = ymOf(iso(new Date()))
          const edge = s.seededWeek ? iso(addDays(fromIso(s.seededWeek), 14)) : '9999'
          const fresh = Object.fromEntries(Object.entries(demoPayments(s.bookings, s.settings)).filter(([k]) => k.split('|')[1] >= edge))
          return settle({ ...s, payments: { ...fresh, ...s.payments }, singles, seededWeek: wk, seededMonth: cur })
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
  // R1-QA-7 · También clases, profes y lista de espera (la lista se lee al dibujar: alcanza con avisar)
  if (e.key === CLS_KEY || e.key === PROF_KEY) {
    const arr: (ClassSlot | Coach)[] = e.key === CLS_KEY ? CLASSES : COACHES
    try { const v = JSON.parse(e.newValue || 'null'); arr.splice(0, arr.length, ...(Array.isArray(v) ? v : e.key === CLS_KEY ? DEFAULT_CLASSES.map((k) => ({ ...k })) : DEFAULT_COACHES.map((c) => ({ ...c })))) } catch {}
    state = { ...state }; subs.forEach((f) => f()); return
  }
  if (e.key === WAIT) { state = { ...state }; subs.forEach((f) => f()); return }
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
  /** R1-QA-9 · `startAt`: si la primera fecha ya la ocupa un turno suelto, el fijo arranca después (la semana siguiente). */
  addBooking(b: Omit<FixedBooking, 'id' | 'createdAt' | 'code'>, startAt?: string) {
    const nb = { ...b, id: `b${Date.now()}`, createdAt: startAt ?? new Date().toISOString(), code: newCode(state.bookings) }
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
  /** Un grupo que llega adentro de un link (se reservó en otro celular): se suma si no está. Solo datos del turno, sin teléfonos. */
  importBooking(b: FixedBooking) {
    if (state.bookings.some((x) => x.code === b.code)) return
    set({ ...state, bookings: [...state.bookings, b] })
  },
  /** Paga todas las fechas del mes que le tocan al jugador, en un solo pago. */
  payMonth(bookingId: string, ym: string, idx: number, method: Payment['method'] = 'mercadopago', only?: string[]) {
    const b = state.bookings.find((x) => x.id === bookingId)
    if (!b) return
    const dates = monthDue(state, b, ym, idx).filter((d) => !only || only.includes(d))
    if (!dates.length) return
    const paidAt = new Date().toISOString()
    const name = (playerAt(state, b, dates[0], idx) ?? b.players[idx]).name
    const add = Object.fromEntries(dates.map((d) => [payKey(b.id, d, idx), { paidAt, method, amount: shareOn(state.settings, d), name, month: ym }]))
    set({ ...state, payments: { ...state.payments, ...add } })
  },
  /** Paga una o varias partes de una fecha en un solo pago (el turno entero, lo que falta, o mi parte). */
  payParts(bookingId: string, date: string, idxs: number[], method: Payment['method'] = 'mercadopago', name?: string) {
    const b = state.bookings.find((x) => x.id === bookingId)
    const left = idxs.filter((i) => !state.payments[payKey(bookingId, date, i)])
    if (!b || !left.length) return
    const paidAt = new Date().toISOString()
    const who = name || (left.length === 1 ? playerAt(state, b, date, left[0])?.name : '') || titular(b).name
    const add = Object.fromEntries(left.map((i) => [payKey(bookingId, date, i), { paidAt, method, amount: shareOn(state.settings, date), name: who, ...(left.length > 1 ? { batch: paidAt } : {}) }]))
    // R2-QA-3 · Un lugar liberado ("No voy") que se paga deja de estar libre
    const freed = { ...state.freed }; for (const i of left) delete freed[payKey(bookingId, date, i)]
    set({ ...state, payments: { ...state.payments, ...add }, freed })
  },
  /** Anotarse a una clase (si hay cupo). Con `method`, paga en el momento. Devuelve la marca de la inscripción, o false si ya no hay lugar. */
  signUp(classId: string, date: string, who: { name: string; phone: string }, method?: Payment['method']) {
    const k = CLASSES.find((c) => c.id === classId)
    const key = classKey(classId, date)
    const list = state.signups[key] ?? []
    // R2-clases · CB-2/CB-4: no se anota si la clase ya empezó ni si ese WhatsApp ya tiene lugar (el motivo lo da classJoinIssue)
    if (!k || classJoinIssue(classId, date, who.phone)) return false
    const at = new Date().toISOString()
    const p: Signup = { ...who, at, ...(method ? { payment: { paidAt: at, method, amount: classPriceOn(state.settings, date), name: who.name } } : {}) }
    set({ ...state, signups: { ...state.signups, [key]: [...list, p] }, log: addLog({ kind: 'reserva', date, text: `${who.name} se anotó a la clase de ${k.level.toLowerCase()} del ${fmtDay(date)} ${k.time}` }) })
    leaveWaitlist(key, who.phone) // R2-clases · CB-3: si estaba esperando, ya tiene el lugar
    return at
  },
  payClass(key: string, idx: number, method: Payment['method'] = 'mercadopago') {
    const list = state.signups[key]
    if (!list?.[idx] || list[idx].payment) return
    const p = list[idx]
    const next = list.map((x, i) => (i === idx ? { ...x, payment: { paidAt: new Date().toISOString(), method, amount: classPriceOn(state.settings, key.split('|')[1]), name: p.name } } : x))
    set({ ...state, signups: { ...state.signups, [key]: next } })
  },
  /** Darse de baja de una clase que todavía no empezó (libera el cupo). */
  leaveClass(key: string, idx: number) {
    const list = state.signups[key]
    if (!list?.[idx]) return
    const [classId, date] = key.split('|'); const k = CLASSES.find((c) => c.id === classId)
    const who = list[idx], pay = who.payment
    // R2-clases · CB-1: si había pagado, el pago no se borra: pasa a `${key}|baja` (sigue en caja e ingresos) y el registro avisa que queda a resolver
    const gone = pay ? { [leftKey(key)]: [...(state.signups[leftKey(key)] ?? []), who] } : {}
    const extra = pay ? ` con ${money(pay.amount ?? classPrice(state.settings))} pagado (${pay.method === 'efectivo' ? 'efectivo' : 'Mercado Pago'}): queda a resolver en el club` : ''
    set({ ...state, signups: { ...state.signups, [key]: list.filter((_, i) => i !== idx), ...gone }, log: addLog({ kind: 'baja', date, text: `${who.name} se bajó de la clase${k ? ` de ${k.level.toLowerCase()}` : ''} del ${fmtDay(date)}${extra}` }) })
  },
  /** Cobra una deuda del Panel (lo que le falta a un titular, o un turno suelto). */
  collect(d: Debt, method: Payment['method'] = 'efectivo') {
    if (d.kind === 'suelto') return actions.paySingle(d.singleId!, method)
    if (d.kind === 'clase') return actions.payClass(d.classKey!, +d.id.split('|')[2], method)
    for (const date of d.dates) actions.payParts(d.bookingId!, date, missingParts(state.payments, state.bookings.find((x) => x.id === d.bookingId)!, date), method, d.name)
  },
  settings(patch: Partial<Settings>) {
    let log = state.log
    for (const [field, value] of Object.entries(patch) as [keyof Settings, never][]) {
      if (field === 'priceHistory' || field === 'rulesHistory' || field === 'classPriceHistory') continue
      const before = state.settings[field]
      if (before === value) continue
      // Mientras se escribe el precio se actualiza el mismo registro (no uno por tecla)
      const last = log.at(-1)
      const merge = last?.kind === 'ajuste' && last.field === field && Date.now() - +new Date(last.at) < 15_000
      const from = merge ? last!.text.split(': ')[1].split(' → ')[0] : settingText(field, before)
      const entry = { id: merge ? last!.id : `l${Date.now()}${field}`, at: new Date().toISOString(), kind: 'ajuste' as const, field, text: `${SETTING_NAMES[field]}: ${from} → ${settingText(field, value)}` }
      // Si con los cambios seguidos se volvió al valor de antes, no queda un renglón "X → X"
      log = merge ? (from === settingText(field, value) ? log.slice(0, -1) : [...log.slice(0, -1), entry]) : [...log, entry]
    }
    const next = { ...state.settings, ...patch }
    if (patch.pricePerSlot !== undefined && patch.pricePerSlot !== state.settings.pricePerSlot) {
      // El precio nuevo rige desde dentro de 3 días: lo que ya está en marcha (y lo ya jugado) no cambia
      const since = iso(addDays(new Date(), 3))
      const hist = state.settings.priceHistory?.length ? state.settings.priceHistory : [{ since: '2000-01-01', price: state.settings.pricePerSlot }]
      next.priceHistory = [...hist.filter((e) => e.since < since), { since, price: patch.pricePerSlot }]
    }
    if (patch.classPrice !== undefined && patch.classPrice !== classPrice(state.settings)) {
      // R1-QA-4 · Igual que el turno: el precio nuevo de la clase rige desde dentro de 3 días; lo anterior no se recalcula
      const since = iso(addDays(new Date(), 3))
      const hist = state.settings.classPriceHistory?.length ? state.settings.classPriceHistory : [{ since: '2000-01-01', price: classPrice(state.settings) }]
      next.classPriceHistory = [...hist.filter((e) => e.since < since), { since, price: patch.classPrice }]
    }
    if ((patch.policy && patch.policy !== state.settings.policy) || (patch.deadlineHours !== undefined && patch.deadlineHours !== state.settings.deadlineHours)) {
      const hist = state.settings.rulesHistory?.length ? state.settings.rulesHistory : [{ at: '2000-01-01T00:00:00.000Z', policy: state.settings.policy, deadlineHours: state.settings.deadlineHours }]
      next.rulesHistory = [...hist, { at: new Date().toISOString(), policy: next.policy, deadlineHours: next.deadlineHours }]
    }
    set({ ...state, settings: next, log })
  },
  reset() {
    // La demo vuelve también a las clases y profes de ejemplo
    CLASSES.splice(0, CLASSES.length, ...DEFAULT_CLASSES.map((k) => ({ ...k })))
    COACHES.splice(0, COACHES.length, ...DEFAULT_COACHES.map((c) => ({ ...c })))
    try { localStorage.removeItem(CLS_KEY); localStorage.removeItem(PROF_KEY) } catch {}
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

const SETTING_NAMES: Record<'pricePerSlot' | 'policy' | 'deadlineHours' | 'classPrice', string> = { classPrice: 'Precio de la clase', pricePerSlot: 'Precio del turno', policy: 'Si no pagan', deadlineHours: 'Plazo para pagar' }
const settingText = (f: keyof Settings, v: unknown) =>
  f === 'pricePerSlot' || f === 'classPrice' ? money(v as number) : f === 'policy' ? POLICIES[v as UnpaidPolicy].title.toLowerCase() : `${v} h antes`
function addLog(e: Omit<LogEntry, 'id' | 'at'>): LogEntry[] {
  return [...state.log, { ...e, id: `l${Date.now()}${Math.random().toString(36).slice(2, 6)}`, at: new Date().toISOString() }]
}

/** ¿Hay un turno fijo que ocupa esta cancha/día/hora? */
export function slotOwner(bookings: FixedBooking[], courtId: string, weekday: number, time: string) {
  return bookings.find((b) => b.courtId === courtId && b.weekdays.includes(weekday) && timeOfDay(b, weekday) === time)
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
export const myCodes = (): string[] => { try { const v = JSON.parse(localStorage.getItem(MINE) || '[]'); return Array.isArray(v) ? v.filter((c): c is string => typeof c === 'string') : [] } catch { return [] } } // QA2-jugador · clave rota: se ignora
export const rememberCode = (code: string) => {
  try { localStorage.setItem(MINE, JSON.stringify([code, ...myCodes().filter((c) => c !== code)].slice(0, 5))) } catch {}
}

/** Quién ocupa un lugar en una fecha: el reemplazo, nadie (lo liberó el titular) o el titular. */
export function playerAt(s: Pick<State, 'subs' | 'freed'>, b: FixedBooking, date: string, idx: number): Player | null {
  const k = payKey(b.id, date, idx)
  return s.subs[k] ?? (s.freed[k] ? null : holderAt(b, date, idx))
}
export const isSub = (s: Pick<State, 'subs'>, b: FixedBooking, date: string, idx: number) => !!s.subs[payKey(b.id, date, idx)]

/** Vacantes: lugares que alguien liberó ("me bajo") en las próximas 2 semanas. Es lo que ve quien entra con el código. */
export function openSpots(s: State, b: FixedBooking, now = new Date()) {
  const out: { date: string; spots: { idx: number; left: Player }[]; paid: boolean[] }[] = []
  for (const k of [0, 1]) {
    for (const date of occurrencesInWeek(b, addDays(startOfWeek(now), k * 7))) {
      if (slotDate(date, timeOn(b, date)) <= now) continue
      const paid = b.players.map((_, i) => !!s.payments[payKey(b.id, date, i)])
      const spots = paid.flatMap((p, idx) => (p || playerAt(s, b, date, idx) ? [] : [{ idx, left: b.players[idx] }]))
      if (spots.length) out.push({ date, spots, paid })
    }
  }
  return out
}

// Cargar el estado recién acá: seed() usa funciones definidas más arriba
state = load()


/* ───────────── Grupo adentro del link ─────────────
 * La demo guarda los datos en cada celular. Para que el link de WhatsApp abra el grupo en otro
 * teléfono, el link lleva el turno (cancha, días, horarios y nombres; nunca teléfonos ni pagos). */
const b64 = {
  enc: (t: string) => btoa(String.fromCharCode(...new TextEncoder().encode(t))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''),
  dec: (t: string) => new TextDecoder().decode(Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))),
}
export const packGroup = (b: FixedBooking) =>
  b64.enc(JSON.stringify([b.group, b.courtId, b.weekdays, b.time, b.times ?? 0, b.players.map((p) => p.name), b.createdAt]))
export function unpackGroup(code: string, packed: string): FixedBooking | null {
  try {
    const [group, courtId, weekdays, time, times, names, createdAt] = JSON.parse(b64.dec(packed))
    const okTime = (t: unknown) => typeof t === 'string' && TIMES.includes(t)
    const okDay = (d: unknown) => Number.isInteger(d) && (d as number) >= 0 && (d as number) <= 6
    if (!/^[A-Z0-9]{6}$/.test(code) || typeof group !== 'string' || !COURTS.some((c) => c.id === courtId)) return null
    if (!Array.isArray(weekdays) || !weekdays.length || weekdays.length > 7 || !weekdays.every(okDay) || !okTime(time)) return null
    if (!Array.isArray(names) || names.length !== 4 || !names.every((n) => typeof n === 'string')) return null
    const own: Record<number, string> = {}
    if (times && typeof times === 'object') for (const [d, t] of Object.entries(times)) if (okDay(+d) && okTime(t)) own[+d] = t as string
    const at = typeof createdAt === 'string' && !Number.isNaN(+new Date(createdAt)) ? createdAt : new Date().toISOString()
    return {
      id: `b${code}`, code, courtId, weekdays, time, ...(Object.keys(own).length ? { times: own } : {}), group: group.slice(0, 40),
      players: names.map((n: string) => ({ name: n.slice(0, 30), phone: '' })), createdAt: at,
    }
  } catch { return null }
}

/** MJ1-reservar · Primera fecha de un turno fijo recién reservado y hasta cuándo se paga (para la confirmación). */
export function firstTurnOf(b: FixedBooking, settings: Settings, now = new Date()) {
  // QA2-jugador-3 · Las fechas que el club suspendió (bloqueo del Panel) no cuentan como primer turno: se saltean y se informan
  const blocks = Array.isArray(state?.blocks) ? state.blocks : []
  const skipped: { date: string; reason: string; single?: true }[] = []
  const singles = Array.isArray(state?.singles) ? state.singles : []
  for (let w = 0; w < 8; w++) for (const d of turnDates(b, addDays(startOfWeek(now), 7 * w), 1)) {
    if (slotDate(d, timeOn(b, d)).getTime() <= now.getTime()) continue
    const bl = blockAt(blocks, b.courtId, d, timeOn(b, d))
    if (bl) { skipped.push({ date: d, reason: bl.reason }); continue }
    // R1-QA-9 · Un turno suelto ya vendido ocupa solo su fecha: el fijo arranca la semana siguiente
    if (singleAt(singles, b.courtId, d, timeOn(b, d))) { skipped.push({ date: d, reason: 'turno suelto', single: true }); continue }
    return { date: d, time: timeOn(b, d), limit: turnLimit(b, d, settings), skipped }
  }
  return null
}
/** MJ1-reservar · Fecha y hora cortas para textos: "Lun 15/12 20:00". */
export const fmtWhen = (d: Date) => `${fmtDay(iso(d))} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`


/* ───────────── MJ1-clases · Lista de espera de clases ─────────────
 * Si una clase está completa, la persona deja nombre y WhatsApp para que el club le avise si se libera un lugar.
 * Va en su propia clave de localStorage (no cambia la forma del estado ni los datos de demo). */
export type WaitEntry = { name: string; phone: string; at: string }
const WAIT = 'nexo46-espera'
const readWait = (): Record<string, WaitEntry[]> => { try { return JSON.parse(localStorage.getItem(WAIT) || '{}') || {} } catch { return {} } }
/** Quiénes esperan un lugar en una clase (clave de classKey). */
export const waitlistFor = (key: string): WaitEntry[] => readWait()[key] ?? []
/** Sumarse a la lista de espera de una clase. Si ese WhatsApp ya estaba, no lo repite. Devuelve el puesto (1, 2, …). */
export function joinWaitlist(key: string, who: { name: string; phone: string }): number {
  const all = readWait()
  const list = all[key] ?? []
  const i = list.findIndex((w) => w.phone === who.phone)
  if (i >= 0) return i + 1
  const next = [...list, { ...who, at: new Date().toISOString() }]
  try { localStorage.setItem(WAIT, JSON.stringify({ ...all, [key]: next })) } catch {}
  return next.length
}
/** Salir de la lista de espera de una clase. */
export function leaveWaitlist(key: string, phone: string) {
  const all = readWait()
  const list = (all[key] ?? []).filter((w) => w.phone !== phone)
  try { localStorage.setItem(WAIT, JSON.stringify({ ...all, [key]: list })) } catch {}
}

/* ───────── MJ1-pagar · Código pegado o mal escrito ─────────
 * Lo que la persona escribe o pega en "Código del grupo": el código solo ("k7p 2qm"), el link de WhatsApp o el mensaje
 * entero. Si trae el link con el grupo adentro, lo suma a este celular (igual que abrir el link). */
export function codeFromText(raw: string): string {
  const link = raw.match(/#(?:pay|join)-([A-Za-z0-9]{6})(?:~([\w-]+))?/)
  if (link) {
    const code = cleanCode(link[1])
    if (link[2]) { const b = unpackGroup(code, link[2]); if (b) actions.importBooking(b) }
    return code
  }
  const said = raw.match(/c[oó]digo[^A-Za-z0-9]{0,20}([A-Za-z0-9]{3})[\s-]?([A-Za-z0-9]{3})(?![A-Za-z0-9])/i)
  if (said) return cleanCode(said[1] + said[2])
  return cleanCode(raw)
}
/** Letras y números que los códigos nunca usan (se confunden entre sí): O 0 I 1 L. */
export const badCodeChars = (code: string) => [...new Set(code.replace(new RegExp(`[${CODE_CHARS}]`, 'g'), '').split(''))].filter(Boolean)
/** MJ1-pagar · Los grupos de este celular en este momento (justo después de sumar uno desde un link pegado). */
export const bookingsNow = () => state.bookings

/* ───────── MJ3-listas · Grupos desde el Panel: cambiar de titular y dar de baja el turno fijo ───────── */
/** Pasa el turno a otro jugador del grupo como titular (responde por la deuda desde ahora). */
export function changeTitular(bookingId: string, idx: number) {
  const b = state.bookings.find((x) => x.id === bookingId)
  if (!b || idx <= 0 || !b.players[idx]?.name) return
  const players = [...b.players]; [players[0], players[idx]] = [players[idx], players[0]]
  set({ ...state, bookings: state.bookings.map((x) => (x.id === bookingId ? { ...x, players } : x)), log: addLog({ kind: 'ajuste', bookingId, text: `${b.group}: el titular pasa de ${b.players[0].name} a ${b.players[idx].name}` }) })
}
/** Da de baja un turno fijo: libera el horario desde hoy. Los pagos de fechas que vienen se borran (se devuelven en el club);
 *  lo ya jugado queda en Movimientos. Si `collectDebt`, antes cobra en efectivo lo que debe el titular. */
export function cancelBooking(bookingId: string, collectDebt: boolean) {
  const b = state.bookings.find((x) => x.id === bookingId)
  if (!b) return
  if (collectDebt) for (const d of debtsOf(state).filter((d) => d.bookingId === bookingId)) actions.collect(d, 'efectivo')
  const today = iso(new Date())
  const keep = (k: string) => !k.startsWith(`${bookingId}|`) || k.split('|')[1] < today
  const payments = Object.fromEntries(Object.entries(state.payments).filter(([k]) => keep(k)))
  const subsNext = Object.fromEntries(Object.entries(state.subs).filter(([k]) => keep(k)))
  const freed = Object.fromEntries(Object.entries(state.freed).filter(([k]) => keep(k))) as State['freed']
  try { localStorage.setItem(GONE, JSON.stringify([...goneBookings().filter((x) => x.id !== b.id), b])) } catch {}
  set({ ...state, bookings: state.bookings.filter((x) => x.id !== bookingId), payments, subs: subsNext, freed, log: addLog({ kind: 'baja', text: `Baja del turno fijo de ${b.group} (${courtLabel(b)}), titular ${b.players[0].name}${collectDebt ? ', con la deuda cobrada en efectivo' : ''}` }) })
}
const GONE = 'nexo46-bajas'
/** Turnos fijos dados de baja (para que sus pagos viejos sigan apareciendo en Movimientos con el nombre del grupo). */
export const goneBookings = (): FixedBooking[] => { try { return JSON.parse(localStorage.getItem(GONE) || '[]') || [] } catch { return [] } }

/* ───────────── Reportes semanal y mensual (Panel · Reportes) ───────────── */
export type ReportKind = 'semana' | 'mes'
export type ReportDay = { date: string; cash: number; mp: number; count: number }
export type Report = {
  kind: ReportKind; from: string; to: string; cutoff: string
  cash: number; mp: number; total: number; expected: number; collectedOfExpected: number
  fixed: { total: number; played: number; full: number; released: number; suspended: number; late: number; open: number }
  singles: { count: number; paid: number; amount: number }
  classes: { sessions: number; students: number; paid: number; amount: number }
  courts: { id: string; name: string; used: number; slots: number }[]
  debts: Debt[]; debtTotal: number
  days: ReportDay[]
  /** ADMIN-4 · lo mismo que la franja del Panel (turnos fijos y sueltos) y, aparte, las clases */
  turns: { expected: number; collected: number }; classesExpected: number
}
/** Rango de fechas (ISO) de una semana (lunes a domingo) o de un mes. */
export function reportRange(kind: ReportKind, anchor: string) {
  if (kind === 'semana') { const ws = startOfWeek(fromIso(anchor)); return { from: iso(ws), to: iso(addDays(ws, 6)) } }
  const ym = anchor.slice(0, 7); const [y, m] = ym.split('-').map(Number)
  return { from: `${ym}-01`, to: iso(new Date(y, m, 0)) }
}
/** Todo lo del período con los datos guardados: cobros (por día de cobro), turnos, clases, ocupación y deuda al cierre. */
export function buildReport(s: State, kind: ReportKind, anchor: string, now = new Date()): Report {
  const { from, to } = reportRange(kind, anchor)
  const inR = (d: string) => d >= from && d <= to
  const endDay = fromIso(to); endDay.setHours(23, 59, 59, 999)
  const cutoff = endDay < now ? endDay : now
  const dayMap = new Map<string, ReportDay>()
  for (let d = fromIso(from); iso(d) <= to; d = addDays(d, 1)) dayMap.set(iso(d), { date: iso(d), cash: 0, mp: 0, count: 0 })
  const addPay = (p: Payment | undefined, amount: number) => {
    if (!p) return
    const day = dayMap.get(iso(new Date(p.paidAt))); if (!day) return
    if (p.method === 'efectivo') day.cash += amount; else day.mp += amount
    day.count++
  }
  let expected = 0, collectedOfExpected = 0, classesExpected = 0
  const fixed = { total: 0, played: 0, full: 0, released: 0, suspended: 0, late: 0, open: 0 }
  const used: Record<string, number> = {}
  const weeks = Math.ceil((fromIso(to).getTime() - startOfWeek(fromIso(from)).getTime()) / (7 * 86400_000)) + 1
  for (const b of s.bookings) {
    for (const d of turnDates(b, startOfWeek(fromIso(from)), weeks)) {
      if (!inR(d)) continue
      fixed.total++
      const st = turnStatus(s, b, d, cutoff)
      if (st === 'suspended') { fixed.suspended++; continue }
      if (st === 'released') { fixed.released++; continue }
      if (st === 'confirmed') fixed.full++; else if (st === 'late') fixed.late++; else fixed.open++
      if (slotDate(d, timeOn(b, d)) <= cutoff) fixed.played++
      used[b.courtId] = (used[b.courtId] ?? 0) + 1
      expected += priceOn(s.settings, d)
      for (let i = 0; i < 4; i++) { const p = s.payments[payKey(b.id, d, i)]; if (p) collectedOfExpected += paidAmount(p, s.settings) }
    }
  }
  // Pagos de turnos fijos por día de cobro (aunque el turno sea de otro período)
  for (const p of Object.values(s.payments)) addPay(p, paidAmount(p, s.settings))
  const singles = { count: 0, paid: 0, amount: 0 }
  for (const x of s.singles) {
    addPay(x.payment, x.payment?.amount ?? x.price)
    if (!inR(x.date)) continue
    singles.count++; used[x.courtId] = (used[x.courtId] ?? 0) + 1; expected += x.price
    if (x.payment) { singles.paid++; singles.amount += x.payment.amount ?? x.price; collectedOfExpected += x.payment.amount ?? x.price }
  }
  const classes = { sessions: 0, students: 0, paid: 0, amount: 0 }
  for (const [key, list] of Object.entries(s.signups ?? {})) {
    const date = key.split('|')[1]
    const cp = classPriceOn(s.settings, date)
    for (const p of list) addPay(p.payment, p.payment?.amount ?? cp)
    if (!inR(date) || key.endsWith('|baja')) continue // quien se bajó con pago: la plata cuenta en caja, pero no es alumno
    classes.students += list.length; expected += list.length * cp; classesExpected += list.length * cp
    for (const p of list) if (p.payment) { classes.paid++; classes.amount += p.payment.amount ?? cp; collectedOfExpected += p.payment.amount ?? cp }
  }
  for (let d = fromIso(from); iso(d) <= to; d = addDays(d, 1)) for (const k of CLASSES) if (k.weekday === d.getDay() && !blockAt(s.blocks, k.courtId, iso(d), k.time)) {
    classes.sessions++; used[k.courtId] = (used[k.courtId] ?? 0) + 1
  }
  const nDays = dayMap.size
  const courts = COURTS.map((c) => ({ id: c.id, name: c.name, used: used[c.id] ?? 0, slots: nDays * TIMES.length }))
  const days = [...dayMap.values()]
  const cash = days.reduce((n, d) => n + d.cash, 0), mp = days.reduce((n, d) => n + d.mp, 0)
  const debts = debtsOf(s, cutoff)
  return { kind, from, to, cutoff: cutoff.toISOString(), cash, mp, total: cash + mp, expected, collectedOfExpected, fixed, singles, classes, courts, debts, debtTotal: debts.reduce((n, d) => n + d.amount, 0), days,
    turns: { expected: expected - classesExpected, collected: collectedOfExpected - classes.amount }, classesExpected }
}

/* ───────── QA2-jugador · Código con caracteres de más ───────── */
/** Si lo escrito o pegado es un código suelto (sin link ni "código: …") con más de 6 letras y números, devuelve cuántos sobran.
 *  Así se avisa en vez de cortar en silencio (un código mal copiado podría llevar a otro grupo). */
export function codeExtra(raw: string): number {
  if (/#(?:pay|join)-[A-Za-z0-9]{6}/.test(raw) || /c[oó]digo[^A-Za-z0-9]{0,20}[A-Za-z0-9]{3}[\s-]?[A-Za-z0-9]{3}(?![A-Za-z0-9])/i.test(raw)) return 0
  return Math.max(0, raw.replace(/[^A-Za-z0-9]/g, '').length - 6)
}

/* ───────── R2-clases · Reglas para anotarse y bajas con pago ───────── */
/** Por qué no se puede anotar alguien a una clase: ya empezó, ese WhatsApp ya tiene lugar, o está completa. null si puede. */
export function classJoinIssue(classId: string, date: string, phone: string): 'started' | 'dup' | 'full' | null {
  const k = CLASSES.find((c) => c.id === classId)
  if (!k) return 'full'
  if (slotDate(date, k.time) <= new Date()) return 'started'
  const list = state.signups[classKey(classId, date)] ?? []
  const ph = normPhone(phone)
  if (ph && list.some((p) => normPhone(p.phone) === ph)) return 'dup'
  return list.length >= k.capacity ? 'full' : null
}
/** Dónde quedan los que se bajaron de una clase ya pagada (el pago sigue contando en caja). */
export const leftKey = (key: string) => `${key}|baja`
/** Bajas con pago a resolver (devolución, saldo o cambio de clase: lo decide el club). */
export function paidClassLeaves() {
  return Object.entries(state.signups).filter(([k]) => k.endsWith('|baja')).flatMap(([k, list]) => {
    const [classId, date] = k.split('|')
    return list.map((p) => ({ classKey: classKey(classId, date), klass: CLASSES.find((c) => c.id === classId), date, name: p.name, phone: p.phone, payment: p.payment }))
  })
}
