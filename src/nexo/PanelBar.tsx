import { Dentro } from './Boton'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, Download, Minus, NotebookPen, Plus, Search, Split, Trash2, Wallet, X } from 'lucide-react'
import { fmtDay, iso, money } from '../store'
import { MoneyInput, Sheet, buzz, shieldTaps } from '../ui'
import { bar, barNow, barTotal, bump, byMethod, cashOf, favorites, live, movesOf, openCaja, ordersOf, plain, ranking, rebase, salesOf, salesOn, sum, units, useBar, type Bar, type Caja, type Line, type Move, type PayPart, type Product, type Sale } from './bar'
import { METHODS, methodName, today, uid, useNow, type Method } from './persist'
import { Pedidos, QrMesas } from './PanelPedidos'
import { DayNav, Notes, PayButtons, Sure, Tabs, dayLabel, downloadCsv, hhmm, notify, plural, useSub } from './bits'

const SUBS = ['vender', 'pedidos', 'cuentas', 'ventas', 'caja', 'carta'] as const
type SubId = typeof SUBS[number]

/* La venta a medio cargar no se pierde al mirar otra pantalla ni al recargar */
type Draft = { lines: Line[]; tab?: { id: string; name: string; base: Line[] } }
const DRAFT = 'nexo46-venta-a-medias'
const readDraft = (): Draft => { try { const v = JSON.parse(sessionStorage.getItem(DRAFT) || 'null'); return v && Array.isArray(v.lines) ? v : { lines: [] } } catch { return { lines: [] } } }

export default function PanelBar() {
  const b = useBar()
  useNow() // “Hoy” y el aviso de caja vieja se corrigen solos a medianoche
  const [sub, setSub] = useSub<SubId>('adminBar', SUBS)
  const [draft, setDraftState] = useState<Draft>(readDraft)
  const cur = useRef(draft) // lo último, sin esperar al render: dos toques seguidos no cobran dos veces
  const setDraft = (d: Draft) => { cur.current = d; setDraftState(d); try { sessionStorage.setItem(DRAFT, JSON.stringify(d)) } catch {} }
  // Con el panel abierto, cada pedido nuevo del QR avisa
  const nuevos = ordersOf(b).filter((o) => o.state === 'nuevo').length, antes = useRef(nuevos)
  useEffect(() => { if (nuevos > antes.current && sub !== 'pedidos') { notify('Entró un pedido nuevo', () => setSub('pedidos'), 'Ver'); buzz([20, 60, 20]) } antes.current = nuevos }, [nuevos]) // eslint-disable-line react-hooks/exhaustive-deps
  const openTab = (id: string) => {
    const t = b.tabs.find((x) => x.id === id); if (!t) return
    const d = cur.current
    if (d.lines.length && d.tab?.id === id) { setSub('vender'); return } // ya está abierta: sigue con lo que se le sumó
    if (d.lines.length && !(d.tab && JSON.stringify(d.lines) === JSON.stringify(d.tab.base))) { // lo que había a medio cargar se guarda, no se pisa
      if (!d.tab || bar.saveTab(d.tab.name, d.lines, d.tab.id, d.tab.base)) bar.saveTab(d.tab ? `${d.tab.name} (sin guardar)` : `Venta de las ${hhmm(new Date().toISOString())}`, d.lines)
      notify('Lo que tenías cargado quedó en Cuentas')
    }
    setDraft({ lines: t.lines, tab: { id: t.id, name: t.name, base: t.lines } }); setSub('vender')
  }
  return (
    <div className="nx nx-panel nx-bar">
      <header className="nx-ph"><h1>Confitería</h1></header>
      <Tabs items={[{ id: 'vender', label: 'Vender' }, { id: 'pedidos', label: 'Pedidos', badge: nuevos }, { id: 'cuentas', label: 'Cuentas', badge: b.tabs.length }, { id: 'ventas', label: 'Ventas' }, { id: 'caja', label: 'Caja' }, { id: 'carta', label: 'Carta' }]} value={sub} onChange={setSub} />
      {sub === 'vender' && <Vender b={b} draft={draft} cur={cur} setDraft={setDraft} toCaja={() => setSub('caja')} />}
      {sub === 'pedidos' && <Pedidos b={b} />}
      {sub === 'cuentas' && <Cuentas b={b} openTab={openTab} dropped={(id) => { if (cur.current.tab?.id === id) setDraft({ lines: [] }) }} toSell={() => { if (cur.current.tab) setDraft({ lines: [] }); setSub('vender') }} />}
      {sub === 'ventas' && <Ventas b={b} />}
      {sub === 'caja' && <CajaView b={b} />}
      {sub === 'carta' && <Carta b={b} onReset={() => setDraft({ lines: [] })} />}
      <Notes />
    </div>
  )
}

/* ───────── Vender ───────── */
type Sell = { b: Bar; draft: Draft; cur: React.MutableRefObject<Draft>; setDraft: (d: Draft) => void; toCaja: () => void }
function Vender({ b, draft, cur, setDraft, toCaja }: Sell) {
  const [cat, setCat] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const search = useRef<HTMLInputElement>(null)
  const caja = openCaja(b)
  const list = useMemo(() => q.trim() ? b.products.filter((p) => plain(`${p.name} ${p.cat}`).includes(plain(q.trim()))) : cat ? b.products.filter((p) => p.cat === cat) : favorites(b, 12), [b, cat, q])
  const add = (p: Product) => { if (!p.on) return; setDraft({ ...cur.current, lines: bump(cur.current.lines, p, 1) }); buzz(8) }
  // Con teclado: "/" va al buscador y Enter suma el primero
  useEffect(() => {
    const f = (e: KeyboardEvent) => { if (e.key === '/' && !(e.target as HTMLElement).closest('input,textarea,select')) { e.preventDefault(); search.current?.focus() } }
    addEventListener('keydown', f); return () => removeEventListener('keydown', f)
  }, [])
  useEffect(() => { if (!draft.lines.length) setOpen(false) }, [draft.lines.length])
  if (!caja) return <OpenCaja b={b} />
  const n = units(draft.lines), stale = iso(new Date(caja.at)) !== today()
  const ticket = <Ticket b={b} draft={draft} cur={cur} setDraft={setDraft} />
  return (
    <div className="nx-pos">
      <div className="nx-pos-l">
        {stale && <button type="button" className="nx-warn" onClick={toCaja}>La caja sigue abierta desde el {fmtDay(iso(new Date(caja.at))).toLowerCase()}. <u>Cerrarla y abrir la de hoy</u></button>}
        <label className="nx-search"><Search size={20} aria-hidden />
          <input ref={search} type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar en la carta" aria-label="Buscar en la carta" autoComplete="off" enterKeyHint="done"
            onKeyDown={(e) => { if (e.key === 'Enter') { const p = list.find((x) => x.on); if (q.trim() && p) { add(p); setQ('') } } else if (e.key === 'Escape') setQ('') }} />
          {q && <button type="button" onClick={() => { setQ(''); search.current?.focus() }} aria-label="Borrar búsqueda"><X size={18} /></button>}
        </label>
        <div className="nx-cats is-pos" role="group" aria-label="Secciones">
          <button type="button" aria-pressed={!cat && !q} onClick={() => { setCat(null); setQ('') }}>Lo que más sale</button>
          {b.cats.map((c) => <button key={c} type="button" aria-pressed={cat === c && !q} onClick={() => { setCat(c); setQ('') }}>{c}</button>)}
        </div>
        <div className="nx-prods">
          {list.map((p) => {
            const k = units(draft.lines.filter((l) => l.pid === p.id))
            return <button key={p.id} type="button" className={`nx-prod${k ? ' is-on' : ''}`} disabled={!p.on} onClick={() => add(p)} aria-label={p.on ? `Sumar ${p.name}, ${money(p.price)}${k ? `, llevás ${k}` : ''}` : `${p.name}, no hay`}>
              <strong>{p.name}</strong><span>{p.on ? money(p.price) : 'No hay'}</span>{!!k && <em key={k}>{k}</em>}
            </button>
          })}
        </div>
        {!list.length && <p className="nx-empty">{q ? `Nada en la carta con “${q}”.` : 'Esta sección está vacía.'}</p>}
      </div>
      <aside className="nx-pos-r" aria-label="Venta actual">{ticket}</aside>
      <div className={`nx-paybar${n ? ' on' : ''}`}>
        <button type="button" className="nx-cta" onClick={() => { shieldTaps(); setOpen(true) }}><Dentro icono={Wallet} flecha={false}>Cobrar {money(sum(draft.lines))}</Dentro><b>{plural(n, 'producto', 'productos')}</b></button>
      </div>
      <Sheet open={open && !!n} onClose={() => setOpen(false)} title={draft.tab?.name ?? 'Cobrar'}><div className="nx nx-sheet nx-panel">{ticket}</div></Sheet>
    </div>
  )
}

const BILLS = [1000, 2000, 5000, 10000, 20000, 50000, 100000]
/** Con qué billetes suelen pagar: el redondeo justo por arriba. */
const bills = (t: number) => [...new Set(BILLS.map((x) => Math.ceil(t / x) * x).filter((x) => x > t))].sort((a, b) => a - b).slice(0, 3)

function Ticket({ b, draft, cur, setDraft }: Omit<Sell, 'toCaja'>) {
  const [given, setGiven] = useState<number | ''>('')
  const [mode, setMode] = useState<'cobrar' | 'dividir' | 'anotar'>('cobrar')
  const total = sum(draft.lines), sig = JSON.stringify(draft.lines)
  useEffect(() => { setGiven(''); if (!draft.lines.length) setMode('cobrar') }, [sig]) // eslint-disable-line react-hooks/exhaustive-deps
  // Al sacar el último renglón se suelta la cuenta: lo próximo es de otro cliente
  const edit = (l: Line, by: number) => { const d = cur.current, lines = bump(d.lines, { id: l.pid, name: l.name, price: l.price }, by); setDraft(lines.length ? { ...d, lines } : { lines: [] }); if (!lines.length && d.tab) notify(`${d.tab.name} queda como estaba. Para sacarla, borrala en Cuentas`) }
  /** Otra pantalla tocó la misma cuenta: se junta todo y se pide mirar de nuevo antes de cobrar. */
  const clash = (why: 'gone' | 'changed') => {
    const d = cur.current, now = barNow().tabs.find((t) => t.id === d.tab?.id)
    if (why === 'changed' && now && d.tab) { setDraft({ lines: rebase(d.tab.base, d.lines, now.lines), tab: { ...d.tab, base: now.lines } }); notify('Esta cuenta cambió en otra pantalla. Mirá el total nuevo y cobrá de nuevo') }
    else { setDraft({ lines: d.lines }); notify('Esa cuenta ya se cobró o se borró. Lo cargado quedó como venta nueva') }
  }
  const pay = (pays: PayPart[]) => {
    const d = cur.current; if (!d.lines.length) return
    const tab = d.tab && b.tabs.find((t) => t.id === d.tab!.id)
    const s = bar.sell(d.lines, pays, d.tab?.name, d.tab?.id, d.tab?.base)
    if (s === 'caja') { notify('No se cobró: la caja está cerrada'); return }
    if (typeof s === 'string') { clash(s); return }
    setDraft({ lines: [] }); buzz([10, 30, 14])
    const back = pays.length === 1 && pays[0].method === 'efectivo' && given !== '' && given > s.total ? `. Vuelto ${money(given - s.total)}` : ''
    notify(`Venta ${s.num}: ${money(s.total)}, ${s.pays.length > 1 ? 'pago dividido' : methodName(s.pays[0].method)}${back}`, () => {
      if (!bar.voidSale(s.id)) { notify('Esa caja ya se cerró'); return }
      if (tab) bar.putTab({ ...tab, lines: d.lines })
      if (!cur.current.lines.length) { setDraft(d.tab ? { ...d, tab: { ...d.tab, base: d.lines } } : d); notify('Venta deshecha') }
      else if (tab) notify(`Venta deshecha. ${tab.name} volvió a Cuentas`)
      else { bar.saveTab(`Venta ${s.num} deshecha`, d.lines); notify('Venta deshecha. Lo que tenía quedó en Cuentas') }
    })
  }
  if (!draft.lines.length) return <div className="nx-tk is-empty"><strong>Venta nueva</strong><p>Tocá los productos para sumarlos.</p></div>
  return (
    <div className="nx-tk">
      <div className="nx-tk-h"><strong>{draft.tab ? draft.tab.name : 'Venta nueva'}</strong>
        <button type="button" className="nx-btn is-quiet" onClick={() => { const d = cur.current; setDraft({ lines: [] }); notify(d.tab ? 'La cuenta queda como estaba' : 'Venta vaciada', () => { if (!cur.current.lines.length) setDraft(d); else { bar.saveTab(d.tab ? `${d.tab.name} (sin guardar)` : 'Venta vaciada', d.lines); notify('Lo que habías vaciado quedó en Cuentas') } }) }}>{draft.tab ? 'Salir' : 'Vaciar'}</button></div>
      {mode === 'cobrar' && <ul className="nx-lines">
        {draft.lines.map((l) => (
          <li key={`${l.pid}-${l.price}`}><span><strong>{l.name}</strong><small>{money(l.price * l.qty)}</small></span>
            <span className="nx-step"><button type="button" onClick={() => edit(l, -1)} aria-label={`Quitar un ${l.name}`}>{l.qty === 1 ? <Trash2 size={18} /> : <Minus size={18} />}</button><b>{l.qty}</b><button type="button" onClick={() => edit(l, 1)} aria-label={`Sumar un ${l.name}`}><Plus size={18} /></button></span></li>
        ))}
      </ul>}
      <p className="nx-total"><span>Total</span><b>{money(total)}</b></p>
      {mode === 'cobrar' && <>
        <PayButtons onPay={(m) => pay([{ method: m, amount: total }])} verb={`Cobrar ${money(total)} con`} />
        <div className="nx-given">
          <span id="nx-given">Paga con</span>
          <div role="group" aria-labelledby="nx-given">{bills(total).map((x) => <button key={x} type="button" aria-pressed={given === x} onClick={() => setGiven(given === x ? '' : x)}>{money(x)}</button>)}</div>
          {given !== '' && <p role="status">Vuelto <b>{money(given - total)}</b></p>}
        </div>
        <div className="nx-row2">
          <button type="button" className="nx-btn" onClick={() => setMode('dividir')}><Split size={18} aria-hidden /> Dividir</button>
          {draft.tab ? <button type="button" className="nx-btn" onClick={() => { const d = cur.current; const bad = bar.saveTab(d.tab!.name, d.lines, d.tab!.id, d.tab!.base); if (bad) clash(bad); else { notify(`Guardado en ${d.tab!.name}`); setDraft({ lines: [] }) } }}><NotebookPen size={18} aria-hidden /> Guardar cambios</button>
            : <button type="button" className="nx-btn" onClick={() => setMode('anotar')}><NotebookPen size={18} aria-hidden /> Cobrar después</button>}
        </div>
      </>}
      {mode === 'dividir' && <Dividir key={sig} total={total} onPay={pay} onBack={() => setMode('cobrar')} />}
      {mode === 'anotar' && <Anotar onBack={() => setMode('cobrar')} onSave={(name) => { bar.saveTab(name, cur.current.lines); setDraft({ lines: [] }); notify(`Anotado en ${name}`) }} />}
    </div>
  )
}

/** Partes de una venta: cada una con su medio. Se puede escribir otro monto y la última se lleva lo que falta. */
function Dividir({ total, onPay, onBack }: { total: number; onPay: (p: PayPart[]) => void; onBack: () => void }) {
  const even = (n: number) => Array.from({ length: n }, (_, i): { amount: number | ''; method: Method } => ({ amount: Math.floor(total / n) + (i < total % n ? 1 : 0), method: 'efectivo' }))
  const [parts, setParts] = useState(() => even(2))
  const last = parts.length - 1
  const set = (i: number, p: Partial<typeof parts[number]>) => setParts((l) => {
    const n = l.map((x, k) => (k === i ? { ...x, ...p } : x))
    if ('amount' in p && i !== last) n[last] = { ...n[last], amount: Math.max(0, total - n.slice(0, last).reduce((t, x) => t + (x.amount || 0), 0)) }
    return n
  })
  const paid = parts.reduce((n, x) => n + (x.amount || 0), 0), diff = total - paid
  const resize = (n: number) => setParts((l) => even(n).map((x, i) => ({ ...x, method: l[i]?.method ?? x.method })))
  return (
    <div className="nx-split">
      <p className="nx-split-n"><span>¿Entre cuántos?</span><span className="nx-step"><button type="button" disabled={parts.length <= 2} onClick={() => resize(parts.length - 1)} aria-label="Uno menos"><Minus size={18} /></button><b>{parts.length}</b><button type="button" disabled={parts.length >= 8} onClick={() => resize(parts.length + 1)} aria-label="Uno más"><Plus size={18} /></button></span></p>
      {parts.map((x, i) => (
        <div className="nx-part" key={i}><b>{i + 1}</b><MoneyInput value={x.amount} onChange={(amount) => set(i, { amount })} aria-label={`Monto de la parte ${i + 1}`} />
          <select value={x.method} onChange={(e) => set(i, { method: e.target.value as Method })} aria-label={`Medio de la parte ${i + 1}`}>{METHODS.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></div>
      ))}
      {diff !== 0 && <p className="nx-err" role="alert">{diff > 0 ? `Faltan ${money(diff)}` : `Sobran ${money(-diff)}`}</p>}
      <button type="button" className="nx-cta" disabled={diff !== 0} onClick={() => onPay(parts.map((x) => ({ method: x.method, amount: x.amount || 0 })))}><Dentro icono={Wallet} flecha={false}>Cobrar todo</Dentro><b>{money(total)}</b></button>
      <button type="button" className="nx-btn is-wide" onClick={onBack}>Volver a un solo pago</button>
    </div>
  )
}
function Anotar({ onSave, onBack }: { onSave: (n: string) => void; onBack: () => void }) {
  const [name, setName] = useState('')
  return (
    <form className="nx-split" onSubmit={(e) => { e.preventDefault(); if (name.trim()) onSave(name.trim()) }}>
      <div className="nx-chips">{['Cancha 1', 'Cancha 2', 'Cancha 3'].map((c) => <button key={c} type="button" onClick={() => setName(c)}>{c}</button>)}</div>
      <label className="nx-f"><span>¿A nombre de quién?</span><input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="Ej: Cancha 2, Ramiro" autoComplete="off" /></label>
      <button type="submit" className="nx-cta" disabled={!name.trim()}><Dentro icono={NotebookPen} flecha={false}>Dejar anotado</Dentro></button>
      <button type="button" className="nx-btn is-wide" onClick={onBack}>Volver a cobrar</button>
    </form>
  )
}

/* ───────── Cuentas abiertas ───────── */
function Cuentas({ b, openTab, dropped, toSell }: { b: Bar; dropped: (id: string) => void; openTab: (id: string) => void; toSell: () => void }) {
  const now = useNow()
  const ago = (at: string) => { const m = Math.max(0, Math.round((+now - +new Date(at)) / 60000)); return m < 60 ? `hace ${m} min` : m < 1440 ? `hace ${Math.floor(m / 60)} h` : `desde el ${fmtDay(iso(new Date(at))).toLowerCase()}` }
  if (!b.tabs.length) return <div className="nx-blank"><strong>No hay cuentas abiertas</strong><p>Cuando alguien paga después, cargá la venta y tocá “Cobrar después”.</p><button type="button" className="nx-btn" onClick={toSell}>Cargar una venta</button></div>
  return <>
    <p className="nx-lead">{plural(b.tabs.length, 'cuenta', 'cuentas')} por cobrar: <b>{money(b.tabs.reduce((n, t) => n + sum(t.lines), 0))}</b></p>
    <ul className="nx-list">{b.tabs.map((t) => (
      <li key={t.id}><span><strong>{t.name}</strong><small>{t.lines.map((l) => `${l.qty} ${l.name}`).join(', ')}</small><small>{ago(t.at)}</small></span><b>{money(sum(t.lines))}</b>
        <div className="nx-acts"><button type="button" className="nx-btn is-main" onClick={() => openTab(t.id)}>Sumar o cobrar</button>
          <Sure className="nx-btn is-quiet" yes="¿Borrar sin cobrar? Sí" onYes={() => { bar.dropTab(t.id); dropped(t.id); notify(`Se borró ${t.name}`, () => bar.putTab(t)) }}>Borrar</Sure></div></li>
    ))}</ul>
  </>
}

/* ───────── Ventas ───────── */
function Ventas({ b }: { b: Bar }) {
  const [date, setDate] = useState(today())
  const [op, setOp] = useState<string | null>(null)
  const [more, setMore] = useState(false)
  const all = salesOn(b, date), list = all.filter(live), m = byMethod(list), total = barTotal(b, date), top = ranking(list).slice(0, 5)
  const csv = () => downloadCsv(`confiteria-${date}.csv`, [['Venta', 'Fecha', 'Hora', 'A nombre de', 'Detalle', 'Total', 'Medio', 'Estado'], ...[...all].reverse().map((s) => [s.num, date, hhmm(s.at), s.who ?? '', s.lines.map((l) => `${l.qty} ${l.name}`).join(', '), s.total, s.pays.map((p) => `${methodName(p.method)} ${p.amount}`).join(' + '), s.void ? 'Anulada' : 'Cobrada'])])
  return <>
    <DayNav date={date} onChange={(d) => { setDate(d); setOp(null); setMore(false) }} max={today()} />
    <div className="nx-kpis"><div className="is-big"><small>Vendido</small><b>{money(total)}</b><em>{plural(list.length, 'venta', 'ventas')}{list.length ? `, ${money(Math.round(total / list.length))} en promedio` : ''}</em></div>
      <ul>{METHODS.map((x) => <li key={x.id}><span>{x.name}</span><b>{money(m[x.id])}</b></li>)}</ul></div>
    {top.length > 0 && <section className="nx-box"><h2>Lo que más salió</h2><ol className="nx-rank">{top.map((t) => <li key={t.pid}><span>{t.name}</span><i style={{ width: `${(t.qty / top[0].qty) * 100}%` }} aria-hidden /><b>{t.qty}</b></li>)}</ol></section>}
    <section className="nx-box"><div className="nx-box-h"><h2>Ventas</h2>{all.length > 0 && <button type="button" className="nx-btn is-quiet" onClick={csv}><Download size={16} aria-hidden /> Excel</button>}</div>
      {!all.length && <p className="nx-empty">{date === today() ? 'Todavía no hay ventas hoy.' : 'No hubo ventas ese día.'}</p>}
      <ul className="nx-list is-tight">{(more ? all : all.slice(0, 12)).map((s) => <SaleRow key={s.id} b={b} s={s} open={op === s.id} onOpen={() => setOp(op === s.id ? null : s.id)} />)}</ul>
      {all.length > 12 && !more && <button type="button" className="nx-btn is-wide" onClick={() => setMore(true)}>Ver las {all.length}</button>}
    </section>
  </>
}
function SaleRow({ b, s, open, onOpen }: { b: Bar; s: Sale; open: boolean; onOpen: () => void }) {
  const can = bar.editable(b, s)
  return (
    <li className={s.void ? 'is-void' : ''}>
      <button type="button" className="nx-rowb" aria-expanded={open} onClick={onOpen}>
        <span><strong>{hhmm(s.at)}{s.who ? `, ${s.who}` : ''}</strong><small>{s.lines.map((l) => `${l.qty} ${l.name}`).join(', ')}</small></span>
        <span className="nx-r"><b>{money(s.total)}</b><small>{s.void ? 'Anulada' : s.pays.length > 1 ? 'Dividido' : methodName(s.pays[0].method)}</small></span>
      </button>
      {open && <div className="nx-detail">
        <p>Venta {s.num}. {s.pays.map((p) => `${methodName(p.method)} ${money(p.amount)}`).join(', ')}.</p>
        {can && s.order && <p>Pedido por QR, pagado online. Si lo anulás, devolvé la plata desde Mercado Pago.</p>}
        {can ? <>
          {!s.order && <><span className="nx-lab">Cambiar el medio de pago</span>
          <div className="nx-chips">{METHODS.map((m) => <button key={m.id} type="button" aria-pressed={s.pays.length === 1 && s.pays[0].method === m.id} onClick={() => { const old = s.pays; if (!(old.length === 1 && old[0].method === m.id) && bar.setMethod(s.id, m.id)) notify(`La venta ${s.num} pasó a ${m.name}`, () => { bar.setPays(s.id, old); notify('Quedó como estaba') }) }}>{m.name}</button>)}</div></>}
          <Sure className="nx-btn is-bad" yes={`¿Anular ${money(s.total)}? Sí`} onYes={() => { if (!bar.voidSale(s.id)) return; if (s.who && !s.order) notify(`Se anuló la venta ${s.num}`, () => { bar.saveTab(s.who!, s.lines); notify(`${s.who} volvió a Cuentas`) }, 'Volver a Cuentas'); else notify(`Se anuló la venta ${s.num}`) }}>Anular la venta</Sure>
        </> : <p>{s.void ? `Anulada a las ${hhmm(s.void)}.` : 'La caja de esta venta ya se cerró: no se puede cambiar.'}</p>}
      </div>}
    </li>
  )
}

/* ───────── Caja ───────── */
function OpenCaja({ b }: { b: Bar }) {
  const last = [...b.cajas].filter((c) => c.closed).sort((x, y) => y.closed!.localeCompare(x.closed!))[0]
  const [start, setStart] = useState<number | ''>('')
  return (
    <form className="nx-box nx-open" onSubmit={(e) => { e.preventDefault(); if (start !== '' && bar.open(start)) notify(`Caja abierta con ${money(start)}`) }}>
      <h2>La caja está cerrada</h2><p>Contá el cambio que hay en el cajón y abrila para empezar a vender.</p>
      <label className="nx-f"><span>Efectivo para arrancar</span><MoneyInput value={start} onChange={setStart} placeholder="0" /></label>
      {last?.counted !== undefined && start === '' && <button type="button" className="nx-btn" onClick={() => setStart(last.counted!)}>Usar lo del último cierre: {money(last.counted)}</button>}
      <button type="submit" className="nx-cta" disabled={start === ''}><Dentro icono={Wallet} flecha={false}>Abrir la caja</Dentro></button>
    </form>
  )
}
const KIND: Record<Move['kind'], [string, string]> = { gasto: ['Gasto', 'En qué se gastó'], retiro: ['Retiro', 'Quién se lo llevó'], ingreso: ['Ingreso', 'De dónde salió'] }
const Dif = ({ c }: { c: Caja }) => { const d = (c.counted ?? 0) - (c.expected ?? 0); return <span className={`nx-tag${d ? ' is-bad' : ' is-ok'}`}>{d === 0 ? 'Dio justo' : d > 0 ? `Sobraron ${money(d)}` : `Faltaron ${money(-d)}`}</span> }
function CajaView({ b }: { b: Bar }) {
  const c = openCaja(b)
  const [kind, setKind] = useState<Move['kind']>('gasto'), [amount, setAmount] = useState<number | ''>(''), [text, setText] = useState('')
  const [counted, setCounted] = useState<number | ''>(''), [note, setNote] = useState('')
  const past = b.cajas.filter((x) => x.closed).sort((x, y) => y.closed!.localeCompare(x.closed!)).slice(0, 10)
  const exp = c ? cashOf(b, c) : 0, m = c ? byMethod(salesOf(b, c)) : null, dif = counted === '' ? null : counted - exp
  const over = kind !== 'ingreso' && amount !== '' && amount > exp
  return <div className="nx-cols">
    {c && m ? <div>
      <section className="nx-box nx-drawer"><h2>Tiene que haber en el cajón</h2><b className="nx-huge">{money(exp)}</b>
        <dl><div><dt>Arrancó con</dt><dd>{money(c.start)}</dd></div><div><dt>Ventas en efectivo</dt><dd>+ {money(m.efectivo)}</dd></div>
          {(['ingreso', 'gasto', 'retiro'] as const).map((k) => movesOf(c, k) > 0 && <div key={k}><dt>{KIND[k][0]}s</dt><dd>{k === 'ingreso' ? '+' : '−'} {money(movesOf(c, k))}</dd></div>)}</dl>
        <p>Abierta {dayLabel(iso(new Date(c.at))).toLowerCase()} a las {hhmm(c.at)}. Por otros medios entraron {money(m.mercadopago + m.tarjeta + m.transferencia)}.</p></section>
      <form className="nx-box" onSubmit={(e) => { e.preventDefault(); if (amount === '' || !amount || !text.trim() || over) return; if (bar.move(kind, amount, text.trim())) { notify(`${KIND[kind][0]} de ${money(amount)} anotado`); setAmount(''); setText('') } }}>
        <h2>Entró o salió plata</h2>
        <div className="nx-seg" role="group" aria-label="Tipo">{(Object.keys(KIND) as Move['kind'][]).map((k) => <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}>{KIND[k][0]}</button>)}</div>
        <div className="nx-f2"><label className="nx-f"><span>Monto</span><MoneyInput value={amount} onChange={setAmount} placeholder="0" /></label><label className="nx-f"><span>{KIND[kind][1]}</span><input value={text} onChange={(e) => setText(e.target.value)} maxLength={60} autoComplete="off" /></label></div>
        {over && <p className="nx-err" role="alert">En el cajón hay {money(exp)}: no puede salir más que eso. Si falta anotar plata que entró, cargala como Ingreso.</p>}
        <button type="submit" className="nx-btn is-wide" disabled={!amount || !text.trim() || over}>Anotar</button>
        {c.moves.length > 0 && <ul className="nx-list is-tight">{[...c.moves].reverse().map((x) => <li key={x.id}><span><strong>{x.text}</strong><small>{KIND[x.kind][0]}, {hhmm(x.at)}</small></span><b>{x.kind === 'ingreso' ? '+' : '−'} {money(x.amount)}</b><Sure className="nx-btn is-quiet" yes="¿Quitar? Sí" onYes={() => { bar.dropMove(x.id); notify('Movimiento quitado') }}>Quitar</Sure></li>)}</ul>}
      </form>
    </div> : <OpenCaja b={b} />}
    <div>
      {c && <form className="nx-box" onSubmit={(e) => { e.preventDefault(); if (counted === '') return; const k = bar.close(counted, note); if (k) { setCounted(''); setNote(''); notify('Caja cerrada', () => notify(bar.reopen(k.id) ? 'La caja sigue abierta' : 'Ya se abrió otra caja')) } }}>
        <h2>Cerrar la caja</h2>
        {ordersOf(b).some((o) => o.state === 'nuevo') && <p className="nx-err">Quedan pedidos sin preparar.</p>}
        {b.tabs.length > 0 && <p className="nx-err">Quedan {plural(b.tabs.length, 'cuenta', 'cuentas')} sin cobrar.</p>}
        <label className="nx-f"><span>Contá los billetes del cajón</span><MoneyInput value={counted} onChange={setCounted} placeholder="0" /></label>
        {dif !== null && <p className={`nx-dif${dif ? ' is-bad' : ''}`} role="status">{dif === 0 ? 'Da justo' : dif > 0 ? `Sobran ${money(dif)}` : `Faltan ${money(-dif)}`}</p>}
        <label className="nx-f"><span>Nota (opcional)</span><input value={note} onChange={(e) => setNote(e.target.value)} maxLength={120} autoComplete="off" /></label>
        <button type="submit" className="nx-cta" disabled={counted === ''}><Dentro icono={Wallet} flecha={false}>Cerrar la caja</Dentro></button>
      </form>}
      <section className="nx-box"><h2>Cierres anteriores</h2>{!past.length && <p className="nx-empty">Todavía no se cerró ninguna.</p>}
        <ul className="nx-list is-tight">{past.map((x) => { const l = salesOf(b, x); return <li key={x.id}><span><strong>{dayLabel(iso(new Date(x.at)))}</strong><small>{hhmm(x.at)} a {hhmm(x.closed!)}{x.note ? `. ${x.note}` : ''}</small><Dif c={x} /></span><span className="nx-r"><b>{money(sum(l.flatMap((s) => s.lines)))}</b><small>{plural(l.length, 'venta', 'ventas')}</small></span></li> })}</ul></section>
    </div>
  </div>
}

/* ───────── Carta ───────── */
const NEW = '+'
function Carta({ b, onReset }: { b: Bar; onReset: () => void }) {
  const [ed, setEd] = useState<Product | null>(null), [isNew, setIsNew] = useState(false), [cat, setCat] = useState('')
  const [price, setPrice] = useState<number | ''>(''), [tried, setTried] = useState(false)
  const edit = (p: Product, fresh = false) => { setEd(p); setIsNew(fresh); setCat(''); setPrice(p.price || ''); setTried(false) }
  const bad = ed && (!ed.name.trim() ? 'Escribí el nombre.' : !price ? 'Poné el precio.' : ed.cat === NEW && !cat.trim() ? 'Escribí el nombre de la sección.' : b.products.some((p) => p.id !== ed.id && plain(p.name) === plain(ed.name.trim())) ? 'Ya hay un producto con ese nombre.' : '')
  const save = (e: React.FormEvent) => {
    e.preventDefault(); setTried(true); if (!ed || bad) return
    const c = ed.cat === NEW ? cat.trim() : ed.cat
    bar.saveProduct({ ...ed, name: ed.name.trim(), desc: ed.desc.trim(), cat: bar.addCat(c), price: price || 0 }); setEd(null); notify(isNew ? 'Producto agregado a la carta' : 'Cambios guardados')
  }
  return <>
    <div className="nx-box-h"><p className="nx-lead">Lo que cambies se ve al instante en la carta de la web.</p><button type="button" className="nx-btn is-main" onClick={() => edit({ id: uid(), name: '', desc: '', cat: b.cats[0] ?? NEW, price: 0, on: true }, true)}><Plus size={18} aria-hidden /> Producto</button></div>
    {b.cats.map((c) => { const l = b.products.filter((p) => p.cat === c); return (
      <section className="nx-box" key={c}><div className="nx-box-h"><h2>{c}</h2>{!l.length && <Sure className="nx-btn is-quiet" yes="¿Borrar sección? Sí" onYes={() => bar.dropCat(c)}>Borrar sección</Sure>}</div>
        <ul className="nx-list is-tight">{l.map((p) => <li key={p.id} className={p.on ? '' : 'is-out'}>
          <button type="button" className="nx-rowb" onClick={() => edit(p)} aria-label={`Editar ${p.name}`}><span><strong>{p.name}</strong><small>{p.desc}</small></span><b>{money(p.price)}</b></button>
          <button type="button" className="nx-switch" role="switch" aria-checked={p.on} aria-label={`Hay ${p.name}`} onClick={() => bar.saveProduct({ ...p, on: !p.on })}><i /><span>{p.on ? 'Hay' : 'No hay'}</span></button></li>)}
          {!l.length && <li><p className="nx-empty">Sin productos.</p></li>}</ul></section>) })}
    <QrMesas b={b} />
    <Sure className="nx-btn is-quiet" yes="¿Volver a los datos de ejemplo? Sí" onYes={() => { bar.reset(); onReset(); notify('Confitería volvió a los datos de ejemplo') }}>Reiniciar los datos de ejemplo de Confitería</Sure>
    <Sheet open={!!ed} onClose={() => setEd(null)} title={isNew ? 'Producto nuevo' : 'Editar producto'}>{ed && <form className="nx nx-sheet nx-panel" onSubmit={save} noValidate>
      <label className="nx-f"><span>Nombre</span><input value={ed.name} onChange={(e) => setEd({ ...ed, name: e.target.value })} maxLength={40} autoComplete="off" /></label>
      <label className="nx-f"><span>Precio</span><MoneyInput value={price} onChange={setPrice} placeholder="0" /></label>
      <label className="nx-f"><span>Descripción (opcional)</span><input value={ed.desc} onChange={(e) => setEd({ ...ed, desc: e.target.value })} maxLength={70} autoComplete="off" /></label>
      <label className="nx-f"><span>Sección</span><select value={ed.cat} onChange={(e) => setEd({ ...ed, cat: e.target.value })}>{b.cats.map((c) => <option key={c}>{c}</option>)}<option value={NEW}>Sección nueva…</option></select></label>
      {ed.cat === NEW && <label className="nx-f"><span>Nombre de la sección</span><input value={cat} onChange={(e) => setCat(e.target.value)} maxLength={24} autoComplete="off" /></label>}
      {tried && bad && <p className="nx-err" role="alert">{bad}</p>}
      <button type="submit" className="nx-cta"><Dentro icono={Check} flecha={false}>Guardar</Dentro></button>
      {!isNew && <Sure className="nx-btn is-bad is-wide" yes="¿Sacar de la carta? Sí" onYes={() => { const p = b.products.find((x) => x.id === ed.id); setEd(null); if (!p) return; bar.dropProduct(p.id); notify(`${p.name} salió de la carta`, () => bar.saveProduct({ ...p, cat: bar.addCat(p.cat) })) }}>Sacar de la carta</Sure>}
    </form>}</Sheet>
  </>
}
