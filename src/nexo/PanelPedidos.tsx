import './pedido.css'
import { useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import qrcode from 'qrcode-generator'
import { Check, Minus, Plus, Printer, QrCode } from 'lucide-react'
import { money } from '../store'
import { CLUB } from '../club'
import { buzz } from '../ui'
import { bar, mesasOf, waiting, type Bar, type Order } from './bar'
import { useNow } from './persist'
import { Sure, notify, plural } from './bits'

/* ───────── Pedidos por QR ───────── */
export function Pedidos({ b }: { b: Bar }) {
  const now = useNow(), list = waiting(b), nuevos = list.filter((o) => o.state === 'nuevo'), listos = list.filter((o) => o.state === 'listo')
  const ago = (at: string) => { const m = Math.max(0, Math.floor((+now - +new Date(at)) / 60000)); return m < 1 ? 'recién' : m < 60 ? `hace ${m} min` : `hace ${Math.floor(m / 60)} h` }
  const pasa = (o: Order, state: 'listo' | 'entregado') => { if (!bar.orderState(o.id, state)) return; buzz(10); notify(`Pedido ${o.num}: ${state}`, () => bar.orderState(o.id, o.state as 'nuevo' | 'listo')) }
  if (!list.length) return <div className="nx-blank"><strong>No hay pedidos en espera</strong><p>Cuando alguien pide con el QR de la mesa y paga, aparece acá.</p></div>
  const fila = (o: Order) => (
    <li key={o.id} className={o.state === 'nuevo' ? 'is-nuevo' : ''}>
      <div className="pd-h"><b>{o.mesa ? `Mesa ${o.mesa}` : 'Barra'}</b><span><strong>{o.name}</strong><small>Pedido {o.num}, {ago(o.at)}</small></span></div>
      <ul>{o.lines.map((l) => <li key={`${l.pid}-${l.price}`}><b>{l.qty}</b> {l.name}</li>)}</ul>
      <p><Check size={16} aria-hidden /> Pagado {money(o.total)}</p>
      <div className="nx-acts">
        {o.state === 'nuevo' ? <button type="button" className="nx-btn is-main" onClick={() => pasa(o, 'listo')}>Está listo</button> : <button type="button" className="nx-btn is-main" onClick={() => pasa(o, 'entregado')}>Entregado</button>}
        {bar.editable(b, b.sales.find((s) => s.id === o.sale) ?? { void: 'x' } as never) && <Sure className="nx-btn is-quiet" yes={`¿Anular ${money(o.total)}? Sí`} onYes={() => { if (bar.voidSale(o.sale)) notify('Pedido anulado. Devolvé la plata desde Mercado Pago') }}>Anular</Sure>}
      </div>
    </li>)
  return <div className="pd">
    {nuevos.length > 0 && <section><h2>{plural(nuevos.length, 'pedido', 'pedidos')} para preparar</h2><ul className="pd-l">{nuevos.map(fila)}</ul></section>}
    {listos.length > 0 && <section><h2>Listos para entregar</h2><ul className="pd-l">{listos.map(fila)}</ul></section>}
  </div>
}

/* ───────── Los QR de las mesas ───────── */
/** En la web publicada, la misma dirección en la que se está; desde la demo, la del club. */
const base = () => (/^https?:$/.test(location.protocol) && /(^localhost$|\.workers\.dev$)/.test(location.hostname) ? `${location.origin}/` : CLUB.web)
export const mesaUrl = (n: number) => `${base()}#confiteria-mesa-${n}`
export function Qr({ text }: { text: string }) {
  const d = useMemo(() => {
    const q = qrcode(0, 'M'); q.addData(text); q.make()
    const n = q.getModuleCount(); let path = ''
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) path += `M${x} ${y}h1v1h-1z`
    return { n, path }
  }, [text])
  return <svg className="qr" viewBox={`-4 -4 ${d.n + 8} ${d.n + 8}`} shapeRendering="crispEdges" aria-hidden><path d={`M-4-4h${d.n + 8}v${d.n + 8}h-${d.n + 8}z`} fill="#fff" /><path d={d.path} fill="#121517" /></svg>
}
export function QrMesas({ b }: { b: Bar }) {
  const n = mesasOf(b), [ver, setVer] = useState(1), mesa = Math.min(ver, n)
  return <section className="nx-box qr-box">
    <h2>QR de las mesas</h2>
    <p>Cada mesa tiene el suyo: la gente lo escanea, pide y paga desde el celular. El pedido entra en Pedidos con el número de mesa.</p>
    <p className="nx-split-n"><span>¿Cuántas mesas hay?</span><span className="nx-step"><button type="button" disabled={n <= 1} onClick={() => bar.mesas(n - 1)} aria-label="Una mesa menos"><Minus size={18} /></button><b>{n}</b><button type="button" disabled={n >= 60} onClick={() => bar.mesas(n + 1)} aria-label="Una mesa más"><Plus size={18} /></button></span></p>
    <div className="qr-ver"><Qr text={mesaUrl(mesa)} /><div>
      <label className="nx-f"><span>Ver el de la mesa</span><select value={mesa} onChange={(e) => setVer(+e.target.value)}>{Array.from({ length: n }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}</select></label>
      <a className="nx-btn is-wide" href={`#confiteria-mesa-${mesa}`}><QrCode size={18} aria-hidden /> Probarlo</a>
      <button type="button" className="nx-btn is-main is-wide" onClick={() => window.print()}><Printer size={18} aria-hidden /> Imprimir los {n}</button>
    </div></div>
    {createPortal(<div className="qr-hojas" aria-hidden>{Array.from({ length: n }, (_, i) => <article key={i}><strong>Nexo 46</strong><Qr text={mesaUrl(i + 1)} /><b>Mesa {i + 1}</b><p>Escaneá, pedí y pagá desde el celular</p></article>)}</div>, document.body)}
  </section>
}
