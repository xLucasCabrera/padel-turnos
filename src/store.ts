import { useSyncExternalStore } from 'react'

/* ───────────── Modelo ─────────────
 * Un "turno fijo" es un grupo de 4 jugadores que reserva una cancha
 * a una hora, uno o más días de la semana (ej. lunes y jueves 20:00).
 * Cada fecha se paga entera, en UN SOLO PAGO, y recién ahí el turno queda registrado (pedido de Lucas, 29/12).
 * Un turno fijo se registra al pagar su primera fecha; las que siguen se pagan de a una, antes de la hora límite.
 * Por dentro el pago de una fecha se guarda en cuatro renglones con el mismo `batch` (así se leen los datos viejos).
 */

/** `since` y `before`: un reemplazo fijo juega desde esa fecha; antes sigue contando el titular anterior. */
export type Player = { name: string; phone: string; since?: string; before?: Player }
export type FixedBooking = {
  id: string
  /** El LUGAR del grupo en el sorteo de ese horario, no la cancha en la que juega: la cancha de cada fecha sale de courtOn. */
  courtId: string
  /** Lugar en el sorteo de los días que no usan `courtId`. */
  lanes?: Record<number, string>
  weekdays: number[] // 0=dom … 6=sáb
  time: string // "20:00": horario de todos los días…
  /** …salvo los que tengan uno propio: { 4: "18:30" } = el jueves a las 18:30 */
  times?: Record<number, string>
  /** Fechas que pasaron a otra cancha porque la suya se cerró: { "2027-01-04 20:00": "c2" }. */
  otra?: Record<string, string>
  group: string
  players: Player[] // el 0 es el titular, la única persona del turno; los otros tres quedan vacíos
  createdAt: string
  /** NEXO-2 · Cuándo se reservó, si el turno arranca más adelante (createdAt es desde cuándo corre). */
  bookedAt?: string
  /** Fechas ya pagas según el link con el que llegó el grupo a este celular (acá no hay registro del pago). */
  paid?: string[]
  code: string // código del turno: con él, quien lo reservó vuelve a ver sus fechas y a pagarlas
  /** Horarios anteriores del grupo (si se movió): cada uno vale para las fechas anteriores a `until`. */
  prev?: Sched[]
}
export type Sched = { until: string; courtId: string; lanes?: Record<number, string>; weekdays: number[]; time: string; times?: Record<number, string> }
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
export type Payment = { paidAt: string; method: 'mercadopago' | 'efectivo'; amount?: number; name?: string; month?: string; batch?: string; /** el lugar estaba liberado cuando se cobró (para volver atrás si se anula) */ freed?: true }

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
  /** Fechas pagas a las que el grupo no vino: `${bookingId}|${fecha}`. A las dos se libera el turno fijo (el dueño, 30/12). */
  absent?: Record<string, true>
  /** Fechas que el grupo cambió avisando con tiempo: `${bookingId}|${fecha}` → el turno único al que pasó. */
  moved?: Record<string, string>
  /** Fechas a las que se les anuló el cobro después del plazo (`${bookingId}|${fecha}`): quedan debiendo, no se liberan. */
  debe?: Record<string, true>
  /** Los datos ya están en el esquema de un solo pago por turno */
  onePay?: 1
  /** los turnos fijos ya quedaron a nombre de una sola persona */
  uno?: 1
  log: LogEntry[]
  singles: Single[]
  blocks: Block[]
  closes: CashClose[]
  /** Anotados a cada clase: `${claseId}|${fecha}` → personas (máximo el cupo). */
  signups: Record<string, Signup[]>
  /** Turnos únicos pagos que se cancelaron: su cobro sigue en la caja del día en que entró. */
  gone?: Single[]
  /** Plata a devolver de fechas que ya no se juegan (baja de un grupo). Lo de canchas cerradas y clases se calcula solo (owedOf). */
  owed?: Owed[]
  /** Qué se hizo con cada pago a devolver. */
  resolved?: Record<string, Resolved>
  /** Caja de cada día: con cuánto abrió, gastos y retiros, y una nota. */
  cash?: Record<string, CashDayInfo>
  /** A quiénes ya se avisó de cada cancha cerrada: `${bloqueo}|${persona}`. */
  told?: Record<string, true>
  /** Canchas que entran en el sorteo de un horario (`día|hora`), cuando cambiaron por una clase: cada entrada rige desde `from`. */
  pools?: Record<string, Pool[]>
  /** Hasta qué fecha se generaron turnos únicos de ejemplo. */
  seededTo?: string
}
export type Owed = { id: string; name: string; phone: string; amount: number; method: Payment['method']; what: string; why: string; date: string }
export type Resolved = Omit<Owed, 'id'> & { how: 'devuelto' | 'favor' | 'usado'; at: string; by?: Payment['method'] }
export type CashMove = { id: string; at: string; kind: 'gasto' | 'retiro' | 'ingreso'; amount: number; text: string }
export type CashDayInfo = { open?: number; note?: string; moves: CashMove[] }
/** Turno único: una sola fecha, lo paga una persona entera (lo carga recepción). */
/* ───────────── Clases de 1 h 30 ─────────────
 * Clases semanales con profe en una cancha (la clase dura 90 min, como un turno, y ocupa ese horario de la cancha).
 * Cada persona se anota a una fecha y paga su lugar; los cupos son de 4. */
export type Level = 'Iniciación' | 'Intermedio' | 'Avanzado' | 'Menores'
export type ClassSlot = { id: string; weekday: number; time: string; level: Level; coach: string; courtId: string; capacity: number }
export type Signup = { name: string; phone: string; at: string; payment?: Payment }
export const LEVELS: Level[] = ['Menores', 'Iniciación', 'Intermedio', 'Avanzado']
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
  const pools = repool(state, list)
  if (typeof pools === 'string') return
  CLASSES.splice(0, CLASSES.length, ...[...list].sort((a, b) => a.weekday - b.weekday || a.time.localeCompare(b.time)))
  try { localStorage.setItem(CLS_KEY, JSON.stringify(CLASSES)) } catch {}
  set({ ...state, pools })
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
  const pools = repool(state, CLASSES.filter((c) => c.id !== id))
  if (typeof pools === 'string') return
  const fut = new Set(futureSignups(k).map((x) => x.key))
  try { localStorage.setItem(CLS_GONE, JSON.stringify([...goneClasses().filter((c) => c.id !== id), k])) } catch {}
  CLASSES.splice(0, CLASSES.length, ...CLASSES.filter((c) => c.id !== id))
  try { localStorage.setItem(CLS_KEY, JSON.stringify(CLASSES)) } catch {}
  let resolved = state.resolved
  // Los que ya habían pagado una fecha que no se va a dar quedan en "Devolver o reprogramar" (el cobro sigue en la caja)
  const signups: State['signups'] = {}
  for (const [key, list] of Object.entries(state.signups)) {
    if (!fut.has(key)) { signups[key] = key.endsWith('|baja') ? [...list, ...(signups[key] ?? [])] : list; continue }
    const paid = list.filter((p) => p.payment)
    if (paid.length) signups[leftKey(key)] = [...(signups[leftKey(key)] ?? []), ...paid]
    for (const p of paid) resolved = renombra(resolved, `c|${key}|${p.at}|${p.name}`, `c|${leftKey(key)}|${p.at}|${p.name}`)
  }
  set({ ...state, pools, signups, resolved, log: addLog({ kind: 'ajuste', text: `Se borró la clase de ${k.level.toLowerCase()} del ${WEEKDAYS_LONG[k.weekday]} ${k.time} (profe ${k.coach})` }) })
}
/** R1-QA-2 · Mover una clase (día u horario): los anotados de fechas futuras pasan a la fecha nueva de esa misma semana en adelante. */
export function moveClass(next: ClassSlot) {
  const old = CLASSES.find((c) => c.id === next.id)
  if (!old) return saveClasses([...CLASSES, next])
  const pools = repool(state, CLASSES.map((c) => (c.id === next.id ? next : c)))
  if (typeof pools === 'string') return
  const shift = (next.weekday - old.weekday + 7) % 7
  const fut = futureSignups(old)
  const wait = readWait()
  const signups = { ...state.signups }
  let resolved = state.resolved
  // A quien ya se le devolvió la plata no pasa a la fecha nueva: su pago ya no vale
  for (const x of fut) {
    delete signups[x.key]
    const ya = x.list.filter((p) => resolved?.[`c|${x.key}|${p.at}|${p.name}`])
    if (!ya.length) continue
    signups[leftKey(x.key)] = [...(signups[leftKey(x.key)] ?? []), ...ya]
    for (const p of ya) resolved = renombra(resolved, `c|${x.key}|${p.at}|${p.name}`, `c|${leftKey(x.key)}|${p.at}|${p.name}`)
    x.list = x.list.filter((p) => !ya.includes(p))
  }
  for (const x of fut) if (x.list.length) {
    const nk = classKey(next.id, iso(addDays(fromIso(x.date), shift)))
    signups[nk] = [...(signups[nk] ?? []), ...x.list]
    if (wait[x.key] && nk !== x.key) { wait[nk] = wait[x.key]; delete wait[x.key] }
  }
  try { localStorage.setItem(WAIT, JSON.stringify(wait)) } catch {}
  CLASSES.splice(0, CLASSES.length, ...CLASSES.map((c) => (c.id === next.id ? next : c)).sort((a, b) => a.weekday - b.weekday || a.time.localeCompare(b.time)))
  try { localStorage.setItem(CLS_KEY, JSON.stringify(CLASSES)) } catch {}
  set({ ...state, pools, signups, resolved })
}
/** La clase que ocupa una cancha en una fecha y horario (si hay). */
export const classAt = (courtId: string, date: string, time: string) =>
  CLASSES.find((k) => k.courtId === courtId && k.time === time && k.weekday === fromIso(date).getDay())
/** Las clases duran lo mismo que un turno (Lucas, 30/12). */
export const CLASS_MIN = 90
export const classEnd = (k: ClassSlot) => addMinutes(k.time, CLASS_MIN)

export type Single = { id: string; /** con esto la persona ve su turno en Pagar */ code?: string; courtId: string; date: string; time: string; name: string; phone: string; price: number; payment?: Payment; /** se le mandó el link: la cancha se guarda hasta esta hora y, si no paga, se libera sola */ espera?: string; /** la canceló la persona ya paga: se pierde, sin devolución (Lucas, 2/1/27) */ perdida?: true; createdAt: string }
/** Bloqueo: canchas que no se pueden usar una fecha en un rango de horarios (torneo, mantenimiento…). */
export type Block = { id: string; courtIds: string[]; date: string; times: string[]; reason: string; createdAt: string; /** los que se pasaron a otra cancha a la misma hora: falta avisarles */ pasados?: (BlockHit & { a: string })[] }
/** Cierre de caja de un día. */
export type CashClose = { date: string; expected: number; counted: number; closedAt: string; /** cuánto de ese efectivo era del gimnasio */ gym?: number }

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
    title: 'Sin pago, se libera',
    desc: 'Si a la hora límite la fecha no está paga, se libera y el club la puede vender. El turno fijo sigue la semana siguiente.',
  },
  keep: {
    title: 'Se juega siempre',
    desc: 'La fecha nunca se libera. Si no está paga a la hora límite, el turno entero queda como deuda del titular.',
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
/** El turno fijo es de UNA persona, que lo paga (Lucas, 30/12): lleva su nombre. Los otros tres lugares quedan vacíos
 *  (cada fecha se sigue guardando en cuatro renglones, ver wholePay). */
export const aNombre = (p: Player): Pick<FixedBooking, 'group' | 'players'> => ({ group: p.name, players: [p, ...Array.from({ length: 3 }, () => ({ name: '', phone: '' }))] })
function seed(): State {
  // Los grupos de ejemplo existen desde el primer día del mes pasado (ahí empiezan sus pagos)
  const t = new Date()
  const since = new Date(t.getFullYear(), t.getMonth() - 1, 1).toISOString()
  const bookings: FixedBooking[] = [
    { id: 'b1', code: 'K7P2QM', courtId: 'c1', weekdays: [1], time: '20:00', createdAt: since, ...aNombre(P('Martín R.', '11 5555-0101')) },
    { id: 'b2', code: 'LN4R8X', courtId: 'c2', weekdays: [2, 5], time: '18:30', createdAt: since, ...aNombre(P('Sofi M.', '11 5555-0201')) },
    { id: 'b3', code: 'AF9T3W', courtId: 'c1', weekdays: [3], time: '21:30', createdAt: since, ...aNombre(P('Pablo S.', '11 5555-0301')) },
    { id: 'b4', code: 'M2H6YD', courtId: 'c3', weekdays: [1, 3, 5], time: '09:30', createdAt: since, ...aNombre(P('Ricardo F.', '11 5555-0401')) },
    { id: 'b5', code: 'S5V8JC', courtId: 'c2', weekdays: [6], time: '17:00', createdAt: since, ...aNombre(P('Vale R.', '11 5555-0501')) },
    { id: 'b6', code: 'JP3E7K', courtId: 'c3', weekdays: [4], time: '20:00', createdAt: since, ...aNombre(P('Emi C.', '11 5555-0601')) },
  ]
  const settings: Settings = { pricePerSlot: 60000, policy: 'release', deadlineHours: 24 }
  const payments = demoPayments(bookings, settings)
  const blocks = demoBlocks()
  return { bookings, payments, settings, seededWeek: iso(startOfWeek()), seededMonth: ymOf(iso(new Date())), subs: {}, freed: {}, log: demoLog(bookings), singles: demoSingles(bookings, blocks, settings), blocks, closes: [], signups: demoSignups(), seededTo: iso(addDays(new Date(), 6)), onePay: 1, uno: 1 }
}

const SEED_IDS = new Set(['b1', 'b2', 'b3', 'b4', 'b5', 'b6'])
/** Pagos de ejemplo: cada fecha entera, en un solo pago. Lo ya jugado está pago y lo que viene, en parte. */
function demoPayments(bookings: FixedBooking[], settings: Settings): State['payments'] {
  const payments: State['payments'] = {}
  const now = new Date()
  for (const b of bookings.filter((x) => SEED_IDS.has(x.id))) {
    const dates: string[] = []
    for (let ws = startOfWeek(new Date(b.createdAt)); ws <= addDays(startOfWeek(now), 7); ws = addDays(ws, 7)) dates.push(...allOccurrencesInWeek(b, ws))
    for (const date of dates) {
      const slot = slotDate(date, timeOn(b, date))
      const r = hash(`${b.id}${date}`)
      const hours = (slot.getTime() - now.getTime()) / 3600_000
      // Pago: todo lo jugado; lo que vence pronto, casi todo; de lo que viene en la semana, la mitad; más adelante, nada
      if (!(hours <= 0 || (hours <= settings.deadlineHours ? b.id !== 'b3' : hours <= 96 && r < 0.5))) continue
      const at = new Date(Math.min(now.getTime() - 3600_000 * (1 + r * 5), slot.getTime() - (6 + r * 40) * 3600_000))
      Object.assign(payments, wholePay(settings, b.id, date, { paidAt: at.toISOString(), method: r < 0.3 ? 'efectivo' : 'mercadopago', name: b.players[0].name }))
    }
  }
  return payments
}

/** Una fecha pagada entera, en un solo pago: los cuatro renglones suman justo el precio del turno. */
const wholePay = (settings: Settings, bookingId: string, date: string, p: Pick<Payment, 'paidAt' | 'method' | 'name'>): State['payments'] => {
  const price = priceOn(settings, date), q = Math.floor(price / 4)
  return Object.fromEntries([0, 1, 2, 3].map((i) => [payKey(bookingId, date, i), { ...p, amount: i ? q : price - 3 * q, batch: p.paidAt }]))
}

/* ───────────── Meses ───────────── */
/** Pagos agrupados: una cuota del mes (varias fechas pagadas juntas) cuenta como un solo pago. */
export function paymentGroups(payments: Record<string, Payment>, settings: Settings) {
  const out = new Map<string, { id: string; bookingId: string; idx: number; dates: string[]; keys: string[]; month?: string; p: Payment; amount: number }>()
  for (const [k, p] of Object.entries(payments)) {
    const [bookingId, date, idx] = k.split('|')
    const g = p.month ? `${bookingId}|${p.month}|${idx}|${p.paidAt}` : p.batch ? `${bookingId}|${date}|${p.batch}` : k
    const cur = out.get(g)
    const amount = p.amount ?? Math.round(settings.pricePerSlot / 4)
    if (cur) { cur.dates.push(date); cur.keys.push(k); cur.amount += amount }
    else out.set(g, { id: g, bookingId, idx: +idx, dates: [date], keys: [k], month: p.month, p, amount })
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
/** Fechas del mes que le tocan al lugar i: sin las que dejó libres, las que cubre un reemplazo y las que no tienen jugador. */
const joinedAt = (b: FixedBooking) => { const at = b.bookedAt ?? b.createdAt; return at ? +new Date(at) : 0 }
const dueLimit = (b: FixedBooking, first: string, settings: Settings, joined?: number) => {
  const start = slotDate(first, timeOn(b, first)).getTime()
  const limit = start - settings.deadlineHours * 3600_000
  // Quien reservó (o entró) con el plazo ya corrido tiene hasta que empieza el turno
  return joined && joined > limit ? start : limit
}
/** El mes vence antes del primer turno del mes. */
export const monthOverdue = (b: FixedBooking, ym: string, settings: Settings, now = new Date()) => {
  const first = monthDates(b, ym)[0]
  return !!first && dueLimit(b, first, settings, joinedAt(b)) <= now.getTime()
}

/* ───────────── Turno por turno: un titular responsable ─────────────
 * El turno se cobra entero por fecha, en un solo pago. Lo puede pagar cualquiera del grupo; para el club
 * responde el titular (el que reservó, lugar 0). */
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
export const turnLimit = (b: FixedBooking, date: string, settings: Settings) => new Date(dueLimit(b, date, rulesFor(settings, b, date), joinedAt(b)))
export const missingParts = (payments: State['payments'], b: FixedBooking, date: string) => b.paid?.includes(date) ? [] : [0, 1, 2, 3].filter((i) => !payments[payKey(b.id, date, i)])
/** Cuánto falta pagar de una fecha: el turno entero, o el resto si quedó algo de cuando se pagaba en partes. */
export const oweOn = (s: Pick<State, 'payments' | 'settings'>, b: FixedBooking, date: string) => {
  const n = missingParts(s.payments, b, date).length
  return n === 4 ? priceOn(s.settings, date) : n * shareOn(s.settings, date)
}
/** "sin pagar", o que falta una parte (solo en datos de antes del pago único). */
export const missText = (miss: number) => (miss === 4 ? 'sin pagar' : 'falta una parte del pago')
export type TurnStatus = 'suspended' | 'confirmed' | 'released' | 'late' | 'open'
type Turns = Pick<State, 'payments' | 'settings' | 'blocks' | 'debe'>
/** Estado de una fecha: suspendida por el club, confirmada (pago completo), liberada (venció sin ningún pago),
 *  con deuda del titular (venció con pago parcial) o todavía a tiempo. */
export function turnStatus(s: Turns, b: FixedBooking, date: string, now = new Date()): TurnStatus {
  if (blockAt(s.blocks, courtOn(b, date), date, timeOn(b, date))) return 'suspended'
  const miss = missingParts(s.payments, b, date).length
  if (!miss) return 'confirmed'
  if (turnLimit(b, date, s.settings) > now) return 'open'
  return miss === 4 && !s.debe?.[`${b.id}|${date}`] && rulesFor(s.settings, b, date).policy === 'release' ? 'released' : 'late'
}
/** Fechas del turno entre dos semanas (incluye suspendidas), en orden. */
/** El mes que ya queda ocupado en la agenda: las próximas cuatro semanas de un turno fijo, cada fecha con su cancha. */
export function monthOf(b: FixedBooking, now = new Date()) {
  const st = stateNow(), all = turnDates(b, startOfWeek(now), 10).filter((d) => slotDate(d, timeOn(b, d)) > now && turnStatus(st, b, d, now) !== 'released')
  return all.length ? all.filter((d) => d < iso(addDays(fromIso(all[0]), 28))).map((date) => ({ date, time: timeOn(b, date), court: courtNameOn(b, date) })) : []
}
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
/** Todo lo vencido al día de hoy, a nombre de quien responde: el titular de cada turno fijo y quien pidió un turno único. */
export function debtsOf(s: State, now = new Date()): Debt[] {
  const out: Debt[] = []
  for (const b of s.bookings) {
    const dates = lateTurns(s, b, now)
    if (!dates.length) continue
    const t = titular(b)
    const parts = dates.reduce((n, d) => n + missingParts(s.payments, b, d).length, 0)
    out.push({ id: b.id, name: t.name, phone: t.phone, i: 0, kind: 'turno', bookingId: b.id, group: 'Turno fijo', dates, parts, amount: dates.reduce((n, d) => n + oweOn(s, b, d), 0) })
  }
  for (const x of s.singles) {
    if (x.payment || slotDate(x.date, x.time) > now || blockAt(s.blocks, x.courtId, x.date, x.time)) continue // cancha cerrada: no se jugó, no se debe
    out.push({ id: x.id, name: x.name, phone: x.phone, i: 0, kind: 'suelto', singleId: x.id, group: 'Turno único', dates: [x.date], parts: 4, amount: x.price })
  }
  for (const [key, list] of Object.entries(s.signups ?? {})) {
    if (key.endsWith('|baja')) continue
    const [classId, date] = key.split('|'); const k = classById(classId)
    if (!k || slotDate(date, k.time) > now || blockAt(s.blocks, k.courtId, date, k.time)) continue
    list.forEach((p, i) => { if (!p.payment) out.push({ id: `${key}|${i}`, name: p.name, phone: p.phone, i: 0, kind: 'clase', classKey: key, group: `Clase de ${k.level.toLowerCase()}`, dates: [date], parts: 1, amount: classPriceOn(s.settings, date) }) })
  }
  return out
}
export const debtText = (d: Debt) =>
  d.kind === 'suelto' ? `turno único del ${fmtDay(d.dates[0])}`
    : d.kind === 'clase' ? `clase del ${fmtDay(d.dates[0])}`
    : d.dates.length === 1 ? `turno del ${fmtDay(d.dates[0])}, ${missText(d.parts)}`
    : `${d.dates.length} turnos sin pagar`

/** Registro de ejemplo: las reservas de los turnos fijos. */
function demoLog(bookings: FixedBooking[]): LogEntry[] {
  const start = addDays(startOfWeek(), -28)
  const log: LogEntry[] = bookings.map((b, k) => {
    const at = addDays(start, -k - 1); at.setHours(10 + k, 15 * k)
    return { id: `l-r${b.id}`, at: at.toISOString(), kind: 'reserva', bookingId: b.id, text: `${b.players[0].name} reservó ${scheduleText(b)}` }
  })
  return log
}
/** Horario del turno un día de la semana, o una fecha. */
export const timeOfDay = (b: FixedBooking, wd: number) => b.times?.[wd] ?? b.time
/** El horario que regía en una fecha (si el grupo se movió, las fechas viejas conservan el suyo). */
export const schedOn = (b: FixedBooking, date: string): Omit<Sched, 'until'> => b.prev?.find((p) => date < p.until) ?? b
export const timeOn = (b: FixedBooking, date: string) => { const s = schedOn(b, date); return s.times?.[fromIso(date).getDay()] ?? s.time }
/* ───────── La cancha del turno fijo va cambiando (pedido del dueño, 30/12) ─────────
 * Nadie elige cancha en el turno fijo: cada semana le toca otra, y pasa por todas antes de repetir.
 * Cada grupo tiene un lugar en el sorteo de su horario; cada semana todos los lugares se corren la misma cantidad,
 * así dos grupos nunca caen en la misma cancha y la de una fecha es siempre la misma, se mire cuando se mire.
 * Las canchas con clase a esa hora no entran. */
export type Pool = { from: string; courts: string[]; /** lugares cuya cancha tomó una clase: juegan en este otro */ as?: Record<string, string> }
const classFree = (wd: number, time: string, list: ClassSlot[] = CLASSES) => COURTS.map((c) => c.id).filter((c) => !list.some((k) => k.courtId === c && k.weekday === wd && k.time === time))
const poolOn = (wd: number, time: string, date: string): Pool => state?.pools?.[`${wd}|${time}`]?.filter((p) => p.from <= date).at(-1) ?? { from: '', courts: classFree(wd, time) }
const WEEK0 = Date.UTC(2026, 0, 5) // un lunes
/** Cuánto se corrieron los lugares hasta esa semana. El arranque y el sentido salen al azar para cada horario, y el paso es
 *  siempre el mismo: así un grupo pasa por todas las canchas antes de repetir una. */
function spin(key: string, k: number, date: string) {
  if (k < 2) return 0
  const [y, m, d] = date.split('-').map(Number), w = Math.max(0, Math.floor((Date.UTC(y, m - 1, d) - WEEK0) / 604800000))
  const start = Math.floor(hash(`cancha${key}`) * 9973) % k, step = k < 3 || hash(`sentido${key}`) < 0.5 ? 1 : k - 1
  return (start + w * step) % k
}
/** La cancha que le toca a un lugar en una fecha. */
export function courtOfLane(lane: string, date: string, time: string, pool?: Pool) {
  const wd = fromIso(date).getDay(), p = pool ?? poolOn(wd, time, date), i = p.courts.indexOf(p.as?.[lane] ?? lane)
  return i < 0 ? lane : p.courts[(i + spin(`${wd}|${time}`, p.courts.length, date)) % p.courts.length]
}
const laneOf = (x: Pick<Sched, 'courtId' | 'lanes'>, wd: number) => x.lanes?.[wd] ?? x.courtId
/** La cancha en la que juega un turno fijo en una fecha. */
export const courtOn = (b: FixedBooking, date: string) => b.otra?.[`${date} ${timeOn(b, date)}`] ?? courtOfLane(laneOf(schedOn(b, date), fromIso(date).getDay()), date, timeOn(b, date))
export const courtNameOn = (b: FixedBooking, date: string) => COURTS.find((c) => c.id === courtOn(b, date))?.name ?? ''
/** "lun y jue 20:00" o, si cambian, "lun 20:00 y jue 18:30". */
export const scheduleText = (b: FixedBooking) => {
  const ds = WEEK_ORDER.filter((d) => b.weekdays.includes(d))
  const same = ds.every((d) => timeOfDay(b, d) === timeOfDay(b, ds[0]))
  const join = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} y ${xs.at(-1)}` : xs[0] ?? '')
  return same ? `${join(ds.map((d) => WEEKDAYS[d].toLowerCase()))} ${timeOfDay(b, ds[0])}` : join(ds.map((d) => `${WEEKDAYS[d].toLowerCase()} ${timeOfDay(b, d)}`))
}
export const courtDays = (b: FixedBooking) => WEEK_ORDER.filter((d) => b.weekdays.includes(d)).map((d) => WEEKDAYS[d].toLowerCase()).join(' y ')

/** Fechas del turno en una semana. Un turno nuevo empieza el día que se reservó: no hay deudas de antes. */
export function occurrencesInWeek(b: FixedBooking, weekStart: Date) {
  return allOccurrencesInWeek(b, weekStart).filter((d) => !blockAt(state?.blocks ?? [], courtOn(b, d), d, timeOn(b, d)))
}
/** Incluye las fechas suspendidas por un bloqueo (para avisar en Pagar). */
export function allOccurrencesInWeek(b: FixedBooking, weekStart: Date) {
  const from = b.createdAt ? new Date(b.createdAt).getTime() : 0
  return WEEK_ORDER.map((wd) => iso(addDays(weekStart, (wd + 6) % 7))).filter((d) => schedOn(b, d).weekdays.includes(fromIso(d).getDay()) && slotDate(d, timeOn(b, d)).getTime() >= from && !state?.moved?.[`${b.id}|${d}`])
}
export const blockAt = (blocks: Block[], courtId: string, date: string, time: string) =>
  blocks.find((x) => x.date === date && x.courtIds.includes(courtId) && x.times.includes(time))
export const singleAt = (singles: Single[], courtId: string, date: string, time: string) =>
  singles.find((x) => x.date === date && x.courtId === courtId && x.time === time)
/** Turno fijo que juega esa fecha (respeta desde cuándo existe el turno). */
export const fixedAt = (bookings: FixedBooking[], courtId: string, date: string, time: string) =>
  bookings.find((b) => courtOn(b, date) === courtId && schedOn(b, date).weekdays.includes(fromIso(date).getDay()) && timeOn(b, date) === time && (!b.createdAt || slotDate(date, time) >= new Date(b.createdAt)) && !(state && (state.moved?.[`${b.id}|${date}`] || turnStatus(state, b, date) === 'released')))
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

/* ───────────── Ejemplos: turnos únicos y un bloqueo ───────────── */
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
      // Un turno único se registra cuando está pago: en recepción o por Mercado Pago
      // Cuándo pagó: en recepción un rato antes de jugar, o por Mercado Pago unas horas/días antes (repartido, nunca en el futuro)
      const wanted = played && cash ? slot.getTime() - 20 * 60_000 : slot.getTime() - (3 + Math.floor(r * 40)) * 3600_000
      const at = new Date(wanted < now.getTime() ? wanted : now.getTime() - (1 + hash(`t${date}${c.id}${t}`) * 70) * 3600_000)
      out.push({
        id: `ds${date}${c.id}${t}`, courtId: c.id, date, time: t, name, phone: '', price: settings.pricePerSlot,
        payment: { paidAt: at.toISOString(), method: cash ? 'efectivo' : 'mercadopago', amount: settings.pricePerSlot, name },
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
const KEY = 'nexo46-demo-v13' // v12: la cancha del turno fijo cambia en cada fecha
let state: State // se carga al final del módulo, cuando ya existen todas las funciones
const subs = new Set<() => void>()
/** Datos guardados de antes del pago único: los de EJEMPLO pasan a estar pagos enteros. Lo cargado a mano no se toca. */
function toOnePay(s: State): State {
  if (s.onePay) return s
  const payments = { ...s.payments }
  for (const b of s.bookings.filter((x) => SEED_IDS.has(x.id))) {
    const first = new Map<string, Payment>()
    for (const [k, p] of Object.entries(payments)) if (k.startsWith(`${b.id}|`) && !first.has(k.split('|')[1])) first.set(k.split('|')[1], p)
    for (const [d, p] of first) Object.assign(payments, wholePay(s.settings, b.id, d, { paidAt: p.paidAt, method: p.method, name: p.name }))
  }
  const singles = s.singles.map((x) => (x.id.startsWith('ds') && !x.payment ? { ...x, payment: { paidAt: x.createdAt, method: 'mercadopago' as const, amount: x.price, name: x.name } } : x))
  return { ...s, payments, singles, onePay: 1 }
}
/** Los turnos únicos de ejemplo que ya se jugaron quedan cobrados en recepción (los cargados a mano no se tocan). */
function settle(s: State): State {
  const now = startOfWeek() // solo semanas anteriores: lo de esta semana que no se cobró sigue siendo deuda
  return { ...s, singles: s.singles.map((x) => {
    const slot = slotDate(x.date, x.time)
    return x.id.startsWith('ds') && !x.payment && slot <= now ? { ...x, payment: { paidAt: new Date(slot.getTime() - 20 * 60_000).toISOString(), method: 'efectivo' as const, amount: x.price, name: x.name } } : x
  }) }
}
/** Lo guardado de antes traía grupos de cuatro: cada turno fijo queda a nombre de su titular (Lucas, 30/12). */
function unTitular(s: State): State {
  if (s.uno) return s
  const bookings = s.bookings.map((b) => ({ ...b, ...aNombre({ name: b.players[0].name, phone: b.players[0].phone }) }))
  const de = new Map(bookings.filter((b) => SEED_IDS.has(b.id)).map((b) => [b.id, b.group]))
  const payments = Object.fromEntries(Object.entries(s.payments).map(([k, p]) => { const n = de.get(k.split('|')[0]); return [k, n && p.name ? { ...p, name: n } : p] }))
  return { ...s, bookings, payments, subs: {}, freed: {}, log: s.log.filter((e) => !(e.bookingId && e.date && (e.kind === 'baja' || e.kind === 'reemplazo'))), uno: 1 }
}
function load(): State {
  const s = leer()
  return s ? unTitular(s) : seed()
}
function leer(): State | null {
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
          // Turnos únicos de ejemplo nuevos para la semana; los cargados en la demo se conservan
          // Lo ya generado no se toca (si se canceló o se cobró algo, queda así): solo se suman fechas nuevas, en horarios libres
          const to = s.seededTo ?? s.singles.filter((x) => x.id.startsWith('ds')).reduce((m, x) => (x.date > m ? x.date : m), s.seededWeek ? iso(addDays(fromIso(s.seededWeek), 6)) : '')
          const singles = [...s.singles, ...demoSingles(s.bookings, s.blocks, s.settings).filter((x) => x.date > to && !singleAt(s.singles, x.courtId, x.date, x.time))]
          // Pagos de ejemplo solo de semanas que todavía no se habían generado: lo ya mostrado no cambia solo
          const cur = ymOf(iso(new Date()))
          const edge = s.seededWeek ? iso(addDays(fromIso(s.seededWeek), 14)) : '9999'
          const fresh = Object.fromEntries(Object.entries(demoPayments(s.bookings, s.settings)).filter(([k]) => k.split('|')[1] >= edge))
          // Anotados de ejemplo para las semanas nuevas (sin tocar las clases que ya tenían gente o se vaciaron)
          const newSign = Object.fromEntries(Object.entries(demoSignups()).filter(([k]) => k.split('|')[1] >= edge && !s.signups[k]))
          return settle({ ...toOnePay(s), payments: { ...fresh, ...toOnePay(s).payments }, singles: toOnePay({ ...s, singles }).singles, signups: { ...newSign, ...s.signups }, seededWeek: wk, seededMonth: cur, seededTo: iso(addDays(new Date(), 6)) })
        }
        return toOnePay(s)
      }
    }
  } catch {}
  return null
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
const share = (s: Settings) => Math.round(s.pricePerSlot / 4)
/** Precio del turno en una fecha concreta (según el historial de precios). */
export const priceOn = (s: Settings, date: string) => {
  const h = s.priceHistory
  if (!h?.length) return s.pricePerSlot
  let price = h[0].price
  for (const e of h) if (e.since <= date) price = e.price
  return price
}
const shareOn = (s: Settings, date: string) => Math.round(priceOn(s, date) / 4)

/** Minutos que se guarda la cancha mientras alguien paga con el link (propuesta nuestra, falta que la confirme el dueño). */
export const ESPERA_MIN = 15
/** Los que no pagaron a tiempo dejan la cancha libre, sin que nadie tenga que acordarse. */
const vencer = () => {
  const now = Date.now(), se = state.singles.filter((x) => x.espera && !x.payment && +new Date(x.espera) <= now)
  if (se.length) set({ ...state, singles: state.singles.filter((x) => !se.includes(x)), log: se.reduce<LogEntry[]>((l, x, i) => [...l, { id: `l${now}e${i}`, at: new Date().toISOString(), kind: 'baja', date: x.date, text: `${x.name} no pagó con el link: se liberó ${COURTS.find((c) => c.id === x.courtId)!.name}, ${fmtDay(x.date)} ${x.time}` }], state.log) })
}
if (typeof window !== 'undefined') { setTimeout(vencer); setInterval(vencer, 10_000) }

/** Una devolución ya hecha sigue siendo la misma aunque el turno cambie de lugar: así no se devuelve dos veces. */
const renombra = (r: State['resolved'], de: string, a: string): State['resolved'] => { if (!r?.[de]) return r; const { [de]: x, ...o } = r; return { ...o, [a]: x } }
/** ¿Ya se resolvió lo pagado por esa fecha de un turno fijo? (devuelto o a favor) */
export const fechaResuelta = (s: Pick<State, 'resolved'>, bookingId: string, date: string) => Object.keys(s.resolved ?? {}).some((k) => k.startsWith(`t|${bookingId}|${date}|`))
/** Al reabrir una cancha, lo que ya se devolvió no vuelve a la agenda como pago. El cobro y la devolución quedan los dos anotados. */
function sinDevueltos(s: State, bl: Block): State {
  let { resolved, singles, signups, moved } = s
  const gone = [...(s.gone ?? [])]
  for (const id of Object.keys(s.resolved ?? {})) {
    const [t, ...r] = id.split('|')
    if (t === 'b') {
      const x = singles.find((y) => y.id === r[0])
      if (x && blockAt([bl], x.courtId, x.date, x.time)) { singles = singles.filter((y) => y !== x); gone.push(x); resolved = renombra(resolved, id, `s|${x.id}`) }
    } else if (t === 't') {
      const b = s.bookings.find((y) => y.id === r[0])
      if (b && blockAt([bl], courtOn(b, r[1]), r[1], timeOn(b, r[1]))) moved = { ...moved, [`${b.id}|${r[1]}`]: 'devuelto' }
    } else if (t === 'c' && r[2] !== 'baja') {
      const key = `${r[0]}|${r[1]}`, k = classById(r[0]), p = signups[key]?.find((y) => `${y.at}|${y.name}` === r.slice(2).join('|'))
      if (k && p && blockAt([bl], k.courtId, r[1], k.time)) { signups = { ...signups, [key]: signups[key].filter((y) => y !== p), [leftKey(key)]: [...(signups[leftKey(key)] ?? []), p] }; resolved = renombra(resolved, id, `c|${leftKey(key)}|${p.at}|${p.name}`) }
    }
  }
  return { ...s, resolved, singles, signups, moved, gone }
}

export const actions = {
  /** El turno fijo se guarda junto con el pago entero de su primera fecha: sin pago no hay turno registrado.
   *  R1-QA-9 · `startAt`: si la primera fecha ya la ocupa un turno único, el fijo arranca después (la semana siguiente). */
  addBooking(b: Omit<FixedBooking, 'id' | 'createdAt' | 'code'>, startAt: string | undefined, pay: { method: Payment['method']; date?: string }) {
    const nb = { ...b, id: `b${Date.now()}`, createdAt: startAt ?? new Date().toISOString(), ...(startAt ? { bookedAt: new Date().toISOString() } : {}), code: newCode(state) }
    const who = nb.players[0].name
    const date = pay.date ?? firstTurnOf(nb, state.settings)?.date
    if (!date) return null
    const paid = wholePay(state.settings, nb.id, date, { paidAt: new Date().toISOString(), method: pay.method, name: who })
    set({ ...state, bookings: [...state.bookings, nb], payments: { ...state.payments, ...paid }, log: addLog({ kind: 'reserva', bookingId: nb.id, text: `${who} reservó ${scheduleText(nb)} y pagó el ${fmtDay(date)}` }) })
    return nb
  },
  /** Un turno único se registra ya pagado. */
  addSingle(x: Omit<Single, 'id' | 'createdAt'> & { payment: Payment }) {
    const ns: Single = { ...x, id: `s${Date.now()}`, code: newCode(state), createdAt: new Date().toISOString() }
    const court = COURTS.find((c) => c.id === x.courtId)!.name
    set({ ...state, singles: [...state.singles, ns], log: addLog({ kind: 'reserva', date: x.date, text: `Turno único para ${x.name}: ${court}, ${fmtDay(x.date)} ${x.time}` }) })
    return ns
  },
  /** Por teléfono: la cancha queda guardada unos minutos, mientras la persona paga con el link. */
  holdSingle(x: Omit<Single, 'id' | 'createdAt' | 'payment' | 'espera'>) {
    const ns: Single = { ...x, id: `s${Date.now()}`, code: newCode(state), createdAt: new Date().toISOString(), espera: new Date(Date.now() + ESPERA_MIN * 60_000).toISOString() }
    set({ ...state, singles: [...state.singles, ns], log: addLog({ kind: 'reserva', date: x.date, text: `Se le mandó el link de pago a ${x.name}: ${COURTS.find((c) => c.id === x.courtId)!.name}, ${fmtDay(x.date)} ${x.time}` }) })
    return ns
  },
  paySingle(id: string, method: Payment['method']) {
    // Si en el medio ya lo pagó (por la web o en otra pantalla), el primer cobro es el que vale
    if (!state.singles.some((x) => x.id === id && !x.payment)) return
    set({ ...state, singles: state.singles.map((x) => (x.id !== id ? x : { ...x, payment: { paidAt: new Date().toISOString(), method, amount: x.price, name: x.name } })) })
  },
  cancelSingle(id: string) {
    const x = state.singles.find((y) => y.id === id)
    if (!x) return
    const court = COURTS.find((c) => c.id === x.courtId)!.name
    // Si cancela la persona, el turno se pierde y no se devuelve. Con la cancha cerrada por el club, queda a resolver
    const paid = x.payment ? x.payment.amount ?? x.price : 0, suya = !blockAt(state.blocks, x.courtId, x.date, x.time)
    set({ ...state, singles: state.singles.filter((y) => y.id !== id), ...(paid ? { gone: [...(state.gone ?? []), suya ? { ...x, perdida: true as const } : x], resolved: renombra(state.resolved, `b|${id}`, `s|${id}`) } : {}),
      log: addLog({ kind: 'baja', date: x.date, text: `Se canceló el turno único de ${x.name}: ${court}, ${fmtDay(x.date)} ${x.time}${paid ? `. Había pagado ${money(paid)}: ${suya ? 'no se devuelve' : 'queda a resolver'}` : ''}` }) })
  },
  /** Pasa un turno único a otra cancha, fecha u horario (lo pagado sigue pago). Devuelve false si se ocupó. */
  moveSingle(id: string, to: { courtId: string; date: string; time: string }) {
    const x = state.singles.find((y) => y.id === id)
    if (!x || slotAt(state, to.courtId, to.date, to.time)) return false
    const at = (y: { courtId: string; date: string; time: string }) => `${COURTS.find((c) => c.id === y.courtId)!.name}, ${fmtDay(y.date)} ${y.time}`
    set({ ...state, singles: state.singles.map((y) => (y.id === id ? { ...y, ...to } : y)), log: addLog({ kind: 'ajuste', date: to.date, text: `El turno único de ${x.name} pasa de ${at(x)} a ${at(to)}` }) })
    return true
  },
  /** Caja del día: apertura, nota, gastos y retiros. */
  cashInfo(date: string, patch: Partial<CashDayInfo>) {
    const cur = state.cash?.[date] ?? { moves: [] }
    set({ ...state, cash: { ...state.cash, [date]: { ...cur, ...patch } } })
  },
  addCashMove(date: string, m: Omit<CashMove, 'id' | 'at'>) {
    const cur = state.cash?.[date] ?? { moves: [] }
    const nm: CashMove = { ...m, id: `cm${Date.now()}`, at: new Date().toISOString() }
    set({ ...state, cash: { ...state.cash, [date]: { ...cur, moves: [...cur.moves, nm] } }, log: addLog({ kind: 'caja', date, text: `${m.kind === 'gasto' ? 'Gasto' : m.kind === 'retiro' ? 'Retiro' : 'Ingreso'} de ${money(m.amount)} en efectivo${m.text ? `: ${m.text}` : ''}` }) })
  },
  removeCashMove(date: string, id: string) {
    const cur = state.cash?.[date], m = cur?.moves.find((x) => x.id === id)
    if (!cur || !m) return
    set({ ...state, cash: { ...state.cash, [date]: { ...cur, moves: cur.moves.filter((x) => x.id !== id) } }, log: addLog({ kind: 'caja', date, text: `Se borró de la caja: ${m.kind} de ${money(m.amount)}${m.text ? ` (${m.text})` : ''}` }) })
  },
  /** Un pago a devolver queda resuelto: se devolvió (y sale de la caja si fue en efectivo) o queda a favor. */
  resolveOwed(o: Owed, how: Resolved['how'], by?: Payment['method']): boolean {
    const { id, ...rest } = o
    // Otra pantalla pudo resolverlo antes: lo ya resuelto no se pisa
    if (how === 'usado' ? state.resolved?.[id]?.how !== 'favor' : !owedOf(state).some((x) => x.id === id)) return false
    const text = how === 'devuelto' ? `Se devolvieron ${money(o.amount)} a ${o.name} ${by === 'efectivo' ? 'en efectivo' : 'por Mercado Pago'} (${o.what})`
      : how === 'favor' ? `${o.name} queda con ${money(o.amount)} a favor (${o.what})` : `${o.name} usó sus ${money(o.amount)} a favor`
    set({ ...state, resolved: { ...state.resolved, [id]: { ...rest, how, at: new Date().toISOString(), ...(by ? { by } : {}) } }, log: addLog({ kind: 'caja', date: o.date, text }) })
    return true
  },
  tell(key: string) { if (!state.told?.[key]) set({ ...state, told: { ...state.told, [key]: true } }) },
  addBlock(x: Omit<Block, 'id' | 'createdAt'>) {
    const nb: Block = { ...x, id: `bl${Date.now()}`, createdAt: new Date().toISOString() }
    set({ ...state, blocks: [...state.blocks, nb], log: addLog({ kind: 'bloqueo', date: x.date, text: `Bloqueo: ${blockText(nb)}` }) })
    return nb
  },
  /** Cierre de una cancha: pasa a otra libre, a la misma hora, a todos los que se pueda. Las clases no se mueven. */
  otraCancha(blId: string) {
    for (const h of state.blocks.find((x) => x.id === blId)?.courtIds.length ? blockHits(state, state.blocks.find((x) => x.id === blId)!) : []) {
      const bl = state.blocks.find((x) => x.id === blId)!, c = otraLibre(state, bl, h); if (!c) continue
      if (h.key.startsWith('f')) {
        const b = state.bookings.find((x) => h.key.startsWith(`f${x.id}|`))!, k = `${bl.date} ${timeOn(b, bl.date)}`
        set({ ...state, bookings: state.bookings.map((x) => (x === b ? { ...b, otra: { ...b.otra, [k]: c } } : x)), log: addLog({ kind: 'ajuste', bookingId: b.id, date: bl.date, text: `${b.group} pasa a la ${COURTS.find((x) => x.id === c)!.name} el ${fmtDay(bl.date)} ${timeOn(b, bl.date)}: se cerró la suya` }) })
      } else { const x = state.singles.find((y) => y.id === h.key)!; if (!actions.moveSingle(x.id, { courtId: c, date: x.date, time: x.time })) continue }
      set({ ...state, blocks: state.blocks.map((x) => (x.id === blId ? { ...x, pasados: [...(x.pasados ?? []), { ...h, a: COURTS.find((y) => y.id === c)!.name }] } : x)) })
    }
  },
  removeBlock(id: string) {
    const x = state.blocks.find((y) => y.id === id)
    if (!x) return
    set({ ...sinDevueltos(state, x), blocks: state.blocks.filter((y) => y.id !== id), log: addLog({ kind: 'bloqueo', date: x.date, text: `Se quitó el bloqueo: ${blockText(x)}` }) })
  },
  openCash(date: string) {
    if (state.closes.some((x) => x.date === date)) set({ ...state, closes: state.closes.filter((x) => x.date !== date), log: addLog({ kind: 'caja', date, text: `Se reabrió la caja del ${fmtDay(date)}` }) })
  },
  closeCash(date: string, expected: number, counted: number, gym?: number) {
    const c: CashClose = { date, expected, counted, closedAt: new Date().toISOString(), ...(gym === undefined ? {} : { gym }) }
    const diff = counted - expected
    set({ ...state, closes: [...state.closes.filter((x) => x.date !== date), c],
      log: addLog({ kind: 'caja', date, text: `Cierre de caja del ${fmtDay(date)}: efectivo ${money(counted)}${diff ? ` (${diff > 0 ? 'sobran' : 'faltan'} ${money(Math.abs(diff))})` : ', sin diferencia'}` }) })
  },
  /** Un grupo que llega adentro de un link (se reservó en otro celular): se suma si no está. Solo datos del turno, sin teléfonos. */
  importBooking(b: FixedBooking) {
    const had = state.bookings.find((x) => x.code === b.code)
    // Si ya estaba y también vino por link, se suman las fechas que el link avisa que ya están pagas
    const news = had && !madeHere(had) && !SEED_IDS.has(had.id) ? (b.paid ?? []).filter((d) => !had.paid?.includes(d)) : []
    if (news.length) set({ ...state, bookings: state.bookings.map((x) => (x === had ? { ...x, paid: [...(x.paid ?? []), ...news] } : x)) })
    if (had) return
    set({ ...state, bookings: [...state.bookings, b] })
  },
  /** Paga una fecha entera, en un solo pago (o el resto, si quedó algo de cuando se pagaba en partes). */
  payTurn(bookingId: string, date: string, method: Payment['method'] = 'mercadopago', name?: string) {
    const b = state.bookings.find((x) => x.id === bookingId)
    const left = b ? missingParts(state.payments, b, date) : []
    if (!b || !left.length) return
    const paidAt = new Date().toISOString()
    const who = name || titular(b).name
    const add = left.length === 4 ? wholePay(state.settings, bookingId, date, { paidAt, method, name: who })
      : Object.fromEntries(left.map((i) => [payKey(bookingId, date, i), { paidAt, method, amount: shareOn(state.settings, date), name: who, batch: paidAt }]))
    set({ ...state, payments: { ...state.payments, ...add } })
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
    const [classId, date] = key.split('|'); const k = classById(classId)
    const who = list[idx], pay = who.payment
    // R2-clases · CB-1: si había pagado, el pago no se borra: pasa a `${key}|baja` (sigue en caja e ingresos) y el registro avisa que queda a resolver
    const gone = pay ? { [leftKey(key)]: [...(state.signups[leftKey(key)] ?? []), who] } : {}
    const extra = pay ? ` con ${money(pay.amount ?? classPrice(state.settings))} pagado (${pay.method === 'efectivo' ? 'efectivo' : 'Mercado Pago'}): queda a resolver en el club` : ''
    set({ ...state, signups: { ...state.signups, [key]: list.filter((_, i) => i !== idx), ...gone }, log: addLog({ kind: 'baja', date, text: `${who.name} se bajó de la clase${k ? ` de ${k.level.toLowerCase()}` : ''} del ${fmtDay(date)}${extra}` }) })
  },
  /** Cobra una deuda del Panel (lo que le falta a un titular, o un turno único). */
  collect(d: Debt, method: Payment['method'] = 'efectivo') {
    if (d.kind === 'suelto') return actions.paySingle(d.singleId!, method)
    if (d.kind === 'clase') return actions.payClass(d.classKey!, +d.id.split('|')[2], method)
    for (const date of d.dates) actions.payTurn(d.bookingId!, date, method, d.name)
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
    try { for (const k of [CLS_KEY, PROF_KEY, CLS_GONE, GONE, WAIT]) localStorage.removeItem(k) } catch {}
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

/** Los turnos fijos de un día y horario, con su lugar en el sorteo. */
export function fixedIn(bookings: FixedBooking[], weekday: number, time: string) {
  const today = iso(new Date())
  const at = (x: Omit<Sched, 'until'>) => x.weekdays.includes(weekday) && (x.times?.[weekday] ?? x.time) === time
  // Un grupo que se mueve la semana que viene todavía juega esta semana en su horario viejo
  return bookings.flatMap((b) => { const x = at(b) ? b : b.prev?.find((p) => p.until > today && at(p)); return x ? [{ b, lane: laneOf(x, weekday) }] : [] })
}
/** Un lugar para un turno fijo nuevo en ese día y horario, o null si no queda. De los libres, el que puede arrancar antes:
 *  `after` es el último turno único ya vendido con el que se cruzaría (el fijo arranca después). */
export function freeLane(s: Pick<State, 'bookings' | 'singles' | 'pools'>, weekday: number, time: string, from = new Date(), except?: string): { lane: string; after?: Single } | null {
  const own = fixedIn(s.bookings.filter((b) => b.id !== except), weekday, time), day = iso(from)
  // Vale solo una cancha que entre en el sorteo desde hoy en adelante
  const h = s.pools?.[`${weekday}|${time}`] ?? [], cur = h.filter((p) => p.from <= day).at(-1), pools = [cur ?? { from: '', courts: classFree(weekday, time) }, ...h.filter((p) => p.from > day)]
  const used = new Set(own.flatMap((x) => [x.lane, ...pools.map((p) => p.as?.[x.lane] ?? x.lane)]))
  const lanes = COURTS.map((c) => c.id).filter((c) => !used.has(c) && pools.every((p) => p.courts.includes(c)))
  // Un turno fijo que esa fecha pasó a otra cancha la ocupa igual que un turno único
  const otras = s.bookings.flatMap((b) => Object.entries(b.otra ?? {}).map(([k, courtId]) => ({ date: k.slice(0, 10), time: k.slice(11), courtId, name: b.group }) as Single))
  const sold = [...s.singles, ...otras].filter((x) => x.time === time && fromIso(x.date).getDay() === weekday && slotDate(x.date, x.time) > from)
  const out = lanes.map((lane) => ({ lane, after: sold.filter((x) => courtOfLane(lane, x.date, time) === x.courtId).sort((a, b) => b.date.localeCompare(a.date))[0] as Single | undefined }))
  return out.sort((a, b) => (a.after?.date ?? '').localeCompare(b.after?.date ?? ''))[0] ?? null
}
/** Reparte los días de un turno fijo nuevo. `startAt`: desde cuándo corre, si se cruza con turnos únicos ya vendidos. */
export function planFixed(s: Pick<State, 'bookings' | 'singles' | 'pools'>, times: Record<number, string>): { courtId: string; lanes?: Record<number, string>; startAt?: string } | null {
  const lanes: Record<number, string> = {}
  let last = 0
  for (const [d, t] of Object.entries(times)) {
    const x = freeLane(s, +d, t)
    if (!x) return null
    lanes[+d] = x.lane
    if (x.after) last = Math.max(last, +slotDate(x.after.date, t) + 91 * 60_000)
  }
  const all = Object.values(lanes)
  if (!all.length) return null
  return { courtId: all[0], ...(all.some((x) => x !== all[0]) ? { lanes } : {}), ...(last ? { startAt: new Date(last).toISOString() } : {}) }
}
/** Qué pasa con el sorteo de los turnos fijos si las clases pasan a ser `next`. Texto: por qué no se puede; si no, los sorteos nuevos. */
export function repool(s: State, next: ClassSlot[]): string | NonNullable<State['pools']> {
  const pools = { ...s.pools }, today = iso(new Date())
  for (const wd of WEEK_ORDER) for (const time of TIMES) {
    const key = `${wd}|${time}`, before = classFree(wd, time), after = classFree(wd, time, next)
    if (before.join() === after.join()) continue
    const own = fixedIn(s.bookings, wd, time), h = s.pools?.[key]
    if (!h && !s.bookings.some((b) => [b, ...(b.prev ?? [])].some((x) => x.weekdays.includes(wd) && (x.times?.[wd] ?? x.time) === time))) continue
    if (own.length > after.length) return `A esa hora ya hay ${own.length} ${own.length === 1 ? 'turno fijo' : 'turnos fijos'} y no queda cancha para la clase.`
    const busy = [...s.singles.filter((x) => x.time === time).map((x) => ({ date: x.date, courts: [x.courtId] })), ...s.blocks.filter((x) => x.times.includes(time)).map((x) => ({ date: x.date, courts: x.courtIds }))].filter((x) => x.date >= today && fromIso(x.date).getDay() === wd)
    // Si solo se suma una cancha, no hay apuro: lo ya avisado y lo ya vendido no cambia
    const more = before.every((c) => after.includes(c))
    const from = more ? [iso(addDays(startOfWeek(), 7)), ...busy.map((x) => iso(addDays(fromIso(x.date), 1)))].sort().at(-1)! : today
    const free = after.filter((c) => !own.some((x) => x.lane === c)), as: Record<string, string> = {}
    for (const x of own) if (!after.includes(x.lane)) as[x.lane] = free.shift()!
    const pool: Pool = { from, courts: after, ...(Object.keys(as).length ? { as } : {}) }
    if (!more) for (const x of busy) for (const o of own) if (x.courts.length < COURTS.length && x.courts.includes(courtOfLane(o.lane, x.date, time, pool))) return `El ${fmtDay(x.date).toLowerCase()} a esa hora no hay cómo reacomodar a ${o.b.group}: la otra cancha ya está ocupada.`
    pools[key] = [...(h ?? [{ from: '', courts: before }]).filter((p) => p.from < from), pool]
  }
  return pools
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

/** Normaliza un teléfono, o null si no es válido.
    De Argentina: 10 dígitos (código de área de cualquier provincia + número), escrito con o sin 0, 15 o +54 9.
    De otro país: "+" y todos los dígitos (hay que escribirlo con + o 00 adelante). */
export function normPhone(raw: string) {
  let d = raw.replace(/\D/g, '')
  const plus = raw.trim().startsWith('+'), abroad = plus || d.startsWith('00')
  if (abroad && !plus) d = d.slice(2)
  if (abroad && !d.startsWith('54')) return /^[1-9]\d{7,14}$/.test(d) ? `+${d}` : null
  if (d.startsWith('54')) d = d.slice(2)
  if (d.startsWith('9') && d.length === 11) d = d.slice(1)
  if (d.startsWith('0')) d = d.slice(1)
  // 11 15 5555 0101 → 11 5555 0101
  const m = d.match(/^(\d{2,4})15(\d{6,8})$/)
  if (m && (m[1] + m[2]).length === 10) d = m[1] + m[2]
  // Los códigos de área argentinos son 11 o empiezan con 2 o 3 ("15 2345 6789" es un celular sin código de área)
  return /^(11|[23]\d)\d{8}$/.test(d) ? d : null
}
/** Códigos de área de 3 cifras; los demás (salvo el 11) son de 4, como 2966 o 3571. */
const AREA3 = new Set('220 221 223 230 236 237 249 260 261 263 264 266 280 291 294 297 298 299 336 341 342 343 345 348 351 353 358 362 364 370 376 379 380 381 383 385 387 388'.split(' '))
export const areaLen = (d: string) => (d.startsWith('11') ? 2 : AREA3.has(d.slice(0, 3)) ? 3 : 4)

/* ───────────── Código del grupo ───────────── */
// Sin letras ni números que se confundan (0/O, 1/I/L)
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
const newCode = (s: Pick<State, 'bookings' | 'singles'>) => makeCode((c) => s.bookings.some((b) => b.code === c) || s.singles.some((x) => x.code === c))
/** Un código de seis que todavía no se usó. */
export function makeCode(usado: (c: string) => boolean) {
  let c = ''
  do {
    const r = crypto.getRandomValues(new Uint32Array(6))
    c = Array.from(r, (n) => CODE_CHARS[n % CODE_CHARS.length]).join('')
  } while (usado(c))
  return c
}
/** Normaliza lo que escribe la persona: mayúsculas, sin espacios ni guiones. */
export const cleanCode = (raw: string) => raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6)
/** Para mostrar: K7P-2QM */
export const fmtCode = (c: string) => `${c.slice(0, 3)}-${c.slice(3)}`
/** Un turno único por su código. */
export const singleByCode = (singles: Single[], raw: string | null) => (raw ? singles.find((x) => !!x.code && x.code === cleanCode(raw)) : undefined)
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


/** Vacantes: lugares que alguien liberó ("me bajo") en las próximas 2 semanas. Es lo que ve quien entra con el código. */

// Cargar el estado recién acá: seed() usa funciones definidas más arriba
state = load()


/* ───────────── Grupo adentro del link ─────────────
 * La demo guarda los datos en cada celular. Para que el link de WhatsApp abra el grupo en otro
 * teléfono, el link lleva el turno (cancha, días, horarios, nombres y qué fechas que vienen ya están pagas, para que
 * nadie las pague de nuevo; nunca teléfonos ni montos). */
const b64 = {
  enc: (t: string) => btoa(String.fromCharCode(...new TextEncoder().encode(t))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''),
  dec: (t: string) => new TextDecoder().decode(Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))),
}
export const packGroup = (b: FixedBooking) =>
  b64.enc(JSON.stringify([b.group, b.courtId, b.weekdays, b.time, b.times ?? 0, [b.players[0].name, '', '', ''], b.createdAt, b.bookedAt ?? 0,
    turnDates(b, startOfWeek(), 5).filter((d) => slotDate(d, timeOn(b, d)) > new Date() && !missingParts(state.payments, b, d).length), b.lanes ?? 0]))
export function unpackGroup(code: string, packed: string): FixedBooking | null {
  try {
    const [group, courtId, weekdays, time, times, names, createdAt, bookedAt, paid, lanes] = JSON.parse(b64.dec(packed))
    const okTime = (t: unknown) => typeof t === 'string' && TIMES.includes(t)
    const okDay = (d: unknown) => Number.isInteger(d) && (d as number) >= 0 && (d as number) <= 6
    if (!/^[A-Z0-9]{6}$/.test(code) || typeof group !== 'string' || !COURTS.some((c) => c.id === courtId)) return null
    if (!Array.isArray(weekdays) || !weekdays.length || weekdays.length > 7 || !weekdays.every(okDay) || !okTime(time)) return null
    if (!Array.isArray(names) || names.length !== 4 || !names.every((n) => typeof n === 'string')) return null
    const own: Record<number, string> = {}
    if (times && typeof times === 'object') for (const [d, t] of Object.entries(times)) if (okDay(+d) && okTime(t)) own[+d] = t as string
    const lane: Record<number, string> = {}
    if (lanes && typeof lanes === 'object') for (const [d, c] of Object.entries(lanes)) if (okDay(+d) && COURTS.some((x) => x.id === c)) lane[+d] = c as string
    const at = typeof createdAt === 'string' && !Number.isNaN(+new Date(createdAt)) ? createdAt : new Date().toISOString()
    return {
      id: `b${code}`, code, courtId, weekdays, time, ...(Object.keys(own).length ? { times: own } : {}), ...(Object.keys(lane).length ? { lanes: lane } : {}), ...aNombre({ name: (names[0] || group).slice(0, 30), phone: '' }), createdAt: at, ...(typeof bookedAt === 'string' && !Number.isNaN(+new Date(bookedAt)) ? { bookedAt } : {}),
      ...(Array.isArray(paid) && paid.length ? { paid: paid.filter((d: unknown): d is string => typeof d === 'string' && /^\d{4}-\d\d-\d\d$/.test(d)).slice(0, 40) } : {}),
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
    const bl = blockAt(blocks, courtOn(b, d), d, timeOn(b, d))
    if (bl) { skipped.push({ date: d, reason: bl.reason }); continue }
    // R1-QA-9 · Un turno único ya vendido ocupa solo su fecha: el fijo arranca la semana siguiente
    if (singleAt(singles, courtOn(b, d), d, timeOn(b, d))) { skipped.push({ date: d, reason: 'turno único', single: true }); continue }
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
export const singlesNow = () => state.singles
/** Lo guardado en este momento (para volver a mirar justo antes de cobrar). */
export const stateNow = () => state
/** Grupo reservado en este celular (los importados por link y los de ejemplo tienen otro id). */
export const madeHere = (b: FixedBooking) => /^b\d{10,}$/.test(b.id)

/* ───────── MJ3-listas · Grupos desde el Panel: cambiar de titular y dar de baja el turno fijo ───────── */
/** Con cuántas faltas en el mismo mes se pierde el día (Lucas, 30/12). Se cuentan por día de la semana: si un grupo de lunes
 *  y jueves falta dos lunes, pierde los lunes y sigue con los jueves; un lunes y un jueves no liberan nada. */
export const FALTAS = 2
/** La regla en una frase, según si el grupo juega uno o varios días por semana. */
export const reglaFaltas = (dias: number) => dias > 1
  ? `Con ${FALTAS}\u00a0faltas el mismo día de la semana en un mes, se libera ese día y los demás siguen.` : `Con ${FALTAS}\u00a0faltas en el mismo mes se libera el turno fijo.`
const wdOf = (date: string) => fromIso(date).getDay()
/** "los lunes", "los sábados" */
export const losDias = (wd: number) => `los ${WEEKDAYS_LONG[wd].replace(/([^s])$/, '$1s')}`
/** Las faltas de este mes, de los días que el grupo todavía tiene. */
export const absencesOf = (s: Pick<State, 'absent'>, b: FixedBooking, month = iso(new Date())) =>
  Object.keys(s.absent ?? {}).filter((k) => k.startsWith(`${b.id}|${ymOf(month)}`)).map((k) => k.split('|')[1]).filter((d) => b.weekdays.includes(wdOf(d))).sort()
/** Las faltas que cuentan junto con una fecha: mismo mes y mismo día de la semana. */
export const absencesWith = (s: Pick<State, 'absent'>, b: FixedBooking, date: string) =>
  Object.keys(s.absent ?? {}).filter((k) => k.startsWith(`${b.id}|${ymOf(date)}`)).map((k) => k.split('|')[1]).filter((d) => wdOf(d) === wdOf(date)).sort()
/** Se puede marcar recién cuando el turno empezó, y solo si se jugaba (ni liberado ni suspendido). */
export const canMarkAbsent = (s: State, b: FixedBooking, date: string, now = new Date()) => slotDate(date, timeOn(b, date)) <= now && ['confirmed', 'late'].includes(turnStatus(s, b, date, now))
/** El grupo no vino: pierde esa fecha y lo pagado queda cobrado. Con la segunda falta de ese día en el mes se libera ese día,
 *  o el turno fijo entero si era el único. */
export function markAbsent(bookingId: string, date: string, on = true): 'marcada' | 'dia' | 'liberado' | null {
  const b = state.bookings.find((x) => x.id === bookingId), k = `${bookingId}|${date}`, wd = wdOf(date)
  if (!b || !!state.absent?.[k] === on || (on && !canMarkAbsent(state, b, date))) return null
  const { [k]: _, ...rest } = state.absent ?? {}
  set({ ...state, absent: on ? { ...rest, [k]: true } : rest, log: addLog({ kind: 'ajuste', bookingId, date, text: on ? `${b.group} no vino el ${fmtDay(date)} (falta ${absencesWith(state, b, date).length + 1})` : `${b.group} sí vino el ${fmtDay(date)}: se quitó la falta` }) })
  if (!on || absencesWith(state, b, date).length < FALTAS || !b.weekdays.includes(wd)) return 'marcada'
  if (b.weekdays.length > 1) { dropDay(b, wd, `por ${FALTAS} faltas en el mes`); return 'dia' }
  cancelBooking(bookingId, false, `por ${FALTAS} faltas en el mes`)
  return 'liberado'
}
/** El grupo pierde uno de sus días y sigue con los demás. Las fechas ya jugadas de ese día no cambian. */
function dropDay(b: FixedBooking, wd: number, why: string) {
  const now = new Date(), today = iso(now)
  // Rige desde hoy; si el turno de hoy es de ese día y ya empezó, desde mañana
  const until = wdOf(today) === wd && slotDate(today, timeOn(b, today)) <= now ? iso(addDays(now, 1)) : today
  const sin = (ds: number[]) => ds.filter((d) => d !== wd)
  const prev: Sched[] = []
  let cut = false
  for (const p of b.prev ?? []) {
    if (p.until <= until) { prev.push(p); continue }
    if (!cut) { cut = true; prev.push({ ...p, until }) }
    prev.push({ ...p, weekdays: sin(p.weekdays) })
  }
  if (!cut) prev.push({ until, courtId: b.courtId, weekdays: b.weekdays, time: b.time, ...(b.times ? { times: b.times } : {}), ...(b.lanes ? { lanes: b.lanes } : {}) })
  const weekdays = sin(b.weekdays), time = timeOfDay(b, weekdays[0]), courtId = laneOf(b, weekdays[0])
  const times = Object.fromEntries(weekdays.filter((d) => timeOfDay(b, d) !== time).map((d) => [d, timeOfDay(b, d)])) as Record<number, string>
  const lanes = Object.fromEntries(weekdays.filter((d) => laneOf(b, d) !== courtId).map((d) => [d, laneOf(b, d)])) as Record<number, string>
  const { times: _, lanes: __, ...rest } = b
  const next: FixedBooking = { ...rest, courtId, weekdays, time, prev, ...(Object.keys(times).length ? { times } : {}), ...(Object.keys(lanes).length ? { lanes } : {}) }
  const gone = (k: string) => { const [id, d] = k.split('|'); return id === b.id && d >= until && wdOf(d) === wd }
  const quedan = <T,>(o: Record<string, T>) => Object.fromEntries(Object.entries(o).filter(([k]) => !gone(k)))
  const back = owedBy(b, futurePaid(b).filter(([k]) => gone(k)))
  set({ ...state, bookings: state.bookings.map((x) => (x.id === b.id ? next : x)), subs: quedan(state.subs), freed: quedan(state.freed) as State['freed'], ...(back.length ? { owed: [...(state.owed ?? []), ...back] } : {}),
    log: addLog({ kind: 'ajuste', bookingId: b.id, text: `${b.group} pierde ${losDias(wd)} ${why} y sigue con ${scheduleText(next)}` }) })
}

/** Con cuánta anticipación se puede cambiar una fecha paga: no se devuelve y no cuenta como falta (Lucas, 30/12). */
export const AVISO_H = 24
/** Hasta cuántos días adelante se puede pasar (como el turno único). */
export const CAMBIO_DIAS = 14
export const canReschedule = (s: State, b: FixedBooking, date: string, now = new Date()) =>
  (turnStatus(s, b, date, now) === 'confirmed' && slotDate(date, timeOn(b, date)).getTime() - now.getTime() >= AVISO_H * 3600_000) ||
  // La cerró el club: se puede pasar a otro día aunque falte poco, mientras no se haya devuelto
  (turnStatus(s, b, date, now) === 'suspended' && !missingParts(s.payments, b, date).length && !b.paid?.includes(date) && !fechaResuelta(s, b.id, date))
export const freeCourtsAt = (s: State, date: string, time: string, now = new Date()) =>
  slotDate(date, time) > now ? COURTS.map((c) => c.id).filter((c) => !slotAt(s, c, date, time)) : []
/** Pasa una fecha paga a otro día y horario: el pago viaja con ella y la cancha también se sortea. El resto del turno fijo no cambia. */
export function reschedule(bookingId: string, date: string, to: { date: string; time: string }): Single | null {
  const b = state.bookings.find((x) => x.id === bookingId)
  if (!b || !canReschedule(state, b, date) || to.date > iso(addDays(new Date(), CAMBIO_DIAS))) return null
  const libres = freeCourtsAt(state, to.date, to.time)
  if (!libres.length) return null
  const keys = [0, 1, 2, 3].map((i) => payKey(b.id, date, i)), pays = keys.map((k) => state.payments[k]).filter(Boolean), amount = pays.reduce((n, p) => n + paidAmount(p, state.settings), 0)
  const x: Single = { id: `s${Date.now()}`, createdAt: new Date().toISOString(), courtId: libres[Math.floor(Math.random() * libres.length)], date: to.date, time: to.time, name: b.group, phone: titular(b).phone, price: amount, payment: { ...pays[0], amount } }
  const sin = <T,>(o: Record<string, T>) => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)))
  set({ ...state, payments: sin(state.payments), subs: sin(state.subs), freed: sin(state.freed) as State['freed'], singles: [...state.singles, x], moved: { ...state.moved, [`${b.id}|${date}`]: x.id },
    log: addLog({ kind: 'ajuste', bookingId, date, text: `${b.group} avisó y pasó el ${fmtDay(date)} ${timeOn(b, date)} al ${fmtDay(to.date)} ${to.time}` }) })
  return x
}

/** Pagos de fechas que no se van a jugar, para "Devolver o reprogramar". */
function owedBy(b: FixedBooking, pays: [string, Payment][]): Owed[] {
  const back = new Map<string, Owed>()
  for (const [k, p] of pays) {
    const date = k.split('|')[1], who = p.name || titular(b).name, id = `g|${b.id}|${date}|${who}|${p.method}`
    const cur = back.get(id)
    if (cur) cur.amount += paidAmount(p, state.settings)
    else back.set(id, { id, name: who, phone: b.players.find((x) => x.name === who)?.phone ?? '', amount: paidAmount(p, state.settings), method: p.method, what: `Turno fijo · ${fmtDay(date)} ${timeOn(b, date)}`, why: 'Baja del turno fijo', date })
  }
  return [...back.values()]
}
/** Da de baja un turno fijo: libera el horario desde hoy. Ningún cobro se borra (la caja no cambia):
 *  lo pagado de fechas que vienen no se devuelve; solo queda a resolver lo de una cancha cerrada por el club. Si `collectDebt`, antes cobra en efectivo lo que debe el titular. */
export function cancelBooking(bookingId: string, collectDebt: boolean, why = '') {
  const b = state.bookings.find((x) => x.id === bookingId)
  if (!b) return
  if (collectDebt) for (const d of debtsOf(state).filter((d) => d.bookingId === bookingId)) actions.collect(d, 'efectivo')
  const today = iso(new Date())
  const keep = (k: string) => !k.startsWith(`${bookingId}|`) || k.split('|')[1] < today
  // También lo que se pagó de fechas ya pasadas que no se jugaron por una cancha cerrada y nadie resolvió
  // Las fechas pagas que vienen se pierden: si cancela la persona no hay devolución (Lucas, 2/1/27)
  const back = owedOf(state).filter((o) => o.id.startsWith(`t|${b.id}|`)).map((o) => ({ ...o, id: o.id.replace(/^t/, 'g') }))
  const subsNext = Object.fromEntries(Object.entries(state.subs).filter(([k]) => keep(k)))
  const freed = Object.fromEntries(Object.entries(state.freed).filter(([k]) => keep(k))) as State['freed']
  try { localStorage.setItem(GONE, JSON.stringify([...goneBookings().filter((x) => x.id !== b.id), b])) } catch {}
  set({ ...state, bookings: state.bookings.filter((x) => x.id !== bookingId), subs: subsNext, freed, ...(back.length ? { owed: [...(state.owed ?? []), ...back] } : {}), log: addLog({ kind: 'baja', text: `Baja del turno fijo de ${b.group}${why ? ` ${why}` : ''} (${scheduleText(b)})${collectDebt ? ', con la deuda cobrada en efectivo' : ''}` }) })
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
  /** Salidas del período: devoluciones, y gastos y retiros anotados en la caja. */
  refunds: number; spent: number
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
      used[courtOn(b, d)] = (used[courtOn(b, d)] ?? 0) + 1
      expected += priceOn(s.settings, d)
      for (let i = 0; i < 4; i++) { const p = s.payments[payKey(b.id, d, i)]; if (p) collectedOfExpected += paidAmount(p, s.settings) }
    }
  }
  // Pagos de turnos fijos por día de cobro (aunque el turno sea de otro período)
  for (const p of Object.values(s.payments)) addPay(p, paidAmount(p, s.settings))
  const singles = { count: 0, paid: 0, amount: 0 }
  for (const x of s.singles) {
    addPay(x.payment, x.payment?.amount ?? x.price)
    if (!inR(x.date) || blockAt(s.blocks, x.courtId, x.date, x.time)) continue // cancha cerrada: no se juega ni se espera cobrar
    singles.count++; used[x.courtId] = (used[x.courtId] ?? 0) + 1; expected += x.price
    if (x.payment) { singles.paid++; singles.amount += x.payment.amount ?? x.price; collectedOfExpected += x.payment.amount ?? x.price }
  }
  for (const x of s.gone ?? []) addPay(x.payment, x.payment?.amount ?? x.price)
  const classes = { sessions: 0, students: 0, paid: 0, amount: 0 }
  for (const [key, list] of Object.entries(s.signups ?? {})) {
    const date = key.split('|')[1]
    const cp = classPriceOn(s.settings, date)
    for (const p of list) addPay(p.payment, p.payment?.amount ?? cp)
    const kk = classById(key.split('|')[0])
    if (!inR(date) || key.endsWith('|baja') || (kk && blockAt(s.blocks, kk.courtId, date, kk.time))) continue // quien se bajó con pago: la plata cuenta en caja, pero no es alumno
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
    turns: { expected: expected - classesExpected, collected: collectedOfExpected - classes.amount }, classesExpected,
    refunds: Object.values(s.resolved ?? {}).filter((x) => x.how === 'devuelto' && inR(iso(new Date(x.at)))).reduce((n, x) => n + x.amount, 0),
    spent: Object.entries(s.cash ?? {}).filter(([d]) => inR(d)).reduce((n, [, c]) => n + c.moves.reduce((m, x) => m + (x.kind === 'ingreso' ? 0 : x.amount), 0), 0) }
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
    return list.map((p) => ({ classKey: classKey(classId, date), klass: classById(classId), date, name: p.name, phone: p.phone, payment: p.payment }))
  })
}

/* ───────── R22 · Deshacer cobros, devoluciones y mover un grupo ───────── */
/** ¿El turno o la clase (90 min los dos) ya terminó? Hasta entonces se sigue viendo en Hoy y en Pagar. */
export const slotOver = (date: string, time: string, mins = 90, now = new Date()) => slotDate(date, time).getTime() + mins * 60_000 <= now.getTime()
export const slotLive = (date: string, time: string, mins = 90, now = new Date()) => slotDate(date, time) <= now && !slotOver(date, time, mins, now)

export type PayRef = { kind: 'turno'; key: string } | { kind: 'suelto'; id: string } | { kind: 'clase'; key: string; at: string }
/** Corre un cobro y devuelve qué pagos sumó, para poder deshacerlo. */
export function trackPays(run: () => void): PayRef[] {
  const a = state
  run()
  const out: PayRef[] = []
  for (const k of Object.keys(state.payments)) if (!a.payments[k]) out.push({ kind: 'turno', key: k })
  const had = new Set(a.singles.filter((x) => x.payment).map((x) => x.id))
  for (const x of state.singles) if (x.payment && !had.has(x.id)) out.push({ kind: 'suelto', id: x.id })
  for (const [key, list] of Object.entries(state.signups)) if (list !== a.signups[key]) for (const p of list) {
    if (p.payment && !a.signups[key]?.find((q) => q.at === p.at && q.name === p.name)?.payment) out.push({ kind: 'clase', key, at: `${p.at}|${p.name}` })
  }
  return out
}
/** Anula cobros: vuelven a figurar sin pagar y queda anotado en Movimientos. Devuelve el monto anulado. */
export function voidPays(refs: PayRef[]): number {
  let total = 0, who = '', what = ''
  const payments = { ...state.payments }, freed = { ...state.freed }, signups = { ...state.signups }
  let singles = state.singles, debe = state.debe
  const ahora = new Date()
  for (const r of refs) {
    if (r.kind === 'turno') {
      const p = payments[r.key]; if (!p) continue
      const [id, date] = r.key.split('|'), b = state.bookings.find((x) => x.id === id)
      total += paidAmount(p, state.settings); who = p.name ?? who; what = `turno fijo, ${fmtDay(date)}`
      delete payments[r.key]; if (p.freed) freed[r.key] = true
      // Con el plazo ya vencido queda debiendo (se corrige el cobro); no se libera como si nunca hubiera pagado
      if (b && turnLimit(b, date, state.settings) <= ahora) debe = { ...debe, [`${id}|${date}`]: true }
    } else if (r.kind === 'suelto') {
      const x = singles.find((y) => y.id === r.id); if (!x?.payment) continue
      total += x.payment.amount ?? x.price; who = x.name; what = `turno único del ${fmtDay(x.date)} ${x.time}`
      singles = singles.map((y) => { if (y.id !== r.id) return y; const { payment: _, espera, ...rest } = y
        // Si la cancha estaba guardada con un link, vuelve a estarlo, con el tiempo completo
        return espera && slotDate(y.date, y.time) > ahora ? { ...rest, espera: new Date(+ahora + ESPERA_MIN * 60_000).toISOString() } : rest })
    } else {
      const list = signups[r.key], i = list?.findIndex((p) => `${p.at}|${p.name}` === r.at) ?? -1
      if (i < 0 || !list[i].payment) continue
      total += list[i].payment!.amount ?? classPrice(state.settings); who = list[i].name; what = `clase del ${fmtDay(r.key.split('|')[1])}`
      signups[r.key] = list.map((p, j) => { if (j !== i) return p; const { payment: _, ...rest } = p; return rest })
    }
  }
  if (total) set({ ...state, payments, freed, signups, singles, ...(debe ? { debe } : {}), log: addLog({ kind: 'caja', text: `Se anuló el cobro de ${money(total)} a ${who} (${what})` }) })
  return total
}

/** Pagos ya hechos de fechas de un grupo que todavía no empezaron. */
export const futurePaid = (b: FixedBooking, now = new Date()) =>
  Object.entries(state.payments).filter(([k]) => { const [id, date] = k.split('|'); return id === b.id && !state.moved?.[`${id}|${date}`] && !fechaResuelta(state, id, date) && schedOn(b, date).weekdays.includes(fromIso(date).getDay()) && slotDate(date, timeOn(b, date)) > now })

/** Todo lo pagado que no se va a jugar y todavía no se resolvió: canchas cerradas, bajas de grupos, sueltos cancelados y clases. */
export function owedOf(s: State): Owed[] {
  const out = new Map<string, Owed>()
  const add = (o: Owed) => { const c = out.get(o.id); if (c) c.amount += o.amount; else out.set(o.id, { ...o }) }
  for (const o of s.owed ?? []) add(o)
  for (const x of s.gone ?? []) if (!x.perdida) add({ id: `s|${x.id}`, name: x.name, phone: x.phone, amount: x.payment?.amount ?? x.price, method: x.payment?.method ?? 'efectivo', what: `Turno único · ${fmtDay(x.date)} ${x.time}`, why: 'Turno cancelado', date: x.date })
  const byId = new Map(s.bookings.map((b) => [b.id, b]))
  if (s.blocks.length) for (const [k, p] of Object.entries(s.payments)) {
    const [id, date] = k.split('|'), b = byId.get(id)
    const bl = b && blockAt(s.blocks, courtOn(b, date), date, timeOn(b, date))
    if (!b || !bl || s.moved?.[`${id}|${date}`] || fechaResuelta(s, id, date)) continue
    const who = p.name || titular(b).name
    add({ id: `t|${id}|${date}|${who}|${p.method}`, name: who, phone: b.players.find((x) => x.name === who)?.phone ?? '', amount: paidAmount(p, s.settings), method: p.method, what: `Turno fijo · ${fmtDay(date)} ${timeOn(b, date)}`, why: `Cancha cerrada: ${bl.reason}`, date })
  }
  for (const x of s.singles) {
    const bl = x.payment && blockAt(s.blocks, x.courtId, x.date, x.time)
    if (bl) add({ id: `b|${x.id}`, name: x.name, phone: x.phone, amount: x.payment!.amount ?? x.price, method: x.payment!.method, what: `Turno único · ${fmtDay(x.date)} ${x.time}`, why: `Cancha cerrada: ${bl.reason}`, date: x.date })
  }
  for (const [key, list] of Object.entries(s.signups)) {
    const [cid, date] = key.split('|'), k = classById(cid), left = key.endsWith('|baja')
    const bl = !left && k && blockAt(s.blocks, k.courtId, date, k.time)
    if (!left && !bl) continue
    for (const p of list) if (p.payment) add({ id: `c|${key}|${p.at}|${p.name}`, name: p.name, phone: p.phone, amount: p.payment.amount ?? classPriceOn(s.settings, date), method: p.payment.method, what: `Clase${k ? ` de ${k.level.toLowerCase()}` : ''} · ${fmtDay(date)}${k ? ` ${k.time}` : ''}`, why: bl ? `Cancha cerrada: ${bl.reason}` : CLASSES.some((c) => c.id === cid) ? 'Se bajó de la clase' : 'Clase dada de baja', date })
  }
  return [...out.values()].filter((o) => !s.resolved?.[o.id]).sort((a, b) => a.date.localeCompare(b.date))
}
/** Saldos a favor que todavía no se usaron. */
export const creditsOf = (s: State): Owed[] => Object.entries(s.resolved ?? {}).filter(([, r]) => r.how === 'favor').map(([id, r]) => ({ ...r, id }))

/** A quién avisar de una cancha cerrada (con su WhatsApp). Solo turnos que todavía no terminaron. */
export type BlockHit = { key: string; name: string; phone: string; what: string; paid: number }
export function blockHits(s: State, bl: Omit<Block, 'id' | 'createdAt' | 'reason'>): BlockHit[] {
  const out: BlockHit[] = []
  const bare = { ...s, blocks: [] as Block[] }
  for (const c of bl.courtIds) for (const t of bl.times) {
    const court = COURTS.find((x) => x.id === c)!.name
    const b = s.bookings.find((x) => courtOn(x, bl.date) === c && timeOn(x, bl.date) === t && schedOn(x, bl.date).weekdays.includes(fromIso(bl.date).getDay()) && turnStatus(bare, x, bl.date) !== 'released' && !s.moved?.[`${x.id}|${bl.date}`] && (!x.createdAt || slotDate(bl.date, t) >= new Date(x.createdAt)))
    if (b) {
      const tit = titular(b), names = new Map<string, number>([[tit.name, 0]])
      for (const i of [0, 1, 2, 3]) { const p = s.payments[payKey(b.id, bl.date, i)]; if (p) { const n = p.name || tit.name; names.set(n, (names.get(n) ?? 0) + paidAmount(p, s.settings)) } }
      for (const [n, paid] of names) out.push({ key: `f${b.id}|${n}`, name: n, phone: b.players.find((x) => x.name === n)?.phone ?? '', what: `turno fijo · ${court} ${t}`, paid })
      continue
    }
    const x = singleAt(s.singles, c, bl.date, t)
    if (x) { out.push({ key: x.id, name: x.name, phone: x.phone, what: `turno único · ${court} ${t}`, paid: x.payment ? x.payment.amount ?? x.price : 0 }); continue }
    const k = classAt(c, bl.date, t)
    if (k) (s.signups[classKey(k.id, bl.date)] ?? []).forEach((p, i) => out.push({ key: `k${k.id}${i}`, name: p.name, phone: p.phone, what: `clase ${k.level.toLowerCase()} · ${court} ${t}`, paid: p.payment ? p.payment.amount ?? classPriceOn(s.settings, bl.date) : 0 }))
  }
  return out
}

/** La cancha libre a la misma hora para alguien de una cancha cerrada, o undefined si no queda (o si es una clase). */
export function otraLibre(s: State, bl: Block, h: BlockHit) {
  const b = h.key.startsWith('f') ? s.bookings.find((x) => h.key.startsWith(`f${x.id}|`)) : undefined, x = b ? undefined : s.singles.find((y) => y.id === h.key)
  if (b ? fechaResuelta(s, b.id, bl.date) : !x || s.resolved?.[`b|${x.id}`]) return undefined
  return freeCourtsAt(s, bl.date, b ? timeOn(b, bl.date) : x!.time)[0]
}
/** A cuántos se les puede dar otra cancha a la vez: a la misma hora compiten por las mismas canchas libres. */
export function cuantosPasan(s: State, bl: Block) {
  const by = new Map<string, number>()
  for (const h of blockHits(s, bl)) if (otraLibre(s, bl, h)) { const t = h.what.slice(-5); by.set(t, (by.get(t) ?? 0) + 1) }
  return [...by].reduce((n, [t, k]) => n + Math.min(k, freeCourtsAt(s, bl.date, t).length), 0)
}

/** Desde cuándo rige una mudanza de grupo: el lunes que viene (esta semana se juega como siempre). */
export const moveFrom = () => iso(addDays(startOfWeek(), 7))
/** Qué impide pasar un grupo a otro día u horario ('' si se puede). La cancha se sortea también en el horario nuevo. */
export function moveIssue(s: State, b: FixedBooking, fromWd: number, to: { weekday: number; time: string }): string {
  if (to.weekday === fromWd && to.time === timeOfDay(b, fromWd)) return ''
  if (to.weekday !== fromWd && b.weekdays.includes(to.weekday)) return `Ya juega los ${WEEKDAYS_LONG[to.weekday]}.`
  const x = freeLane(s, to.weekday, to.time, fromIso(moveFrom()), b.id)
  if (!x) return `El ${WEEKDAYS_LONG[to.weekday]} a las ${to.time} no queda ninguna cancha para un turno fijo.`
  if (x.after) return `El ${fmtDay(x.after.date).toLowerCase()} a las ${to.time} la cancha que le toca tiene un turno único de ${x.after.name}. Movelo primero.`
  return ''
}
/** Muda un turno fijo desde el lunes que viene. Lo ya jugado, sus deudas y sus pagos no cambian; los pagos de fechas que vienen pasan a la fecha nueva. */
export function moveBooking(bookingId: string, fromWd: number, to: { weekday: number; time: string }) {
  const b = state.bookings.find((x) => x.id === bookingId)
  if (!b || moveIssue(state, b, fromWd, to)) return false
  const lanes = Object.fromEntries(b.weekdays.map((wd) => (wd === fromWd ? [to.weekday, to.weekday === fromWd && to.time === timeOfDay(b, wd) ? laneOf(b, wd) : freeLane(state, to.weekday, to.time, fromIso(moveFrom()), b.id)!.lane] : [wd, laneOf(b, wd)]))) as Record<number, string>
  const until = moveFrom()
  const shift = ((to.weekday + 6) % 7) - ((fromWd + 6) % 7)
  // Lo que ya se devolvió se queda en su fecha y no vale como pago en el horario nuevo
  const devueltas = [...new Set(Object.keys(state.payments).filter((k) => k.startsWith(`${bookingId}|`)).map((k) => k.split('|')[1]))].filter((d) => d >= until && fromIso(d).getDay() === fromWd && fechaResuelta(state, bookingId, d))
  const newDate = (d: string) => (!devueltas.includes(d) && d >= until && fromIso(d).getDay() === fromWd ? iso(addDays(fromIso(d), shift)) : d)
  const move = <T,>(r: Record<string, T>): Record<string, T> => Object.fromEntries(Object.entries(r).map(([k, v]) => { const [id, d, i] = k.split('|'); return [id === bookingId ? payKey(id, newDate(d), +i) : k, v] }))
  const all = Object.fromEntries(b.weekdays.map((wd) => (wd === fromWd ? [to.weekday, to.time] : [wd, timeOfDay(b, wd)]))) as Record<number, string>
  const weekdays = Object.keys(all).map(Number), time = all[weekdays[0]]
  const times = Object.fromEntries(Object.entries(all).filter(([, t]) => t !== time)) as Record<number, string>
  const { times: _, lanes: __, prev: old = [], ...rest } = b
  // Dos mudanzas en la misma semana: el horario del medio nunca llegó a regir
  const prev = old.at(-1)?.until === until ? old : [...old, { until, courtId: b.courtId, weekdays: b.weekdays, time: b.time, ...(b.times ? { times: b.times } : {}), ...(b.lanes ? { lanes: b.lanes } : {}) }]
  const since = (p: Player): Player => ({ ...p, ...(p.since ? { since: newDate(p.since) } : {}) })
  const next: FixedBooking = { ...rest, courtId: lanes[weekdays[0]], ...(Object.values(lanes).some((x) => x !== lanes[weekdays[0]]) ? { lanes } : {}), weekdays, time, ...(Object.keys(times).length ? { times } : {}), prev, players: b.players.map(since) }
  set({ ...state, ...(devueltas.length ? { moved: { ...state.moved, ...Object.fromEntries(devueltas.map((d) => [`${bookingId}|${d}`, 'devuelto'])) } } : {}), bookings: state.bookings.map((x) => (x.id === bookingId ? next : x)), payments: move(state.payments), subs: move(state.subs), freed: move(state.freed),
    log: addLog({ kind: 'ajuste', bookingId, text: `${b.group} pasa de ${scheduleText(b)} a ${scheduleText(next)}, desde el ${fmtDay(until)}` }) })
  return true
}
/** Corrige el nombre o el WhatsApp del titular (sus pagos lo siguen). */
export function editTitular(bookingId: string, to: { name: string; phone: string }) {
  const b = state.bookings.find((x) => x.id === bookingId), p = b?.players[0]
  if (!b || !p) return
  const igual = p.name === to.name
  const payments = p.name && p.name !== to.name ? Object.fromEntries(Object.entries(state.payments).map(([k, v]) => [k, k.startsWith(`${bookingId}|`) && v.name === p.name ? { ...v, name: to.name } : v])) : state.payments
  set({ ...state, payments, bookings: state.bookings.map((x) => (x.id === bookingId ? { ...x, ...aNombre({ ...p, ...to }) } : x)),
    log: addLog({ kind: 'ajuste', bookingId, text: `Turno fijo de ${p.name}: datos actualizados${igual ? '' : ` (ahora a nombre de ${to.name})`}` }) })
}
/** Efectivo que tiene que haber en la caja de un día: apertura + cobros en efectivo + ingresos − gastos, retiros y devoluciones. */
export function cashOut(s: State, date: string) {
  const c = s.cash?.[date], sum = (k: CashMove['kind']) => (c?.moves ?? []).reduce((n, m) => n + (m.kind === k ? m.amount : 0), 0)
  const back = Object.values(s.resolved ?? {}).filter((r) => r.how === 'devuelto' && iso(new Date(r.at)) === date)
  const refunds = back.filter((r) => r.by === 'efectivo').reduce((n, r) => n + r.amount, 0)
  return { open: c?.open ?? 0, in: sum('ingreso'), out: sum('gasto') + sum('retiro'), refunds, back }
}

/** Cuántos turnos y clases se juegan un día (sin suspendidos ni liberados). La misma cuenta en el inicio, Hoy y la semana. */
export function dayCount(s: State, date: string) {
  const on = (st: TurnStatus) => st !== 'suspended' && st !== 'released'
  const ws = startOfWeek(fromIso(date))
  const fixed = s.bookings.flatMap((b) => allOccurrencesInWeek(b, ws).filter((d) => d === date && on(turnStatus(s, b, d))).map((d) => ({ time: timeOn(b, d), courtId: courtOn(b, d), who: b.group })))
  const singles = s.singles.filter((x) => x.date === date && !blockAt(s.blocks, x.courtId, x.date, x.time)).map((x) => ({ time: x.time, courtId: x.courtId, who: x.name }))
  const classes = CLASSES.filter((k) => k.weekday === fromIso(date).getDay() && !blockAt(s.blocks, k.courtId, date, k.time)).map((k) => ({ time: k.time, courtId: k.courtId, who: `clase con ${k.coach}` }))
  return { turns: fixed.length + singles.length, classes: classes.length, list: [...fixed, ...singles, ...classes].sort((a, b) => a.time.localeCompare(b.time) || a.courtId.localeCompare(b.courtId)) }
}
export const countText = (c: { turns: number; classes: number }) => {
  const t = c.turns ? `${c.turns} ${c.turns === 1 ? 'turno' : 'turnos'}` : '', k = c.classes ? `${c.classes} ${c.classes === 1 ? 'clase' : 'clases'}` : ''
  return [t, k].filter(Boolean).join(' y ') || 'sin turnos'
}
