import { Cierre } from './Cierre'
import { Pasos } from './Pasos'
import { useEffect, useRef, useState } from 'react'
import { Check, Minus, Plus, ShoppingBag, Trash2 } from 'lucide-react'
import cafe from '../assets/capa-cafe.webp'
import vapor from '../assets/capa-vapor.webp'
import './inicio.css'
import './paginas.css'
import './pedido.css'
import { money } from '../store'
import { Sheet, buzz, reduced } from '../ui'
import { loadMe } from '../views/Join'
import { DemoPago, Procesando, quieto, usePago } from '../pago'
import { Dentro } from './Boton'
import { bar, barNow, mesasOf, myOrders, openCaja, ordersOf, rememberOrder, sum, units, useBar, type Line, type Order } from './bar'
import { Notes, first, plural } from './bits'

/* Lo elegido y la mesa duran mientras la pestaña siga abierta: recargar o mirar otra página no los pierde */
const KEY = 'nexo46-pedido'
type Guardado = { qty: Record<string, number>; mesa: number | null }
const leer = (): Guardado => { try { const v = JSON.parse(sessionStorage.getItem(KEY) || 'null'); return v && typeof v.qty === 'object' && v.qty ? { qty: v.qty, mesa: Number(v.mesa) || null } : { qty: {}, mesa: null } } catch { return { qty: {}, mesa: null } } }
/** El QR de cada mesa trae su número: #confiteria-mesa-3 */
const mesaDelQr = () => { const n = +(/^#confiteria-mesa-(\d{1,2})$/.exec(location.hash)?.[1] ?? 0); return n >= 1 && n <= mesasOf(barNow()) ? n : null }

const ESTADO: Record<Order['state'], (o: Order) => string> = {
  nuevo: () => 'Lo estamos preparando',
  listo: (o) => (o.mesa ? 'Está listo, va para tu mesa' : 'Está listo: retiralo en la barra'),
  entregado: () => 'Entregado',
  anulado: () => 'El club lo anuló. Acercate a la barra por la devolución',
}

export default function Confiteria() {
  const b = useBar()
  const cats = b.cats.filter((c) => b.products.some((p) => p.cat === c))
  const [at, setAt] = useState(cats[0])
  const nav = useRef<HTMLElement>(null)
  // La sección que se está leyendo queda marcada arriba
  const fijo = useRef(0) // al tocar una pestaña manda ella, no lo que va pasando
  useEffect(() => {
    if (!('IntersectionObserver' in window)) return
    const io = new IntersectionObserver((es) => { if (Date.now() < fijo.current) return; const e = es.find((x) => x.isIntersecting); if (e) setAt((e.target as HTMLElement).dataset.cat!) }, { rootMargin: '-25% 0px -65% 0px' })
    document.querySelectorAll('.nx-carta section').forEach((s) => io.observe(s))
    return () => io.disconnect()
  }, [cats.join('|')]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const n = nav.current, el = n?.querySelector<HTMLElement>('[aria-current]'); if (n && el) n.scrollTo({ left: el.offsetLeft - 18, behavior: reduced() ? 'auto' : 'smooth' }) }, [at])

  // El pedido
  const [g, setG] = useState<Guardado>(() => { const v = leer(); return { ...v, mesa: mesaDelQr() ?? v.mesa } })
  useEffect(() => { try { sessionStorage.setItem(KEY, JSON.stringify(g)) } catch {} }, [g])
  useEffect(() => { const f = () => { const m = mesaDelQr(); if (m) setG((x) => ({ ...x, mesa: m })) }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [])
  const abierto = !!openCaja(b), mesa = g.mesa && g.mesa <= mesasOf(b) ? g.mesa : null
  // Siempre con el precio de ahora; lo que se terminó sale del pedido
  const lines: Line[] = b.products.filter((p) => p.on && g.qty[p.id] > 0).map((p) => ({ pid: p.id, name: p.name, price: p.price, qty: Math.min(20, Math.floor(g.qty[p.id])) }))
  const n = units(lines), total = sum(lines)
  const suma = (id: string, by: number) => { setErr(''); setG((x) => ({ ...x, qty: { ...x.qty, [id]: Math.max(0, Math.min(20, (x.qty[id] || 0) + by)) } })); buzz(8) }
  const [open, setOpen] = useState(false), [hecho, setHecho] = useState<string | null>(null)
  const [name, setName] = useState(() => first(loadMe().name)), [tried, setTried] = useState(false), [err, setErr] = useState('')
  const nameRef = useRef<HTMLInputElement>(null), btn = useRef<HTMLButtonElement>(null), titulo = useRef<HTMLParagraphElement>(null)
  const { paying, pay, cancel } = usePago()
  const listo = hecho ? ordersOf(b).find((o) => o.id === hecho) : undefined, mios = myOrders(b)
  useEffect(() => { if (hecho) titulo.current?.focus({ preventScroll: true }) }, [hecho])
  useEffect(() => { if (open && !n && !hecho) setOpen(false) }, [open, n, hecho])
  const pagar = (e: React.FormEvent) => {
    e.preventDefault(); setTried(true); setErr('')
    if (paying || hecho || !n) return
    if (!name.trim()) { nameRef.current?.focus(); return }
    const quoted = lines
    pay(btn.current, () => {
      const r = bar.order(quoted, name.trim(), mesa ?? undefined)
      if (r === 'caja') { setErr('La barra acaba de cerrar. No se te cobró nada.'); return }
      if (r === 'carta') { setErr('Cambió algo de la carta mientras pagabas. No se te cobró nada: revisá el pedido y volvé a pagar.'); return }
      rememberOrder(r.id); setHecho(r.id); setG((x) => ({ ...x, qty: {} })); setTried(false); buzz([12, 40, 12])
    })
  }
  const cerrar = () => { cancel(); setOpen(false); setErr(''); setTimeout(() => setHecho(null), 350) }

  return (
    <div className="nx nx-pub">
      <header className="pg-hero is-bar">
        <h1>Confitería</h1>
        <div className="pg-capa"><img src={cafe} alt="" width={704} height={493} /><i className="ld-vapor" aria-hidden><img src={vapor} alt="" /><img src={vapor} alt="" /></i></div>
        <p>{abierto ? 'Pedí y pagá desde el celular, o acercate a la barra.' : 'Mirá la carta y pedí en la barra.'}</p>
      </header>
      {mios.length > 0 && <section className="nx-mine" aria-label="Tus pedidos" aria-live="polite">
        <h2>{mios.length === 1 ? 'Tu pedido' : 'Tus pedidos'}</h2>
        <ul>{mios.map((o) => <li key={o.id}><span><strong>Pedido {o.num}</strong><small className={o.state === 'anulado' ? 'is-red' : ''}>{ESTADO[o.state](o)}</small><small>{o.lines.map((l) => `${l.qty} ${l.name}`).join(', ')}</small></span></li>)}</ul>
      </section>}
      {abierto && <Pasos pasos={[
        ['Elegís de la carta', 'Tocá el + y se suma a tu pedido.'],
        ['Pagás desde el celular', 'Recién ahí el pedido entra a la barra.'],
        mesa ? ['Te lo llevamos', `A la mesa ${mesa}.`] : ['Lo retirás en la barra', 'Te avisamos en esta página cuando está listo.'],
      ]} />}
      {cats.length > 1 && <nav className="nx-cats" aria-label="Secciones de la carta" ref={nav}>
        {cats.map((c, i) => <button key={c} type="button" aria-current={at === c ? 'true' : undefined} onClick={() => { fijo.current = Date.now() + 900; setAt(c); document.getElementById(`carta-${i}`)?.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth' }) }}>{c}</button>)}
      </nav>}
      <div className={`nx-carta${abierto ? ' is-pide' : ''}`}>
        {cats.map((c, i) => (
          <section key={c} id={`carta-${i}`} data-cat={c}>
            <h2>{c}</h2>
            <ul>{b.products.filter((p) => p.cat === c).map((p) => { const k = lines.find((l) => l.pid === p.id)?.qty ?? 0; return (
              <li key={p.id} className={p.on ? '' : 'is-out'}><span><strong>{p.name}</strong>{p.desc && <small>{p.desc}</small>}</span><i aria-hidden /><b>{p.on ? money(p.price) : 'Hoy no hay'}</b>
                {abierto && p.on && <button type="button" className={`pe-mas${k ? ' on' : ''}`} onClick={() => suma(p.id, 1)} disabled={k >= 20} aria-label={`Sumar ${p.name}, ${money(p.price)}${k ? `. Llevás ${k}` : ''}`}>{k ? <em key={k}>{k}</em> : <Plus size={20} aria-hidden />}</button>}</li>
            ) })}</ul>
          </section>
        ))}
        {!cats.length && <p className="nx-empty">Estamos armando la carta.</p>}
      </div>
      <Cierre en="confiteria" />

      <div className={`pe-barra${n && abierto ? ' on' : ''}`}>
        <button type="button" className="nx-cta" onClick={() => { setHecho(null); setErr(''); setOpen(true) }}><Dentro icono={ShoppingBag} flecha={false}>Ver mi pedido<small>{plural(n, 'producto', 'productos')}{mesa ? `, mesa ${mesa}` : ''}</small></Dentro><b>{money(total)}</b></button>
      </div>

      <Sheet open={open} onClose={cerrar} title={listo ? 'Pedido pagado' : 'Tu pedido'}>
        <div className="nx nx-sheet nx-panel">
          {listo ? <div className="nx-ok pe-ok">
            <p ref={titulo} tabIndex={-1}><small>Tu número</small><b className="nx-huge">{listo.num}</b></p>
            <p><strong>{first(listo.name)}, ya le llegó a la barra.</strong> {listo.mesa ? `Te lo llevamos a la mesa ${listo.mesa}.` : 'Cuando esté listo te avisamos en esta página y lo retirás en la barra.'}</p>
            <ul className="nx-lines">{listo.lines.map((l) => <li key={l.pid}><span><strong>{l.qty} {l.name}</strong></span><span>{money(l.qty * l.price)}</span></li>)}</ul>
            <p className="nx-total"><span>Pagaste</span><b>{money(listo.total)}</b></p>
            <button type="button" className="nx-cta" onClick={cerrar}><Dentro icono={Check} flecha={false}>Listo</Dentro></button>
          </div> : <form onSubmit={pagar} noValidate>
            <div {...quieto(paying)} className="pe-datos">
              <ul className="nx-lines">{lines.map((l) => (
                <li key={l.pid}><span><strong>{l.name}</strong><small>{money(l.price * l.qty)}</small></span>
                  <span className="nx-step"><button type="button" onClick={() => suma(l.pid, -1)} aria-label={`Quitar un ${l.name}`}>{l.qty === 1 ? <Trash2 size={18} /> : <Minus size={18} />}</button><b>{l.qty}</b><button type="button" disabled={l.qty >= 20} onClick={() => suma(l.pid, 1)} aria-label={`Sumar un ${l.name}`}><Plus size={18} /></button></span></li>))}</ul>
              <label className="nx-f"><span>¿Dónde lo recibís?</span><select value={mesa ?? ''} onChange={(e) => setG((x) => ({ ...x, mesa: +e.target.value || null }))}><option value="">Lo retiro en la barra</option>{Array.from({ length: mesasOf(b) }, (_, i) => <option key={i} value={i + 1}>En la mesa {i + 1}</option>)}</select></label>
              <label className="nx-f"><span>Tu nombre</span><input ref={nameRef} value={name} onChange={(e) => setName(e.target.value)} maxLength={24} autoComplete="given-name" enterKeyHint="done" aria-invalid={(tried && !name.trim()) || undefined} aria-describedby="pe-n" /></label>
              <p id="pe-n" role="alert" className={tried && !name.trim() ? 'nx-err' : 'pe-nada'}>{tried && !name.trim() ? 'Escribí tu nombre para llamarte cuando esté.' : ''}</p>
              <p className="nx-total"><span>Total</span><b>{money(total)}</b></p>
            </div>
            {err && <p className="nx-err" role="alert">{err}</p>}
            {!abierto && !err && <p className="nx-err" role="alert">La barra está cerrada: ahora no se puede pedir.</p>}
            <button ref={btn} type="submit" className="nx-cta pe-pagar" disabled={paying || !abierto}>{paying ? <span><Procesando /></span> : 'Pagar con Mercado Pago'}</button>
            <DemoPago />
          </form>}
        </div>
      </Sheet>
      <Notes />
    </div>
  )
}
