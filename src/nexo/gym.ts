import { WEEKDAYS_LONG, WEEK_ORDER, addDays, cleanCode, fmtDay, fromIso, iso, makeCode, normPhone, slotDate } from '../store'
import { dice, makeStore, today, uid, type Base, type Method } from './persist'

/* ───────── GIMNASIO ─────────
 * Turnos de 2 horas, de 8 a 22, con 15 lugares cada uno (Lucas, 29/12). Se cobra por mes y cada persona elige su horario
 * (Lucas, 30/12). Lectura nuestra: es un horario fijo, los mismos días todas las semanas, y ese lugar queda guardado.
 * Primero se paga el mes, en la página o en el local, donde dan un código; recién con el mes pago se eligen los días y
 * quedan registrados (Lucas, 30/12).
 * Además está la profe, con turnos propios que se cargan en el Panel y dos precios: 3 veces por semana o de lunes a viernes
 * (Vivi, 2/1/27). El turno de una profe se guarda como "08:00-09:00@id": así lleva su hora adentro, y si se cambia en el
 * Panel se actualiza en los horarios de quienes ya lo tienen. */
export const SLOTS = ['08:00', '10:00', '12:00', '14:00', '16:00', '18:00', '20:00']
export const SLOT_MIN = 120
const idDe = (s: string) => s.split('@')[1] ?? ''
export const slotFrom = (s: string) => s.slice(0, 5)
export const slotEnd = (s: string) => (idDe(s) ? s.slice(6, 11) : `${String(+s.slice(0, 2) + 2).padStart(2, '0')}:00`)
const hora = (h: string) => `${+h.slice(0, 2)}${h.slice(3) === '00' ? '' : h.slice(2)}`
export const slotText = (s: string) => `${hora(slotFrom(s))} a ${hora(slotEnd(s))}`
/** Días que se guarda el lugar después de vencido el mes, para dar tiempo a renovar. */
export const GRACE = 5

/** Quien da turnos propios en el gimnasio. `precio3`: hasta 3 días por semana; `precio`: todos sus días. */
export type Profe = { id: string; name: string; precio3: number; precio: number }
export type Turno = { id: string; profe: string; from: string; to: string; days: number[]; cap: number }
/** Lo que se paga por mes: musculación (sin profe), o con una profe. `hasta`: cuántos días por semana; sin él, todos. */
export type Tipo = { profe?: string; hasta?: number }
export const VECES = 3
export const turnoKey = (t: Pick<Turno, 'id' | 'from' | 'to'>) => `${t.from}-${t.to}@${t.id}`

/** El horario fijo de una persona. `first`: su primera clase; hasta ese día se le guarda el lugar sin haber pagado. */
export type Plan = { id: string; name: string; phone: string; days: number[]; slot: string; since: string; first: string; at: string; by: 'web' | 'club' }
/** Alguien en un turno de un día. Con `plan`, es su horario fijo; sin `plan`, vino ese día aparte. */
export type Visit = { id: string; date: string; slot: string; name: string; phone: string; at: string; by: 'web' | 'club'; plan?: string; came?: boolean }
export type GymPay = { at: string; method: Method; amount: number }
export type Pass = Tipo & { id: string; name: string; phone: string; from: string; until: string; pay: GymPay; /** con esto entra a elegir sus días, desde cualquier celular */ code?: string; /** pagó y todavía no eligió: el mes empieza a correr con su primer día */ nuevo?: boolean }
export type Closure = { id: string; date: string; slots: string[]; reason: string; /** el día entero: también los turnos que se agreguen después */ todo?: boolean }
export type GymSettings = { capacity: number; days: number[]; priceMonth: number }
export type Gym = Base & { plans: Plan[]; visits: Visit[]; passes: Pass[]; closures: Closure[]; profes: Profe[]; turnos: Turno[]; settings: GymSettings; /** ya se le aplicó el cierre de sábado y domingo */ finde?: true }

const LAV = [1, 2, 3, 4, 5]
/* Sábado y domingo está cerrado (Lucas, 2/1/27) */
const SETTINGS: GymSettings = { capacity: 15, days: LAV, priceMonth: 60000 }
const PROFES: Profe[] = [{ id: 'mirta', name: 'Mirta Da Silva', precio3: 50000, precio: 60000 }]
const TURNOS: Turno[] = [['08:00', '09:00', 10], ['09:00', '10:00', 10], ['15:00', '16:00', 6], ['16:00', '17:00', 6]].map(([from, to, cap], i) => ({ id: `t${i + 1}`, profe: 'mirta', from: `${from}`, to: `${to}`, days: LAV, cap: +cap }))
/** Un mes desde esa fecha, sin pasarse de mes: del 31/1 al 27/2, del 15/3 al 14/4. */
export function monthFrom(from: string) {
  const d = fromIso(from), y = d.getFullYear(), m = d.getMonth()
  const last = new Date(y, m + 2, 0).getDate()
  const next = new Date(y, m + 1, Math.min(d.getDate(), last))
  return iso(addDays(next, -1))
}
const plus = (d: string, n: number) => iso(addDays(fromIso(d), n))
const dow = (d: string) => fromIso(d).getDay()

/** "lunes, miércoles y viernes", "lunes a viernes", "todos los días". */
export function daysText(days: number[]) {
  const l = WEEK_ORDER.filter((d) => days.includes(d))
  if (l.length === 7) return 'todos los días'
  const at = l.map((d) => WEEK_ORDER.indexOf(d))
  if (l.length > 3 && at[at.length - 1] - at[0] === l.length - 1) return `${WEEKDAYS_LONG[l[0]]} a ${WEEKDAYS_LONG[l[l.length - 1]]}`
  const n = l.map((d) => WEEKDAYS_LONG[d])
  return n.length < 2 ? n.join('') : `${n.slice(0, -1).join(', ')} y ${n[n.length - 1]}`
}
export const cap1 = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)
/** " con Mirta", o nada si es musculación. */
export const conProfe = (slot: string) => { const g = store.get(), x = profeDe(g, slot); return x ? ` con ${x.name.split(' ')[0]}` : '' }
export const planText = (p: { days: number[]; slot: string }) => `${cap1(daysText(p.days))}, de ${slotText(p.slot)}${conProfe(p.slot)}`

const A = ['Sofía', 'Tomás', 'Camila', 'Nicolás', 'Julieta', 'Bruno', 'Valentina', 'Matías', 'Micaela', 'Franco', 'Agustina', 'Lautaro', 'Carolina', 'Ignacio', 'Rocío', 'Ezequiel', 'Paula', 'Santiago', 'Milagros', 'Joaquín', 'Daniela', 'Gonzalo', 'Lucía', 'Facundo', 'Florencia']
const B = ['Herrera', 'Villalba', 'Ríos', 'Ferreyra', 'Paz', 'Acosta', 'Luna', 'Godoy', 'Sosa', 'Medina', 'Vera', 'Ponce', 'Díaz', 'Molina', 'Campos', 'Bravo', 'Quiroga', 'Leiva', 'Ojeda', 'Arias', 'Funes', 'Peralta', 'Benítez', 'Roldán', 'Maidana', 'Correa', 'Suárez', 'Navarro', 'Ibáñez']
const DAYS = [[1, 3, 5], [2, 4], [1, 3, 5], [2, 4], LAV, [1, 3], [2, 4], [3, 5]]
function seed(): Gym {
  const day = today(), now = new Date(), rnd = dice(`gym${day}`), wd = LAV.includes(now.getDay()) ? now.getDay() : 1
  const plans: Plan[] = [], passes: Pass[] = [], visits: Visit[] = []
  const add = (days: number[], slot: string, con = '') => {
    const i = plans.length, r = Math.floor(rnd() * 27)
    // Los primeros quedan con el mes vencido, por vencer o recién anotados: así el panel muestra todos los casos
    const ago = i === 3 ? 45 : i % 23 === 5 ? 32 : r
    const from = plus(day, -ago), nuevo = i % 31 === 9
    const next = Array.from({ length: 8 }, (_, k) => plus(day, k)).find((d) => days.includes(dow(d)) && slotStart(d, slot) > now) ?? day
    const p: Plan = { id: `gp${i}`, name: `${A[i % A.length]} ${B[(i * 5) % B.length]}`, phone: `11 5555-0${String(300 + i)}`, days, slot, since: nuevo ? day : plus(day, -60), first: nuevo ? next : plus(day, -60), at: now.toISOString(), by: rnd() > .4 ? 'web' : 'club' }
    plans.push(p)
    if (!nuevo) passes.push({ id: `gm${i}`, name: p.name, phone: p.phone, from, until: monthFrom(from), pay: { at: new Date(Math.min(+now, +slotDate(from, SLOTS[i % 7]) + 300_000)).toISOString(), method: (['tarjeta', 'tarjeta', 'efectivo', 'mercadopago'] as Method[])[i % 4], amount: con ? (days.length > VECES ? PROFES[0].precio : PROFES[0].precio3) : SETTINGS.priceMonth }, ...(con ? { profe: con, ...(days.length > VECES ? {} : { hasta: VECES }) } : {}) })
  }
  const want: Record<string, number> = { '08:00': 13, '10:00': 10, '12:00': 6, '14:00': 7, '16:00': 11, '18:00': 24, '20:00': 17 }
  for (const slot of SLOTS) {
    const top = slot === '18:00' ? 15 : 13, n = (d: number) => plans.filter((p) => p.slot === slot && p.days.includes(d)).length
    for (let i = 0; i < want[slot]; i++) { const d = DAYS[(i + SLOTS.indexOf(slot)) % DAYS.length]; if (d.every((x) => n(x) < top)) add(d, slot) }
    // Un horario completo hoy (o el lunes, si hoy no abre), para ver cómo se muestra
    if (slot === '18:00') while (n(wd) < 15) add([wd], slot)
  }
  TURNOS.forEach((x, k) => { for (let i = 0; i < [7, 5, 3, 4][k]; i++) add([[1, 3, 5], LAV, [2, 4], [1, 3, 5]][(i + k) % 4], turnoKey(x), x.profe) })
  for (let d = -7; d <= 0; d++) {
    const date = plus(day, d)
    for (const p of plans) {
      if (p.since > date || !p.days.includes(dow(date)) || slotStart(date, p.slot) > now) continue
      const come = rnd() > .12
      if (p.id === 'gp3' || (!come && d === 0)) continue
      visits.push({ id: `gv${date}${p.id}`, date, slot: p.slot, name: p.name, phone: p.phone, at: slotStart(date, p.slot).toISOString(), by: 'club', plan: p.id, came: come })
    }
  }
  // Pagó en el local y todavía no eligió: sirve para probar la entrada con código
  passes.push({ id: 'gmcod', name: 'Martina Suárez', phone: '11 5555-0299', from: day, until: monthFrom(day), code: 'GYM246', nuevo: true, pay: { at: new Date(Math.min(+now, +slotDate(day, '09:00'))).toISOString(), method: 'tarjeta', amount: SETTINGS.priceMonth } })
  return { day, plans, visits, passes, closures: [], profes: PROFES, turnos: TURNOS, settings: SETTINGS, finde: true }
}

/** Lo que ya estaba guardado en este aparato de antes de la profe: se le suman ella, sus turnos y el precio real de musculación. */
function sumaProfe(g: Gym) {
  if (!g || Array.isArray(g.profes) && Array.isArray(g.turnos)) return true
  g.profes = PROFES; g.turnos = TURNOS
  if (g.settings?.priceMonth === 45000) g.settings = { ...g.settings, priceMonth: SETTINGS.priceMonth }
  return true
}
/** Lo guardado de cuando se abría los siete días: cierra el fin de semana una sola vez, así se puede volver a abrir desde el Panel. */
function sinFinde(g: Gym) {
  if (!g || g.finde || !Array.isArray(g.plans) || !Array.isArray(g.settings?.days)) return true
  g.settings = { ...g.settings, days: g.settings.days.filter((d) => LAV.includes(d)) }
  if (!g.settings.days.length) g.settings.days = LAV
  g.plans = g.plans.map((p) => ({ ...p, days: p.days.filter((d) => LAV.includes(d)) })).filter((p) => p.days.length)
  g.finde = true
  return true
}
const store = makeStore<Gym>('nexo46-gimnasio-v3', seed, (g) => sumaProfe(g) && sinFinde(g) && Array.isArray(g.plans) && g.plans.every((p) => Array.isArray(p.days)) && Array.isArray(g.visits) && Array.isArray(g.passes) && Array.isArray(g.closures) && Number.isFinite(g.settings?.capacity) && Array.isArray(g.settings?.days))
export const useGym = store.use
export const gymNow = store.get

/* ── La profe y los precios ── */
export const turnoDe = (g: Gym, slot: string) => { const id = idDe(slot); return id ? g.turnos.find((t) => t.id === id) : undefined }
export const profeDe = (g: Gym, slot: string) => { const t = turnoDe(g, slot); return t && g.profes.find((p) => p.id === t.profe) }
export const capDe = (g: Gym, slot: string) => (idDe(slot) ? turnoDe(g, slot)?.cap ?? 0 : g.settings.capacity)
/** ¿Ese horario se da ese día de la semana? */
export const seDa = (g: Gym, day: number, slot: string) => g.settings.days.includes(day) && (!idDe(slot) || !!turnoDe(g, slot)?.days.includes(day))
export const slotsProfe = (g: Gym, profe: string) => g.turnos.filter((t) => t.profe === profe).map(turnoKey).sort()
export const slotsDe = (g: Gym, t: Tipo) => (t.profe ? slotsProfe(g, t.profe) : SLOTS)
export const todosSlots = (g: Gym) => [...SLOTS, ...g.turnos.map(turnoKey).sort()]
/** Los días que tienen algún horario. */
export const diasDe = (g: Gym, t: Tipo) => WEEK_ORDER.filter((d) => slotsDe(g, t).some((s) => seDa(g, d, s)))
export const profesCon = (g: Gym) => g.profes.filter((p) => g.turnos.some((t) => t.profe === p.id))
/** Lo que se puede pagar hoy: musculación y, con cada profe, 3 veces por semana o todos sus días. */
export const tipos = (g: Gym): Tipo[] => [{}, ...profesCon(g).flatMap((p): Tipo[] => (diasDe(g, { profe: p.id }).length > VECES ? [{ profe: p.id, hasta: VECES }, { profe: p.id }] : [{ profe: p.id, hasta: VECES }]))]
export const mismoTipo = (a: Tipo, b: Tipo) => (a.profe ?? '') === (b.profe ?? '') && (!a.profe || (a.hasta ?? 0) === (b.hasta ?? 0))
export const precioTipo = (g: Gym, t: Tipo) => { const p = t.profe ? g.profes.find((x) => x.id === t.profe) : undefined; return p ? (t.hasta ? p.precio3 : p.precio) : g.settings.priceMonth }
export const vecesTipo = (g: Gym, t: Tipo) => (t.hasta ? `${t.hasta} veces por semana` : cap1(daysText(diasDe(g, t))))
export const tipoText = (g: Gym, t: Tipo) => { const p = g.profes.find((x) => x.id === t.profe); return p ? `Con ${p.name.split(' ')[0]}, ${vecesTipo(g, t).toLowerCase().replace(/^lunes/, 'de lunes')}` : 'Musculación' }
const tipoDePlan = (g: Gym, slot: string, n: number): Tipo => { const t = turnoDe(g, slot); return t ? { profe: t.profe, ...(n > VECES ? {} : { hasta: VECES }) } : {} }
/** Lo que paga esa persona: lo de su último mes; si nunca pagó, lo que pide su horario o el turno al que vino. */
export function tipoDe(g: Gym, phone: string): Tipo {
  const l = lastPass(g, phone), k = phoneKey(phone), plan = k ? g.plans.find((p) => phoneKey(p.phone) === k) : undefined
  if (l) return l.profe ? { profe: l.profe, ...(l.hasta ? { hasta: l.hasta } : {}) } : {}
  if (plan) return tipoDePlan(g, plan.slot, plan.days.length)
  const v = k ? g.visits.filter((x) => phoneKey(x.phone) === k).sort((a, b) => b.date.localeCompare(a.date))[0] : undefined
  return v ? tipoDePlan(g, v.slot, 1) : {}
}
export const tipoVisita = (g: Gym, v: { phone: string; slot: string }) => (phoneKey(v.phone) ? tipoDe(g, v.phone) : tipoDePlan(g, v.slot, 1))
/** ¿Esos días y ese horario entran en lo que se paga? */
const entra = (g: Gym, t: Tipo, days: number[], slot: string) => (turnoDe(g, slot)?.profe ?? '') === (t.profe ?? '') && !!idDe(slot) === !!t.profe && (!t.hasta || days.length <= t.hasta)
/** Por qué no se le puede cobrar eso ahora. Cambiar a algo que no entra en su horario se hace al renovar. */
export function noCobra(g: Gym, phone: string, t: Tipo) {
  const k = phoneKey(phone), p = k ? heldPlans(g).find((x) => phoneKey(x.phone) === k) : undefined, l = lastPass(g, phone)
  return p && l && !entra(g, t, p.days, p.slot) && l.until > plus(today(), 3) ? `Tiene otro plan pago hasta el ${fmtDay(l.until).toLowerCase()}. Se cambia al renovar, desde 3 días antes.` : ''
}
/** Cambia de plan y su horario de ahora no le sirve: elige de nuevo. */
export const eligeOtra = (g: Gym, phone: string, t: Tipo) => { const k = phoneKey(phone), p = k ? heldPlans(g).find((x) => phoneKey(x.phone) === k) : undefined; return !!p && !entra(g, t, p.days, p.slot) }

/* ── Cuentas ── */
const keys = new Map<string, string>()
export const phoneKey = (p: string) => { let k = keys.get(p); if (k === undefined) { k = normPhone(p) ?? p.replace(/\D/g, ''); keys.set(p, k) } return k }
/** El mes pago más nuevo de cada persona, por teléfono. Se calcula una vez por cambio. */
const lastCache = new WeakMap<Pass[], Map<string, Pass>>()
function lasts(g: Gym) {
  let m = lastCache.get(g.passes)
  if (!m) { m = new Map(); for (const p of g.passes) { const k = phoneKey(p.phone), o = m.get(k); if (!o || p.until > o.until) m.set(k, p) } lastCache.set(g.passes, m) }
  return m
}
export const lastPass = (g: Gym, phone: string) => { const k = phoneKey(phone); return k ? lasts(g).get(k) : undefined }
export const passOn = (g: Gym, phone: string, date: string) => { const k = phoneKey(phone); return k ? g.passes.find((p) => p.from <= date && date <= p.until && phoneKey(p.phone) === k) : undefined }
/** ¿Tiene el lugar guardado? Con el mes pago (y unos días más para renovar), o recién anotado hasta su primera clase. */
export const holds = (g: Gym, p: Plan, t = today()) => { const l = lastPass(g, p.phone); return t <= p.first || (!!l && plus(l.until, GRACE) >= t) }
/** Hasta qué día se le guarda el lugar si no paga. */
export const heldUntil = (g: Gym, p: Plan) => { const l = lastPass(g, p.phone), a = l ? plus(l.until, GRACE) : ''; return a > p.first ? a : p.first }
const heldCache = new WeakMap<Gym, { t: string; list: Plan[] }>()
export function heldPlans(g: Gym) {
  const t = today(), c = heldCache.get(g)
  if (c?.t === t) return c.list
  const list = g.plans.filter((p) => holds(g, p, t)); heldCache.set(g, { t, list }); return list
}
/** Quiénes van a un turno: los de horario fijo más los que se anotaron solo por ese día. */
export function rosterAt(g: Gym, date: string, slot: string): Visit[] {
  const own = g.visits.filter((v) => v.date === date && v.slot === slot), d = dow(date), past = date < today()
  const fixed = (past ? g.plans.filter((p) => passOn(g, p.phone, date)) : heldPlans(g))
    .filter((p) => p.slot === slot && p.days.includes(d) && (past ? p.since : p.first) <= date && !g.visits.some((v) => v.date === date && (v.plan === p.id || (v.slot === slot && phoneKey(v.phone) !== '' && phoneKey(v.phone) === phoneKey(p.phone)))))
    .map((p): Visit => ({ id: `${p.id}@${date}`, date, slot, name: p.name, phone: p.phone, at: p.at, by: p.by, plan: p.id }))
  return [...own, ...fixed].sort((a, b) => a.name.localeCompare(b.name))
}
export const takenAt = (g: Gym, date: string, slot: string) => rosterAt(g, date, slot).filter((v) => v.came !== false).length
export const closedFor = (g: Gym, date: string, slot: string): string | null => {
  const c = g.closures.find((x) => x.date === date && (x.todo || x.slots.includes(slot)))
  if (c) return c.reason || 'Cerrado'
  if (idDe(slot) && !turnoDe(g, slot)) return 'Ese horario ya no se da'
  if (idDe(slot) && g.settings.days.includes(dow(date)) && !seDa(g, dow(date), slot)) return 'Ese día no se da'
  return g.settings.days.includes(dow(date)) ? null : 'El gimnasio no abre'
}
export function slotStart(date: string, slot: string) { return slotDate(date, slotFrom(slot)) }
export const slotOverAt = (date: string, slot: string, now: Date) => +slotDate(date, slotEnd(slot)) <= +now
export const slotOnAt = (date: string, slot: string, now: Date) => slotStart(date, slot) <= now && !slotOverAt(date, slot, now)
export const leftAt = (g: Gym, date: string, slot: string) => Math.max(0, capDe(g, slot) - takenAt(g, date, slot))
/** Lugares fijos que quedan un día de la semana a esa hora. Mira también a los anotados por un solo día más adelante. */
export function weekLeft(g: Gym, day: number, slot: string, except?: string) {
  if (!seDa(g, day, slot)) return 0
  const fixed = heldPlans(g).filter((p) => p.id !== except && p.slot === slot && p.days.includes(day)).length, t = today(), by = new Map<string, number>()
  for (const v of g.visits) if (!v.plan && v.slot === slot && v.date >= t && v.came !== false && dow(v.date) === day && !slotOverAt(v.date, slot, new Date())) by.set(v.date, (by.get(v.date) ?? 0) + 1)
  return Math.max(0, capDe(g, slot) - fixed - Math.max(0, ...by.values()))
}
export const roomFor = (g: Gym, days: number[], slot: string, except?: string) => days.length ? Math.min(...days.map((d) => weekLeft(g, d, slot, except))) : 0
/** La primera fecha en la que podría venir. */
export function firstDate(g: Gym, days: number[], slot: string, now = new Date()) {
  const t = today(now)
  for (let i = 0; i < 60; i++) { const d = plus(t, i); if (days.includes(dow(d)) && slotStart(d, slot) > now && !closedFor(g, d, slot)) return d }
  return null
}
/** El turno en curso; si ahora no hay, el próximo de hoy. */
export const currentSlot = (now: Date) => SLOTS.find((s) => !slotOverAt(today(now), s, now)) ?? null

export type Person = { key: string; name: string; phone: string; plan?: Plan; pass?: Pass; held: boolean }
/** Cada persona una sola vez: su horario y su último mes. Primero las que hay que mirar. */
export function people(g: Gym): Person[] {
  const by = new Map<string, Person>()
  for (const p of g.plans) by.set(phoneKey(p.phone) || p.id, { key: phoneKey(p.phone) || p.id, name: p.name, phone: p.phone, plan: p, pass: lastPass(g, p.phone), held: holds(g, p) })
  for (const [k, p] of lasts(g)) if (!by.has(k)) by.set(k, { key: k, name: p.name, phone: p.phone, pass: p, held: false })
  return [...by.values()].sort((a, b) => (a.pass?.until ?? '').localeCompare(b.pass?.until ?? '') || a.name.localeCompare(b.name))
}
/** Vino un día que ningún mes cubre. */
const owes = (g: Gym, v: Visit) => !!v.came && !passOn(g, v.phone, v.date) && !(phoneKey(v.phone) && (lastPass(g, v.phone)?.from ?? '') > v.date)
export type Debt = { key: string; name: string; phone: string; date: string; slot: string; visit: string }
/** Vinieron y todavía no pagaron el mes: una línea por persona, con la última vez que vino. */
export function gymDebts(g: Gym): Debt[] {
  const by = new Map<string, Debt>()
  for (const v of g.visits) { if (!owes(g, v)) continue; const key = phoneKey(v.phone) || v.id, o = by.get(key); if (!o || `${v.date}${v.slot}` > `${o.date}${o.slot}`) by.set(key, { key, name: v.name, phone: v.phone, date: v.date, slot: v.slot, visit: v.id }) }
  return [...by.values()].sort((a, b) => `${b.date}${b.slot}`.localeCompare(`${a.date}${a.slot}`))
}
export type GymIn = { id: string; name: string; pay: GymPay; what: string }
export const gymIncome = (g: Gym, date: string): GymIn[] => g.passes.filter((p) => iso(new Date(p.pay.at)) === date)
  .map((p) => ({ id: p.id, name: p.name, pay: p.pay, what: `Mes de gimnasio${p.profe ? ` con ${g.profes.find((x) => x.id === p.profe)?.name.split(' ')[0] ?? 'profe'}` : ''}` })).sort((a, b) => b.pay.at.localeCompare(a.pay.at))
export const gymTotal = (g: Gym, date: string) => gymIncome(g, date).reduce((n, x) => n + x.pay.amount, 0)

/* ── Cambios ── */
export type Issue = 'full' | 'dup' | 'over' | 'closed' | 'days' | 'mes' | 'plan'
export const ISSUE: Record<Issue, string> = {
  full: 'Ese horario se acaba de llenar. Elegí otro.', dup: 'Con ese WhatsApp ya hay un lugar guardado.',
  over: 'Ese turno ya terminó.', closed: 'Ese turno está cerrado.', days: 'Uno de esos días ya no se da ese horario. Elegí de nuevo.',
  mes: 'Primero hay que pagar el mes.', plan: 'Eso no entra en el mes que está pago. Se cambia de plan al renovar.',
}
const fits = (g: Gym, days: number[], slot: string, except?: string): Issue | null =>
  !days.length || days.some((d) => !seDa(g, d, slot)) ? 'days' : roomFor(g, days, slot, except) < 1 ? 'full' : null
export const gym = {
  /** Guarda el horario fijo de una persona. Uno por WhatsApp; si tenía uno que ya perdió, lo reemplaza. */
  join(x: { name: string; phone: string; days: number[]; slot: string; by: Plan['by'] }): { issue: Issue } | { plan: Plan } {
    const g = store.fresh(), k = phoneKey(x.phone), old = g.plans.find((p) => phoneKey(p.phone) === k)
    if (old && holds(g, old)) return { issue: 'dup' }
    const l = lastPass(g, x.phone), t = today()
    if (x.by === 'web' && (!l || l.until < t)) return { issue: 'mes' }
    if (l && !entra(g, tipoDe(g, x.phone), x.days, x.slot)) return { issue: 'plan' }
    const issue = fits(g, x.days, x.slot), first = firstDate(g, x.days, x.slot)
    if (issue || !first) return { issue: issue ?? 'closed' }
    const plan: Plan = { ...x, days: [...x.days].sort(), id: uid(), since: today(), first, at: new Date().toISOString() }
    // El mes corre desde su primer día, no desde el pago
    const passes = g.passes.map((p) => { if (p.id !== l?.id || !p.nuevo) return p; const { nuevo: _, ...q } = p; return first > q.from ? { ...q, from: first, until: monthFrom(first) } : q })
    store.set({ ...g, passes, plans: [...g.plans.filter((p) => p !== old), plan] })
    return { plan }
  },
  move(id: string, days: number[], slot: string): Issue | null {
    const g = store.fresh(), p = g.plans.find((x) => x.id === id), first = firstDate(g, days, slot)
    if (!p) return 'closed'
    if (lastPass(g, p.phone) && !entra(g, tipoDe(g, p.phone), days, slot)) return 'plan'
    const issue = fits(g, days, slot, id); if (issue || !first) return issue ?? 'closed'
    store.set({ ...g, plans: g.plans.map((x) => (x.id === id ? { ...x, days: [...days].sort(), slot, since: today(), first: lastPass(g, x.phone) && holds(g, x) ? today() : first } : x)) })
    return null
  },
  leave(id: string) { const g = store.fresh(), p = g.plans.find((x) => x.id === id); if (p) store.set({ ...g, plans: g.plans.filter((x) => x.id !== id) }); return p },
  /** Deshacer una baja o un cambio de horario, si el lugar sigue libre. */
  putPlan(p: Plan) {
    const g = store.fresh(), k = phoneKey(p.phone)
    if (g.plans.some((x) => x.id !== p.id && phoneKey(x.phone) === k) || (holds(g, p) && fits(g, p.days, p.slot, p.id))) return false
    store.set({ ...g, plans: [...g.plans.filter((x) => x.id !== p.id), p] }); return true
  },
  /** Alguien que viene solo ese día, fuera de su horario. */
  book(x: { date: string; slot: string; name: string; phone: string }): { issue: Issue } | { visit: Visit } {
    const g = store.fresh(), k = phoneKey(x.phone), l = rosterAt(g, x.date, x.slot)
    const issue: Issue | null = slotOverAt(x.date, x.slot, new Date()) && x.date !== today() ? 'over' : closedFor(g, x.date, x.slot) ? 'closed' : k && l.some((v) => phoneKey(v.phone) === k) ? 'dup' : leftAt(g, x.date, x.slot) < 1 ? 'full' : null
    if (issue) return { issue }
    const visit: Visit = { ...x, id: uid(), at: new Date().toISOString(), by: 'club' }
    store.set({ ...g, visits: [...g.visits, visit] })
    return { visit }
  },
  drop(id: string) { const g = store.fresh(), v = g.visits.find((x) => x.id === id && !x.plan); if (v) store.set({ ...g, visits: g.visits.filter((x) => x.id !== id) }); return v },
  putBack(v: Visit) { const g = store.fresh(), k = phoneKey(v.phone); if (g.visits.some((x) => x.id === v.id) || leftAt(g, v.date, v.slot) < 1 || closedFor(g, v.date, v.slot) || (k && rosterAt(g, v.date, v.slot).some((x) => phoneKey(x.phone) === k))) return false; store.set({ ...g, visits: [...g.visits, v] }); return true },
  /** Marca si vino. Los de horario fijo se anotan recién ahí; sacar la marca los deja como estaban. */
  came(v: Visit, came: boolean | undefined) {
    const g = store.fresh(), rest = g.visits.filter((x) => x.id !== v.id && !(v.plan && x.plan === v.plan && x.date === v.date && x.slot === v.slot))
    store.set({ ...g, visits: v.plan && came === undefined ? rest : [...rest, { ...v, came }] })
  },
  /** Cobra un mes. Si renueva a tiempo sigue desde el anterior; si no, desde la primera vez que vino sin pagar, su primera clase u hoy. */
  payMonth(who: { name: string; phone: string }, method: Method, visit?: string, /** si perdió su lugar y se llenó, paga igual y elige de nuevo */ elige = false, tipo?: Tipo): Pass | null {
    // Alguien anotado sin WhatsApp: al cobrarle, esa visita queda a su nombre y deja de figurar como deuda
    const g0 = store.fresh(), g = visit ? { ...g0, visits: g0.visits.map((v) => (v.id === visit && !v.phone ? { ...v, phone: who.phone } : v)) } : g0, t = today(), k = phoneKey(who.phone), last = lastPass(g, who.phone), plan = g.plans.find((p) => phoneKey(p.phone) === k)
    const perdido = !!plan && !holds(g, plan) && !!fits(g, plan.days, plan.slot, plan.id)
    const que = tipo ?? (visit && !phoneKey(g0.visits.find((v) => v.id === visit)?.phone ?? '') ? tipoVisita(g0, g0.visits.find((v) => v.id === visit)!) : tipoDe(g, who.phone))
    // Cambió de plan y su horario no entra: lo deja y elige de nuevo
    const cambia = !!plan && !entra(g, que, plan.days, plan.slot), deja = perdido || cambia
    if (!k || (perdido && !elige) || noCobra(g, who.phone, que)) return null
    const debt = g.visits.filter((v) => phoneKey(v.phone) === k && v.date >= plus(t, -30) && owes(g, v)).map((v) => v.date).sort()[0]
    const from = last && plus(last.until, GRACE) >= t ? plus(last.until, 1) : debt ?? (plan && plan.first > t ? plan.first : t)
    const pass: Pass = { id: uid(), name: who.name, phone: who.phone, from, until: monthFrom(from), pay: { at: new Date().toISOString(), method, amount: precioTipo(g, que) }, code: last?.code ?? makeCode((c) => g.passes.some((p) => p.code === c)), ...((!plan || deja) && !debt ? { nuevo: true } : {}), ...que }
    store.set({ ...g, plans: deja ? g.plans.filter((p) => p !== plan) : g.plans, passes: [...g.passes, pass] })
    return pass
  },
  voidPay(id: string) {
    const g = store.fresh(), x = g.passes.find((p) => p.id === id); if (!x) return
    // Los meses que había pagado por adelantado se corren para atrás: no queda un hueco sin cubrir
    const k = phoneKey(x.phone), moved = new Map<string, Pass>()
    let from = x.from, end = x.until
    for (const p of g.passes.filter((p) => p.id !== id && phoneKey(p.phone) === k && p.from > x.from).sort((a, b) => a.from.localeCompare(b.from))) {
      if (p.from !== plus(end, 1)) break
      end = p.until; const until = monthFrom(from); moved.set(p.id, { ...p, from, until }); from = plus(until, 1)
    }
    store.set({ ...g, passes: g.passes.filter((p) => p.id !== id).map((p) => moved.get(p.id) ?? p) })
  },
  settings(patch: Partial<GymSettings>) { const g = store.fresh(); store.set({ ...g, settings: { ...g.settings, ...patch } }) },
  profe(id: string, patch: Partial<Profe>) { const g = store.fresh(); store.set({ ...g, profes: g.profes.map((p) => (p.id === id ? { ...p, ...patch } : p)) }) },
  /** Agrega o cambia un turno de la profe. Si cambia la hora, se corre también en los horarios de quienes ya lo tienen. Devuelve qué está mal, o ''. */
  turno(x: Turno): string {
    const g = store.fresh(), old = g.turnos.find((t) => t.id === x.id)
    if (!x.days.length) return 'Elegí al menos un día.'
    if (x.to <= x.from) return 'Tiene que terminar después de empezar.'
    const choca = g.turnos.find((t) => t.id !== x.id && t.profe === x.profe && t.from < x.to && x.from < t.to && t.days.some((d) => x.days.includes(d)))
    if (choca) return `Se pisa con el turno de ${slotText(turnoKey(choca))}.`
    const a = old && turnoKey(old), b = turnoKey(x), t = today(), va = <T extends { slot: string }>(o: T): T => (o.slot === a ? { ...o, slot: b } : o)
    store.set({ ...g, turnos: old ? g.turnos.map((o) => (o === old ? x : o)) : [...g.turnos, x],
      ...(a && a !== b ? { plans: g.plans.map(va), visits: g.visits.map((v) => (v.date >= t ? va(v) : v)), closures: g.closures.map((c) => ({ ...c, slots: c.slots.map((s) => (s === a ? b : s)) })) } : {}) })
    return ''
  },
  /** Saca un turno, solo si nadie lo tiene. */
  sacarTurno(id: string) { const g = store.fresh(), x = g.turnos.find((t) => t.id === id); if (!x || enTurno(g, x).length) return undefined; store.set({ ...g, turnos: g.turnos.filter((t) => t.id !== id) }); return x },
  close(date: string, slots: string[], reason: string, todo = false) {
    const g = store.fresh()
    store.set({ ...g, closures: [...g.closures.map((c) => (c.date === date ? { ...c, slots: c.slots.filter((s) => !slots.includes(s)) } : c)).filter((c) => c.slots.length), { id: uid(), date, slots: [...slots].sort(), reason, ...(todo ? { todo } : {}) }] })
  },
  reopen(id: string) { const g = store.fresh(); store.set({ ...g, closures: g.closures.filter((c) => c.id !== id) }) },
  reset: store.reset,
}

/** Quiénes tienen guardado ese turno: los fijos y los anotados por un día más adelante. */
export function enTurno(g: Gym, t: Turno) {
  const k = turnoKey(t), hoy = today()
  return [...heldPlans(g).filter((p) => p.slot === k).map((p) => ({ name: p.name, phone: p.phone, days: p.days })), ...g.visits.filter((v) => !v.plan && v.slot === k && v.date >= hoy && v.came === undefined).map((v) => ({ name: v.name, phone: v.phone, days: [dow(v.date)] }))]
}
/** Pagó y le falta elegir días y horario. */
export const faltaElegir = (g: Gym, phone: string) => { const l = lastPass(g, phone); return !!l && l.until >= today() && !heldPlans(g).some((p) => phoneKey(p.phone) === phoneKey(phone)) }
/** El mes más nuevo de quien tiene ese código. */
export const byCode = (g: Gym, raw: string) => { const c = cleanCode(raw), p = c.length === 6 ? g.passes.find((x) => x.code === c) : undefined; return p && lastPass(g, p.phone) }

/* Los horarios que se guardaron desde este celular */
const MINE = 'nexo46-gim-horarios'
const mineIds = (): string[] => { try { const v = JSON.parse(localStorage.getItem(MINE) || '[]'); return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [] } catch { return [] } }
/* Y el mes pago que todavía no tiene horario */
const MES = 'nexo46-gim-mes'
export const rememberMes = (phone: string) => { try { localStorage.setItem(MES, phone) } catch {} }
export const myMes = (g: Gym) => { let p = ''; try { p = localStorage.getItem(MES) ?? '' } catch {} return p && faltaElegir(g, p) ? lastPass(g, p) : undefined }
export const rememberPlan = (id: string) => { try { localStorage.setItem(MINE, JSON.stringify([...mineIds().filter((x) => x !== id), id].slice(-10))) } catch {} }
export const myPlans = (g: Gym) => { const m = new Set(mineIds()); return g.plans.filter((p) => m.has(p.id)) }
