import { addDays, fromIso, iso, normPhone, slotDate } from '../store'
import { dice, makeStore, today, uid, type Base, type Method } from './persist'

/* ───────── GIMNASIO ─────────
 * Turnos de 2 horas, de 8 a 22, con 15 lugares cada uno (Lucas, 29/12). Falta definir con Vivi si se paga por turno o por
 * mes: el sistema lleva las dos cosas a la vez. Precios de ejemplo. */
export const SLOTS = ['08:00', '10:00', '12:00', '14:00', '16:00', '18:00', '20:00']
export const SLOT_MIN = 120
export const slotEnd = (t: string) => `${String(+t.slice(0, 2) + 2).padStart(2, '0')}:00`
export const slotText = (t: string) => `${+t.slice(0, 2)} a ${+t.slice(0, 2) + 2}`

export type GymPay = { at: string; method: Method; amount: number }
export type Visit = { id: string; date: string; slot: string; name: string; phone: string; at: string; by: 'web' | 'club'; price: number; came?: boolean; pay?: GymPay }
export type Pass = { id: string; name: string; phone: string; from: string; until: string; pay: GymPay }
export type Closure = { id: string; date: string; slots: string[]; reason: string }
export type GymSettings = { capacity: number; days: number[]; priceTurn: number; priceMonth: number }
export type Gym = Base & { visits: Visit[]; passes: Pass[]; closures: Closure[]; settings: GymSettings }

const SETTINGS: GymSettings = { capacity: 15, days: [1, 2, 3, 4, 5, 6, 0], priceTurn: 8000, priceMonth: 45000 }
/** Un mes desde esa fecha, sin pasarse de mes: del 31/1 al 27/2, del 15/3 al 14/4. */
export function monthFrom(from: string) {
  const d = fromIso(from), y = d.getFullYear(), m = d.getMonth()
  const last = new Date(y, m + 2, 0).getDate()
  const next = new Date(y, m + 1, Math.min(d.getDate(), last))
  return iso(addDays(next, -1))
}

const NAMES = ['Sofía Herrera', 'Tomás Villalba', 'Camila Ríos', 'Nicolás Ferreyra', 'Julieta Paz', 'Bruno Acosta', 'Valentina Luna', 'Matías Godoy', 'Micaela Sosa', 'Franco Medina', 'Agustina Vera', 'Lautaro Ponce',
  'Carolina Díaz', 'Ignacio Molina', 'Rocío Campos', 'Ezequiel Bravo', 'Paula Quiroga', 'Santiago Leiva', 'Milagros Ojeda', 'Joaquín Arias', 'Daniela Funes', 'Gonzalo Peralta', 'Lucía Benítez', 'Facundo Roldán', 'Florencia Maidana', 'Emiliano Correa']
function seed(): Gym {
  const day = today(), now = new Date(), visits: Visit[] = []
  const people = NAMES.map((name, i) => ({ name, phone: `11 5555-0${String(300 + i)}` }))
  const passes: Pass[] = people.slice(0, 13).map((p, i) => {
    const from = iso(addDays(now, -(i < 2 ? 33 + i : 27 - i * 2)))
    return { ...p, id: `gp${i}`, from, until: monthFrom(from), pay: { at: slotDate(from, '10:05').toISOString(), method: (['efectivo', 'mercadopago', 'transferencia'] as Method[])[i % 3], amount: SETTINGS.priceMonth } }
  })
  const fill: Record<string, number> = { '08:00': 9, '10:00': 7, '12:00': 4, '14:00': 5, '16:00': 8, '18:00': 13, '20:00': 11 }
  for (let d = -7; d <= 6; d++) {
    const date = iso(addDays(now, d)), rnd = dice(`gym${date}`)
    for (const slot of SLOTS) {
      const n = d === 0 && slot === '18:00' ? 15 : Math.max(0, Math.min(15, Math.round(fill[slot] * (d > 0 ? Math.max(.25, .8 - d * .1) : 1) + rnd() * 4 - 2)))
      const start = slotDate(date, slot), off = Math.floor(rnd() * people.length)
      for (let i = 0; i < n; i++) {
        const p = people[(off + i * 7) % people.length]
        if (visits.some((v) => v.date === date && v.slot === slot && v.phone === p.phone)) continue
        const started = start <= now, came = started ? rnd() > .1 || (d === 0 && i < 3) : undefined
        const covered = passes.some((x) => x.phone === p.phone && x.from <= date && date <= x.until)
        const paid = came && !covered && !(d === 0 && i % 5 === 1)
        visits.push({ ...p, id: `gv${date}${slot}${i}`, date, slot, at: addDays(start, -1).toISOString(), by: rnd() > .3 ? 'web' : 'club', price: SETTINGS.priceTurn, came,
          pay: paid ? { at: new Date(Math.min(+now, +start + (i + 1) * 180_000)).toISOString(), method: (['efectivo', 'mercadopago', 'efectivo', 'tarjeta'] as Method[])[Math.floor(rnd() * 4)], amount: SETTINGS.priceTurn } : undefined })
      }
    }
  }
  return { day, visits, passes, closures: [], settings: SETTINGS }
}

const store = makeStore<Gym>('nexo46-gimnasio-v1', seed, (g) => Array.isArray(g.visits) && Array.isArray(g.passes) && Array.isArray(g.closures) && Number.isFinite(g.settings?.capacity) && Array.isArray(g.settings?.days))
export const useGym = store.use
export const gymNow = store.get

/* ── Cuentas ── */
export const phoneKey = (p: string) => normPhone(p) ?? p.replace(/\D/g, '')
export const visitsAt = (g: Gym, date: string, slot: string) => g.visits.filter((v) => v.date === date && v.slot === slot)
export const closedFor = (g: Gym, date: string, slot: string): string | null => {
  const c = g.closures.find((x) => x.date === date && x.slots.includes(slot))
  if (c) return c.reason || 'Cerrado'
  return g.settings.days.includes(fromIso(date).getDay()) ? null : 'El gimnasio no abre'
}
export const slotStart = (date: string, slot: string) => slotDate(date, slot)
export const slotOverAt = (date: string, slot: string, now: Date) => +slotDate(date, slot) + SLOT_MIN * 60_000 <= +now
export const slotOnAt = (date: string, slot: string, now: Date) => slotDate(date, slot) <= now && !slotOverAt(date, slot, now)
export const leftAt = (g: Gym, date: string, slot: string) => Math.max(0, g.settings.capacity - visitsAt(g, date, slot).length)
/** El turno en curso; si ahora no hay, el próximo de hoy. */
export const currentSlot = (now: Date) => SLOTS.find((s) => !slotOverAt(today(now), s, now)) ?? null
export const passOn = (g: Gym, phone: string, date: string) => { const k = phoneKey(phone); return k ? g.passes.find((p) => phoneKey(p.phone) === k && p.from <= date && date <= p.until) : undefined }
/** El último mes pago de cada persona. */
export function members(g: Gym) {
  const by = new Map<string, Pass>()
  for (const p of g.passes) { const k = phoneKey(p.phone) || p.name, o = by.get(k); if (!o || p.until > o.until) by.set(k, p) }
  return [...by.values()].sort((a, b) => a.until.localeCompare(b.until) || a.name.localeCompare(b.name))
}
export const owes = (g: Gym, v: Visit) => !!v.came && !v.pay && !passOn(g, v.phone, v.date)
export const gymDebts = (g: Gym) => g.visits.filter((v) => owes(g, v)).sort((a, b) => `${b.date}${b.slot}`.localeCompare(`${a.date}${a.slot}`))
export type GymIn = { id: string; kind: 'turno' | 'mes'; name: string; pay: GymPay; what: string }
export const gymIncome = (g: Gym, date: string): GymIn[] => [
  ...g.visits.filter((v) => v.pay && iso(new Date(v.pay.at)) === date).map((v) => ({ id: v.id, kind: 'turno' as const, name: v.name, pay: v.pay!, what: `Turno de ${slotText(v.slot)}` })),
  ...g.passes.filter((p) => iso(new Date(p.pay.at)) === date).map((p) => ({ id: p.id, kind: 'mes' as const, name: p.name, pay: p.pay, what: 'Mes de gimnasio' })),
].sort((a, b) => b.pay.at.localeCompare(a.pay.at))
export const gymTotal = (g: Gym, date: string) => gymIncome(g, date).reduce((n, x) => n + x.pay.amount, 0)

/* ── Cambios ── */
export type BookIssue = 'full' | 'dup' | 'over' | 'closed'
export function bookIssue(g: Gym, date: string, slot: string, phone: string, by: Visit['by'], now = new Date()): BookIssue | null {
  if (by === 'web' ? slotStart(date, slot) <= now : slotOverAt(date, slot, now) && date !== today(now)) return 'over'
  if (closedFor(g, date, slot)) return 'closed'
  const l = visitsAt(g, date, slot), k = phoneKey(phone)
  if (k && l.some((v) => phoneKey(v.phone) === k)) return 'dup'
  return l.length >= g.settings.capacity ? 'full' : null
}
export const ISSUE: Record<BookIssue, string> = {
  full: 'Se acaba de llenar. Elegí otro horario.', dup: 'Con ese WhatsApp ya hay un lugar en este turno.',
  over: 'Ese turno ya empezó. Elegí otro.', closed: 'Ese turno está cerrado. Elegí otro.',
}
export const gym = {
  book(x: { date: string; slot: string; name: string; phone: string; by: Visit['by'] }): { issue: BookIssue } | { visit: Visit } {
    const g = store.fresh(), issue = bookIssue(g, x.date, x.slot, x.phone, x.by)
    if (issue) return { issue }
    const visit: Visit = { ...x, id: uid(), at: new Date().toISOString(), price: g.settings.priceTurn }
    store.set({ ...g, visits: [...g.visits, visit] })
    return { visit }
  },
  /** La baja no toca lo ya cobrado: primero hay que anular ese cobro. */
  drop(id: string) {
    const g = store.fresh(), v = g.visits.find((x) => x.id === id)
    if (!v || v.pay) return null
    store.set({ ...g, visits: g.visits.filter((x) => x.id !== id) })
    return v
  },
  putBack(v: Visit) { const g = store.fresh(); const k = phoneKey(v.phone); if (g.visits.some((x) => x.id === v.id) || leftAt(g, v.date, v.slot) < 1 || closedFor(g, v.date, v.slot) || (k && visitsAt(g, v.date, v.slot).some((x) => phoneKey(x.phone) === k))) return false; store.set({ ...g, visits: [...g.visits, v] }); return true },
  came(id: string, came: boolean | undefined) { const g = store.fresh(); store.set({ ...g, visits: g.visits.map((v) => (v.id === id ? { ...v, came } : v)) }) },
  payVisit(id: string, method: Method) {
    const g = store.fresh(), v = g.visits.find((x) => x.id === id)
    if (!v || v.pay) return 0
    store.set({ ...g, visits: g.visits.map((x) => (x.id === id ? { ...x, came: true, pay: { at: new Date().toISOString(), method, amount: x.price } } : x)) })
    return v.price
  },
  /** Cobra un mes. Si todavía tiene días pagos, el mes nuevo arranca cuando termina el anterior. */
  payMonth(who: { name: string; phone: string }, method: Method): Pass {
    const g = store.fresh(), k = phoneKey(who.phone), t = today()
    const last = g.passes.filter((p) => k && phoneKey(p.phone) === k).sort((a, b) => b.until.localeCompare(a.until))[0]
    const from = last && last.until >= t ? iso(addDays(fromIso(last.until), 1)) : t
    const pass: Pass = { id: uid(), name: who.name, phone: who.phone, from, until: monthFrom(from), pay: { at: new Date().toISOString(), method, amount: g.settings.priceMonth } }
    store.set({ ...g, passes: [...g.passes, pass] })
    return pass
  },
  voidPay(kind: GymIn['kind'], id: string) {
    const g = store.fresh()
    if (kind === 'mes') {
      // Los meses que había pagado por adelantado se corren para atrás: no queda un hueco sin cubrir
      const x = g.passes.find((p) => p.id === id); if (!x) return
      const k = phoneKey(x.phone), moved = new Map<string, Pass>()
      let from = x.from, end = x.until
      for (const p of g.passes.filter((p) => p.id !== id && phoneKey(p.phone) === k && p.from > x.from).sort((a, b) => a.from.localeCompare(b.from))) {
        if (p.from !== iso(addDays(fromIso(end), 1))) break
        end = p.until; const until = monthFrom(from); moved.set(p.id, { ...p, from, until }); from = iso(addDays(fromIso(until), 1))
      }
      store.set({ ...g, passes: g.passes.filter((p) => p.id !== id).map((p) => moved.get(p.id) ?? p) }); return
    }
    store.set( { ...g, visits: g.visits.map((v) => (v.id === id ? { ...v, pay: undefined } : v)) })
  },
  settings(patch: Partial<GymSettings>) { const g = store.fresh(); store.set({ ...g, settings: { ...g.settings, ...patch } }) },
  close(date: string, slots: string[], reason: string) {
    const g = store.fresh()
    store.set({ ...g, closures: [...g.closures.map((c) => (c.date === date ? { ...c, slots: c.slots.filter((s) => !slots.includes(s)) } : c)).filter((c) => c.slots.length), { id: uid(), date, slots: [...slots].sort(), reason }] })
  },
  reopen(id: string) { const g = store.fresh(); store.set({ ...g, closures: g.closures.filter((c) => c.id !== id) }) },
  reset: store.reset,
}

/* Los turnos que se sacaron desde este celular */
const MINE = 'nexo46-gim-mios'
const mineIds = (): string[] => { try { const v = JSON.parse(localStorage.getItem(MINE) || '[]'); return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [] } catch { return [] } }
export const rememberVisit = (id: string) => { try { localStorage.setItem(MINE, JSON.stringify([...mineIds(), id].slice(-40))) } catch {} }
export const myVisits = (g: Gym, now: Date) => { const m = new Set(mineIds()); return g.visits.filter((v) => m.has(v.id) && !slotOverAt(v.date, v.slot, now)).sort((a, b) => `${a.date}${a.slot}`.localeCompare(`${b.date}${b.slot}`)) }
