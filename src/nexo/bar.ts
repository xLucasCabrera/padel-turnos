import { addDays, iso } from '../store'
import { METHODS, dice, makeStore, today, uid, type Base, type Method } from './persist'

/* ───────── CONFITERÍA ─────────
 * Se pide en la barra, o desde el celular con el QR de la mesa y pago online. Acá se registra la venta con pocos toques. Adaptado del sistema de bar de Lucas:
 * el precio se copia al vender, el efectivo del cajón se compara al cerrar y nada se cobra con la caja cerrada.
 * Un pedido por QR existe solo si está pagado: entra junto con su venta (Lucas, 30/12). Carta y precios de ejemplo. */
export type Product = { id: string; name: string; desc: string; cat: string; price: number; on: boolean }
export type Line = { pid: string; name: string; price: number; qty: number }
export type PayPart = { method: Method; amount: number }
export type Sale = { id: string; num: number; at: string; lines: Line[]; total: number; pays: PayPart[]; caja: string; who?: string; void?: string; /** vino de la carta por QR */ order?: string }
export type OrderState = 'nuevo' | 'listo' | 'entregado' | 'anulado'
export type Order = { id: string; num: number; at: string; /** sin mesa: lo retira en la barra */ mesa?: number; name: string; lines: Line[]; total: number; sale: string; state: OrderState }
export type Tab = { id: string; name: string; at: string; lines: Line[] }
export type Move = { id: string; at: string; kind: 'gasto' | 'retiro' | 'ingreso'; amount: number; text: string }
export type Caja = { id: string; at: string; start: number; moves: Move[]; closed?: string; counted?: number; expected?: number; note?: string }
export type Bar = Base & { cats: string[]; products: Product[]; sales: Sale[]; tabs: Tab[]; cajas: Caja[]; next: number; orders?: Order[]; mesas?: number }

const P = (id: string, cat: string, name: string, desc: string, price: number, on = true): Product => ({ id, cat, name, desc, price, on })
const CATS = ['Cafetería', 'Bebidas', 'Para comer', 'Dulce']
const MENU: Product[] = [
  P('cafe', 'Cafetería', 'Café', 'Espresso en pocillo', 2800), P('cortado', 'Cafetería', 'Cortado', 'Con un toque de leche', 3000), P('cleche', 'Cafetería', 'Café con leche', 'Taza grande', 3500),
  P('capu', 'Cafetería', 'Capuchino', 'Con cacao', 4000), P('te', 'Cafetería', 'Té', 'Negro, verde o de hierbas', 2500),
  P('agua', 'Bebidas', 'Agua', 'Con o sin gas, 500 ml', 2000), P('isot', 'Bebidas', 'Isotónica', '500 ml', 3200), P('gase', 'Bebidas', 'Gaseosa', 'Lata', 2800), P('jugo', 'Bebidas', 'Jugo de naranja', 'Exprimido en el momento', 4200), P('cerv', 'Bebidas', 'Cerveza', 'Lata, 473 ml', 4500), P('licu', 'Bebidas', 'Licuado', 'Banana o frutilla, con leche', 4800),
  P('tost', 'Para comer', 'Tostado', 'Jamón y queso en pan de miga', 6500), P('sand', 'Para comer', 'Sándwich de milanesa', 'Con lechuga y tomate', 9500), P('papas', 'Para comer', 'Papas fritas', 'Para compartir', 6000), P('bowl', 'Para comer', 'Ensalada', 'Pollo, huevo y verdes', 8800, false),
  P('media', 'Dulce', 'Medialuna', 'De manteca', 1300), P('alfa', 'Dulce', 'Alfajor de maicena', 'Con dulce de leche', 2200), P('budin', 'Dulce', 'Budín', 'Porción, limón o banana', 3000), P('barra', 'Dulce', 'Barrita de cereal', '', 1800),
]
export const sum = (l: Line[]) => l.reduce((n, x) => n + x.price * x.qty, 0)
export const units = (l: Line[]) => l.reduce((n, x) => n + x.qty, 0)

const MESAS = 8
export const orderWho = (o: Pick<Order, 'mesa' | 'name'>) => (o.mesa ? `Mesa ${o.mesa}, ${o.name}` : `${o.name}, retira en la barra`)
export const ordersOf = (b: Bar) => b.orders ?? []
export const mesasOf = (b: Bar) => b.mesas ?? MESAS
/** Los que esperan: primero lo que falta preparar, y siempre el más viejo arriba. */
export const waiting = (b: Bar) => ordersOf(b).filter((o) => o.state === 'nuevo' || o.state === 'listo').sort((a, c) => (a.state === c.state ? a.at.localeCompare(c.at) : a.state === 'nuevo' ? -1 : 1))

function seed(): Bar {
  const day = today(), now = new Date(), sales: Sale[] = [], cajas: Caja[] = []
  const pop = ['cafe', 'cafe', 'cleche', 'cleche', 'cortado', 'media', 'media', 'media', 'agua', 'agua', 'isot', 'isot', 'gase', 'cerv', 'cerv', 'tost', 'tost', 'papas', 'jugo', 'alfa', 'licu', 'sand']
  let num = 1
  for (let d = -7; d <= 0; d++) {
    const base = addDays(now, d), date = iso(base), rnd = dice(`bar${date}`), id = `c${date}`
    const at = (min: number) => { const x = new Date(base); x.setHours(8, 0, 0, 0); return new Date(+x + min * 60_000) }
    // Hoy la caja ya está abierta, aunque la demo se mire de madrugada
    const open = d === 0 && at(0) > now ? new Date(+now - 60_000) : at(0)
    const caja: Caja = { id, at: open.toISOString(), start: 40000, moves: [] }
    const n = 26 + Math.floor(rnd() * 14)
    for (const m of Array.from({ length: n }, () => Math.floor(Math.pow(rnd(), .75) * 14.5 * 60)).sort((a, b) => a - b)) {
      if (at(m) > now) break
      const lines: Line[] = []
      for (let k = 1 + Math.floor(rnd() * 2.6); k > 0; k--) {
        const pid = pop[Math.floor(rnd() * pop.length)], p = MENU.find((x) => x.id === pid)!, had = lines.find((l) => l.pid === p.id), q = p.id === 'media' || p.id === 'cerv' ? 2 : 1
        if (had) had.qty++; else lines.push({ pid: p.id, name: p.name, price: p.price, qty: q })
      }
      const r = rnd(), method: Method = r < .38 ? 'efectivo' : r < .75 ? 'mercadopago' : r < .92 ? 'tarjeta' : 'transferencia'
      sales.push({ id: `v${num}`, num: num++, at: at(m).toISOString(), lines, total: sum(lines), pays: [{ method, amount: sum(lines) }], caja: id })
    }
    if (at(190) < now) caja.moves.push({ id: `m${date}`, at: at(190).toISOString(), kind: 'gasto', amount: 14500, text: 'Panadería' })
    cajas.push(caja)
    if (d < 0) { caja.closed = at(15 * 60).toISOString(); const e = cashOf({ sales } as Bar, caja); caja.expected = e; caja.counted = e - (d === -3 ? 1500 : 0); if (d === -3) caja.note = 'Faltó anotar un vuelto' }
  }
  const L = (pid: string, qty: number): Line => { const p = MENU.find((x) => x.id === pid)!; return { pid, name: p.name, price: p.price, qty } }
  const ago = (m: number) => new Date(+now - m * 60_000).toISOString()
  const orders: Order[] = [], hoy = cajas[cajas.length - 1]
  const pide = (m: number, name: string, mesa: number | undefined, state: OrderState, lines: Line[]) => {
    const at = new Date(Math.max(+new Date(hoy.at), +now - m * 60_000)).toISOString(), id = `o${num}`, total = sum(lines)
    sales.push({ id: `v${num}`, num, at, lines, total, pays: [{ method: 'mercadopago', amount: total }], caja: hoy.id, who: orderWho({ mesa, name }), order: id })
    orders.push({ id, num, at, mesa, name, lines, total, sale: `v${num}`, state }); num++
  }
  pide(9, 'Martina', undefined, 'listo', [L('licu', 2)]); pide(4, 'Diego', 5, 'nuevo', [L('tost', 2), L('gase', 2)])
  return { day, cats: CATS, products: MENU, sales, cajas, next: num, orders, mesas: MESAS, tabs: [{ id: 't1', name: 'Cancha 2, Ramiro', at: ago(34), lines: [L('cerv', 4), L('papas', 1)] }, { id: 't2', name: 'Mesa de la ventana', at: ago(12), lines: [L('cleche', 2), L('media', 4)] }] }
}

/* ── Cuentas ── */
export const live = (s: Sale) => !s.void
export const salesOf = (b: Pick<Bar, 'sales'>, c: Caja) => b.sales.filter((s) => s.caja === c.id && live(s))
export const byMethod = (list: Sale[]) => Object.fromEntries(METHODS.map((m) => [m.id, list.filter(live).reduce((n, s) => n + s.pays.reduce((t, p) => t + (p.method === m.id ? p.amount : 0), 0), 0)])) as Record<Method, number>
export const movesOf = (c: Caja, k: Move['kind']) => c.moves.reduce((n, m) => n + (m.kind === k ? m.amount : 0), 0)
/** Lo que tiene que haber en el cajón: arranque + efectivo cobrado + ingresos − gastos − retiros. */
export function cashOf(b: Pick<Bar, 'sales'>, c: Caja) { return c.start + byMethod(salesOf(b, c)).efectivo + movesOf(c, 'ingreso') - movesOf(c, 'gasto') - movesOf(c, 'retiro') }

const store = makeStore<Bar>('nexo46-confiteria-v1', seed, (b) => [b.cats, b.products, b.sales, b.tabs, b.cajas].every(Array.isArray) && Number.isFinite(b.next))
export const useBar = store.use
export const barNow = store.get
export const openCaja = (b: Bar) => b.cajas.find((c) => !c.closed)
export const salesOn = (b: Bar, date: string) => b.sales.filter((s) => iso(new Date(s.at)) === date).sort((a, c) => c.at.localeCompare(a.at))
export const barTotal = (b: Bar, date: string) => salesOn(b, date).filter(live).reduce((n, s) => n + s.total, 0)
export function ranking(list: Sale[]) {
  const m = new Map<string, { pid: string; name: string; qty: number; amount: number }>()
  for (const s of list) if (live(s)) for (const l of s.lines) { const o = m.get(l.pid) ?? { pid: l.pid, name: l.name, qty: 0, amount: 0 }; o.qty += l.qty; o.amount += l.qty * l.price; m.set(l.pid, o) }
  return [...m.values()].sort((a, b) => b.qty - a.qty || b.amount - a.amount)
}
/** Los que más salen en los últimos 7 días: van primero para vender con un toque. */
export function favorites(b: Bar, n = 8) {
  const since = iso(addDays(new Date(), -7)), r = ranking(b.sales.filter((s) => s.at >= since)).map((x) => x.pid)
  const on = b.products.filter((p) => p.on), pos = (id: string) => { const i = r.indexOf(id); return i < 0 ? 999 : i }
  return [...on].sort((a, c) => pos(a.id) - pos(c.id)).slice(0, n)
}

export const plain = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')

/** Con dos pantallas abiertas: la cuenta ya no está, o tiene otra cosa que cuando se abrió acá. */
export type Clash = 'gone' | 'changed'
const clash = (b: Bar, id: string, base?: Line[]): Clash | null => { const t = b.tabs.find((x) => x.id === id); return !t ? 'gone' : base && JSON.stringify(base) !== JSON.stringify(t.lines) ? 'changed' : null }
/** Lo que se tocó acá, puesto sobre lo que hay ahora en la cuenta. */
export function rebase(base: Line[], mine: Line[], theirs: Line[]) {
  const same = (a: Line) => (l: Line) => l.pid === a.pid && l.price === a.price
  let out = theirs
  for (const l of [...mine, ...base.filter((x) => !mine.some(same(x)))]) {
    const d = (mine.find(same(l))?.qty ?? 0) - (base.find(same(l))?.qty ?? 0)
    if (d) out = bump(out, { id: l.pid, name: l.name, price: l.price }, d)
  }
  return out
}

/* ── Cambios ── */
export const bar = {
  /** Registra la venta entera o no guarda nada: caja cerrada, pago que no suma, o cuenta cobrada o cambiada en otra pantalla. */
  sell(lines: Line[], pays: PayPart[], who?: string, tab?: string, base?: Line[]): Sale | Clash | 'caja' {
    const b = store.fresh(), c = openCaja(b), total = sum(lines)
    const parts = pays.filter((p) => p.amount > 0)
    if (!c || !lines.length || total <= 0 || parts.reduce((n, p) => n + p.amount, 0) !== total) return 'caja'
    const bad = tab && clash(b, tab, base); if (bad) return bad
    const sale: Sale = { id: uid(), num: b.next, at: new Date().toISOString(), lines: lines.map((l) => ({ ...l })), total, pays: parts, caja: c.id, ...(who ? { who } : {}) }
    store.set({ ...b, next: b.next + 1, sales: [...b.sales, sale], tabs: tab ? b.tabs.filter((t) => t.id !== tab) : b.tabs })
    return sale
  },
  /** Pedido por QR ya pagado: guarda la venta y el pedido juntos, o nada. Si la barra cerró o cambió la carta, no se cobra. */
  order(lines: Line[], name: string, mesa?: number): Order | 'caja' | 'carta' {
    const b = store.fresh(), c = openCaja(b), total = sum(lines)
    if (!c) return 'caja'
    if (!lines.length || lines.some((l) => !b.products.some((p) => p.id === l.pid && p.on && p.price === l.price))) return 'carta'
    const id = uid(), at = new Date().toISOString(), copy = lines.map((l) => ({ ...l }))
    const sale: Sale = { id: uid(), num: b.next, at, lines: copy, total, pays: [{ method: 'mercadopago', amount: total }], caja: c.id, who: orderWho({ mesa, name }), order: id }
    const o: Order = { id, num: b.next, at, mesa, name, lines: copy, total, sale: sale.id, state: 'nuevo' }
    store.set({ ...b, next: b.next + 1, sales: [...b.sales, sale], orders: [...ordersOf(b), o] })
    return o
  },
  /** Un pedido anulado no vuelve: su venta ya se anuló. */
  orderState(id: string, state: 'nuevo' | 'listo' | 'entregado') { const b = store.fresh(), o = ordersOf(b).find((x) => x.id === id); if (!o || o.state === 'anulado') return false; store.set({ ...b, orders: ordersOf(b).map((x) => (x.id === id ? { ...x, state } : x)) }); return true },
  mesas(n: number) { const b = store.fresh(); store.set({ ...b, mesas: Math.max(1, Math.min(60, n)) }) },
  /** Solo se puede corregir una venta mientras su caja sigue abierta. */
  editable: (b: Bar, s: Sale) => !s.void && !!b.cajas.find((c) => c.id === s.caja && !c.closed),
  voidSale(id: string) {
    const b = store.fresh(), s = b.sales.find((x) => x.id === id)
    if (!s || !bar.editable(b, s)) return false
    store.set({ ...b, sales: b.sales.map((x) => (x.id === id ? { ...x, void: new Date().toISOString() } : x)), orders: ordersOf(b).map((o) => (o.sale === id ? { ...o, state: 'anulado' as const } : o)) }); return true
  },
  setMethod(id: string, method: Method) {
    const b = store.fresh(), s = b.sales.find((x) => x.id === id)
    if (!s || s.order || !bar.editable(b, s)) return false
    store.set({ ...b, sales: b.sales.map((x) => (x.id === id ? { ...x, pays: [{ method, amount: x.total }] } : x)) }); return true
  },
  setPays(id: string, pays: PayPart[]) { const b = store.fresh(), s = b.sales.find((x) => x.id === id); if (!s || !bar.editable(b, s)) return false; store.set({ ...b, sales: b.sales.map((x) => (x.id === id ? { ...x, pays } : x)) }); return true },
  /** Deja anotado para cobrar después. Con `id`, reemplaza lo que tenía esa cuenta. */
  saveTab(name: string, lines: Line[], id?: string, base?: Line[]): Clash | null {
    const b = store.fresh(), had = !!id, bad = id && clash(b, id, base)
    if (bad) return bad
    store.set({ ...b, tabs: had ? b.tabs.map((t) => (t.id === id ? { ...t, name, lines } : t)) : [...b.tabs, { id: uid(), name, lines, at: new Date().toISOString() }] }); return null
  },
  dropTab(id: string) { const b = store.fresh(); store.set({ ...b, tabs: b.tabs.filter((t) => t.id !== id) }) },
  putTab(t: Tab) { const b = store.fresh(); if (!b.tabs.some((x) => x.id === t.id)) store.set({ ...b, tabs: [...b.tabs, t] }) },
  open(start: number) { const b = store.fresh(); if (openCaja(b)) return false; store.set({ ...b, cajas: [...b.cajas, { id: uid(), at: new Date().toISOString(), start, moves: [] }] }); return true },
  move(kind: Move['kind'], amount: number, text: string) {
    const b = store.fresh(), c = openCaja(b)
    if (!c || !(amount > 0)) return false
    store.set({ ...b, cajas: b.cajas.map((x) => (x.id === c.id ? { ...x, moves: [...x.moves, { id: uid(), at: new Date().toISOString(), kind, amount, text }] } : x)) }); return true
  },
  dropMove(id: string) { const b = store.fresh(); store.set({ ...b, cajas: b.cajas.map((c) => (c.closed ? c : { ...c, moves: c.moves.filter((m) => m.id !== id) })) }) },
  close(counted: number, note: string) {
    const b = store.fresh(), c = openCaja(b)
    if (!c) return null
    const done: Caja = { ...c, closed: new Date().toISOString(), counted, expected: cashOf(b, c), note: note.trim() || undefined }
    store.set({ ...b, cajas: b.cajas.map((x) => (x.id === c.id ? done : x)) }); return done
  },
  reopen(id: string) { const b = store.fresh(); if (openCaja(b)) return false; store.set({ ...b, cajas: b.cajas.map((c) => (c.id === id ? { id: c.id, at: c.at, start: c.start, moves: c.moves } : c)) }); return true },
  saveProduct(p: Product) { const b = store.fresh(); store.set({ ...b, products: b.products.some((x) => x.id === p.id) ? b.products.map((x) => (x.id === p.id ? p : x)) : [...b.products, p] }) },
  dropProduct(id: string) { const b = store.fresh(); store.set({ ...b, products: b.products.filter((p) => p.id !== id) }) },
  /** Devuelve la sección que quedó: “bebidas” y “Bebidas” son la misma. */
  addCat(name: string) { const b = store.fresh(), had = b.cats.find((c) => plain(c) === plain(name)); if (had) return had; store.set({ ...b, cats: [...b.cats, name] }); return name },
  dropCat(name: string) { const b = store.fresh(); if (b.products.some((p) => p.cat === name)) return false; store.set({ ...b, cats: b.cats.filter((c) => c !== name) }); return true },
  reset: store.reset,
}
/** Suma o resta en un pedido sin tocar el original. En cero, el renglón se va. Si el precio cambió, lo nuevo va en otro renglón. */
export function bump(lines: Line[], p: Pick<Product, 'id' | 'name' | 'price'>, by: number): Line[] {
  const had = lines.find((l) => l.pid === p.id && l.price === p.price)
  if (!had) return by > 0 ? [...lines, { pid: p.id, name: p.name, price: p.price, qty: by }] : lines
  return lines.map((l) => (l === had ? { ...l, qty: Math.min(99, l.qty + by) } : l)).filter((l) => l.qty > 0)
}

/* Los pedidos que se hicieron desde este celular */
const MINE = 'nexo46-bar-mios'
const mineIds = (): string[] => { try { const v = JSON.parse(localStorage.getItem(MINE) || '[]'); return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [] } catch { return [] } }
export const rememberOrder = (id: string) => { try { localStorage.setItem(MINE, JSON.stringify([...mineIds(), id].slice(-20))) } catch {} }
/** Los de hoy que siguen en camino, y los anulados para que se entere. */
export const myOrders = (b: Bar) => { const m = new Set(mineIds()), t = today(); return ordersOf(b).filter((o) => m.has(o.id) && o.state !== 'entregado' && today(new Date(o.at)) === t).reverse() }
