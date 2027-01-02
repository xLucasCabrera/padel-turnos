import { useMemo, useState } from 'react'
import { Check, ChevronLeft, ChevronRight, Download, Lock, TriangleAlert } from 'lucide-react'
import { addMonths, creditsOf, debtsOf, fmtDay, iso, money, monthLabel, monthName, owedOf, ymOf } from '../store'
import { METHODS, methodName, today } from '../nexo/persist'
import { openCaja, sum, type Bar } from '../nexo/bar'
import { gymDebts, people, precioTipo, tipoDe, tipoVisita, type Gym } from '../nexo/gym'
import { DayNav, Sure, Tabs, downloadCsv, hhmm, notify, plural } from '../nexo/bits'
import { CajaView } from '../nexo/PanelBar'
import { Occupancy, OwedList } from '../views/AdminOps'
import { Reports } from '../views/AdminReport'
import { Viejo } from './Agenda'
import { CajaRecepcion } from './Cajas'
import { ICONOS } from './Tareas'
import { LUGARES, club, difs, salidas, sueltoNo, type Club, type Estado, type Pago } from './datos'
import type { Ir, Ruta } from './ruta'

type P = { s: Estado; g: Gym; b: Bar; c: Club; now: Date; pagos: Pago[]; r: Required<Ruta>; ir: Ir }
const suma = (l: { monto: number }[]) => l.reduce((n, x) => n + x.monto, 0)

export function Plata(p: P) {
  const { r, ir, s } = p, n = owedOf(s).length
  return <>
    <header className="pn-cab"><h1>Caja y cobros</h1></header>
    <Tabs items={[{ id: 'dia', label: 'Cobros' }, { id: 'cajas', label: 'Cajas' }, { id: 'devolver', label: 'Devoluciones', badge: n }, { id: 'mes', label: 'El mes' }, { id: 'reportes', label: 'Reportes' }]} value={r.sub} onChange={(sub) => ir({ sec: 'plata', sub }, true)} />
    {r.sub === 'dia' && <Dia {...p} />}
    {r.sub === 'cajas' && <>
      <div className="pn-filtros" role="group" aria-label="Qué caja">{[['', 'Recepción', 'canchas y gimnasio'], ['barra', 'Barra', 'confitería']].map(([id, t, d]) => <button key={t} type="button" aria-pressed={(r.q === 'barra' ? 'barra' : '') === id} onClick={() => ir({ sec: 'plata', sub: 'cajas', q: id }, true)}>{t} <small>{d}</small></button>)}</div>
      {r.q === 'barra' ? <CajaView b={p.b} /> : <CajaRecepcion s={s} c={p.c} pagos={p.pagos} />}
    </>}
    {r.sub === 'devolver' && <>{n || creditsOf(s).length ? <Viejo><OwedList /></Viejo> : <div className="nx-blank"><Check size={30} aria-hidden /><strong>No hay nada para devolver</strong><p>Acá aparece lo que alguien pagó y no se va a jugar: una cancha cerrada sin otra para ofrecer, o una clase dada de baja. Si la persona cancela su turno, no se devuelve.</p></div>}<Devueltas s={s} /></>}
    {r.sub === 'mes' && <Mes {...p} />}
    {r.sub === 'reportes' && <><p className="nx-lead">Estos números son de las <b>canchas</b>: turnos y clases. El gimnasio y la confitería están en El mes.</p><Viejo><Reports /></Viejo><h2 className="pn-h2">Qué horarios se llenan</h2><Viejo><Occupancy /></Viejo></>}
  </>
}

/** Lo que ya se devolvió o se dejó a favor no se borra nunca de acá. */
function Devueltas({ s }: { s: Estado }) {
  const l = Object.entries(s.resolved ?? {}).sort((x, y) => y[1].at.localeCompare(x[1].at)), [mas, setMas] = useState(false)
  if (!l.length) return null
  return <section className="nx-box"><h2>Historial</h2><ul className="nx-list is-tight">{(mas ? l : l.slice(0, 10)).map(([k, x]) => <li key={k}><span><strong>{x.name}</strong><small>{sueltoNo(x.what)}. {x.why}</small></span><span className="nx-r"><b>{money(x.amount)}</b><small>{x.how === 'devuelto' ? `Devuelto ${x.by === 'efectivo' ? 'en efectivo' : 'por Mercado Pago'}` : x.how === 'favor' ? 'Queda a favor' : 'Ya usó el saldo'}, {fmtDay(iso(new Date(x.at))).toLowerCase()}</small></span></li>)}</ul>
    {l.length > 10 && !mas && <button type="button" className="nx-btn is-wide" onClick={() => setMas(true)}>Ver las {l.length}</button>}</section>
}

/** Cada negocio cobra en su propia cuenta, las tres del dueño (Lucas, 2/1/27). Las clases van con las canchas. El efectivo no va a ninguna cuenta: queda en la caja. */
function Cuentas({ pagos }: { pagos: Pago[] }) {
  const m = (i: number, ...x: string[]) => suma(pagos.filter((p) => p.lugar === i && x.includes(p.medio)))
  return <section className="nx-box pn-cuentas"><h2>Las tres cuentas</h2><p className="nx-sub">Lo de cada negocio va a su propia cuenta. El efectivo se cobra en el local y queda en la caja.</p>
    <table className="pn-tabla"><thead><tr><th scope="col">Cuenta</th><th scope="col">Mercado Pago</th><th scope="col">Tarjeta y transferencia</th><th scope="col">Va a la cuenta</th></tr></thead>
      <tbody>{['Canchas y clases', 'Gimnasio', 'Confitería'].map((n, i) => { const a = m(i, 'mercadopago'), t = m(i, 'tarjeta', 'transferencia'); return <tr key={n}><th scope="row">{n}</th><td data-t="Mercado Pago">{money(a)}</td><td data-t="Tarjeta y transferencia">{money(t)}</td><td data-t="Va a la cuenta"><b>{money(a + t)}</b></td></tr> })}</tbody></table></section>
}

function Dia({ s, b, now, pagos, r, ir }: P) {
  const t = today(now), [d, l] = r.q.split('|'), date = /^\d{4}-\d\d-\d\d$/.test(d) ? d : t, lugar = l === '0' || l === '1' || l === '2' ? +l : null
  const [mas, setMas] = useState(false)
  const va = (n: { q: string }) => { setMas(false); ir({ sec: 'plata', ...n }, true) }
  const dia = useMemo(() => pagos.filter((p) => iso(new Date(p.at)) === date), [pagos, date])
  const ve = dia.filter((p) => lugar === null || p.lugar === lugar), sale = salidas(s, b, date, date).filter((x) => lugar === null || x.lugar === lugar)
  const csv = () => downloadCsv(`nexo46-cobros-${date}.csv`, [['Hora', 'Negocio', 'Quién', 'Qué', 'Medio', 'Monto', 'Fecha en que se usa'], ...[...ve].reverse().map((p) => [hhmm(p.at), LUGARES[p.lugar], p.nombre, p.que, methodName(p.medio), p.monto, p.uso]), ...sale.map((x) => [hhmm(x.at), LUGARES[x.lugar], x.tipo, x.que, '', -x.monto, ''])])
  return <>
    <DayNav date={date} max={t} onChange={(x) => va({ q: `${x}${lugar === null ? '' : `|${lugar}`}` })} />
    <div className="pn-plata">
      <div className="pn-plata-n"><small>Entró{lugar === null ? '' : ` en ${LUGARES[lugar]}`}</small><b>{money(suma(ve))}</b>{sale.length > 0 && <p>Salieron {money(suma(sale))}. Quedan {money(suma(ve) - suma(sale))}.</p>}
        <div className="pn-filtros" role="group" aria-label="De qué negocio">{[null, 0, 1, 2].map((x) => <button key={`${x}`} type="button" aria-pressed={lugar === x} onClick={() => va({ q: x === null ? (date === t ? '' : date) : `${date}|${x}` })}>{x === null ? 'Todo el club' : LUGARES[x]}</button>)}</div></div>
      <dl>{METHODS.map((m) => <div key={m.id}><dt>{m.name}</dt><dd>{money(suma(ve.filter((p) => p.medio === m.id)))}</dd></div>)}</dl>
    </div>
    {lugar === null && ve.length > 0 && <Cuentas pagos={ve} />}
    <section className="nx-box"><div className="nx-box-h"><h2>{plural(ve.length, 'cobro', 'cobros')}</h2>{ve.length > 0 && <button type="button" className="nx-btn is-quiet" onClick={csv}><Download size={16} aria-hidden /> Descargar Excel</button>}</div>
      {!ve.length && <p className="nx-empty">{date === t ? 'Todavía no entró nada hoy.' : 'No entró nada ese día.'}</p>}
      <ul className="pn-cobros">{(mas ? ve : ve.slice(0, 14)).map((p) => { const I = ICONOS[p.lugar]; return <li key={`${p.lugar}${p.k}`}><i title={LUGARES[p.lugar]}><I size={18} /><span className="nx-sr">{LUGARES[p.lugar]}</span></i><span><strong>{p.nombre}</strong><small>{hhmm(p.at)}, {p.que}</small></span><span className="nx-r"><b>{money(p.monto)}</b><small>{methodName(p.medio)}</small></span>
        {p.anular && <Sure className="nx-btn is-quiet" yes="¿Anular? Sí" onYes={() => notify(p.anular!())}>Anular</Sure>}</li> })}</ul>
      {ve.length > 14 && !mas && <button type="button" className="nx-btn is-wide" onClick={() => setMas(true)}>Ver los {ve.length}</button>}
    </section>
    {sale.length > 0 && <section className="nx-box"><h2>Lo que salió</h2><ul className="pn-cobros">{sale.map((x) => { const I = ICONOS[x.lugar]; return <li key={x.k}><i title={LUGARES[x.lugar]}><I size={18} /></i><span><strong>{x.tipo}</strong><small>{hhmm(x.at)}, {x.que}</small></span><span className="nx-r"><b>−{money(x.monto)}</b></span></li> })}</ul></section>}
  </>
}

/** Cierre de mes: cada cobro cuenta en el mes en que se pagó, aunque se juegue después. */
function Mes({ s, g, b, c, now, pagos, r, ir }: P) {
  const este = ymOf(today(now)), ym = /^\d{4}-(0[1-9]|1[0-2])$/.test(r.q) ? r.q : este, [y, m] = ym.split('-').map(Number), desde = `${ym}-01`, hasta = iso(new Date(y, m, 0))
  const va = (n: number) => { const x = addMonths(ym, n); ir({ sec: 'plata', sub: 'mes', q: x === este ? '' : x }, true) }
  const l = useMemo(() => pagos.filter((p) => ymOf(iso(new Date(p.at))) === ym), [pagos, ym]), sale = useMemo(() => salidas(s, b, desde, hasta), [s, b, desde, hasta])
  const filas = LUGARES.map((nombre, i) => { const e = suma(l.filter((p) => p.lugar === i)), dev = suma(sale.filter((x) => x.lugar === i && x.tipo === 'Devolución')), gas = suma(sale.filter((x) => x.lugar === i && x.tipo === 'Gasto')); return { nombre, e, dev, gas, q: e - dev - gas } })
  const tot = filas.reduce((n, x) => ({ e: n.e + x.e, dev: n.dev + x.dev, gas: n.gas + x.gas, q: n.q + x.q }), { e: 0, dev: 0, gas: 0, q: 0 })
  const retiros = suma(sale.filter((x) => x.tipo === 'Retiro')), despues = suma(l.filter((p) => ymOf(p.uso) > ym)), antes = suma(l.filter((p) => ymOf(p.uso) < ym)), previo = suma(pagos.filter((p) => ymOf(iso(new Date(p.at))) < ym && ymOf(p.uso) === ym))
  const caja = openCaja(b), trabaCaja = caja && iso(new Date(caja.at)) <= hasta, sinExplicar = difs(s, b).filter((x) => ymOf(x.fecha) === ym && !c.explica[x.k]), hecho = c.meses[ym], termino = ym < este
  const deben = debtsOf(s, now).reduce((n, d) => n + d.amount, 0) + suma(gymDebts(g).map((d) => ({ monto: precioTipo(g, tipoVisita(g, d)) }))) + suma(people(g).filter((p) => p.held && p.pass && p.pass.until < today(now) && !gymDebts(g).some((d) => d.key === p.key)).map((p) => ({ monto: precioTipo(g, tipoDe(g, p.phone)) }))) + b.tabs.reduce((n, x) => n + sum(x.lines), 0)
  const recep = new Set(l.filter((p) => p.lugar !== 2 && p.medio === 'efectivo').map((p) => iso(new Date(p.at))).filter((d) => d < today(now) && !s.closes.some((x) => x.date === d))).size
  const pasos: [boolean, string][] = [
    [termino, termino ? 'El mes ya terminó' : `Se puede cerrar desde el ${fmtDay(`${addMonths(ym, 1)}-01`).toLowerCase()}`],
    [!trabaCaja && !recep, trabaCaja ? 'Hay una caja de la barra abierta: cerrala primero' : recep ? `${plural(recep, 'día', 'días')} con efectivo y la caja de recepción sin cerrar. No traba el cierre` : 'No quedan cajas abiertas'],
    [!sinExplicar.length, sinExplicar.length ? `${plural(sinExplicar.length, 'caja que no dio justo', 'cajas que no dieron justo')} sin explicar. No traba el cierre: sigue en Pendientes` : 'Todas las cajas están explicadas'],
  ]
  const csv = () => downloadCsv(`nexo46-mes-${ym}.csv`, [['Fecha de pago', 'Hora', 'Negocio', 'Quién', 'Qué', 'Medio', 'Monto', 'Fecha en que se usa'], ...[...l].reverse().map((p) => [iso(new Date(p.at)), hhmm(p.at), LUGARES[p.lugar], p.nombre, p.que, methodName(p.medio), p.monto, p.uso]), ...[...sale].reverse().map((x) => [iso(new Date(x.at)), hhmm(x.at), LUGARES[x.lugar], x.tipo, x.que, '', -x.monto, ''])])
  return <>
    <div className="nx-daynav"><button type="button" className="nx-ico" onClick={() => va(-1)} aria-label="Mes anterior"><ChevronLeft size={20} /></button><strong aria-live="polite">{monthLabel(ym)}</strong><button type="button" className="nx-ico" onClick={() => va(1)} disabled={ym >= este} aria-label="Mes siguiente"><ChevronRight size={20} /></button></div>
    <div className="pn-mes">
      <section className="nx-box"><h2>{ym === este ? 'Va quedando' : 'Quedó'}</h2><b className="pn-total">{money(tot.q)}</b>
        <table className="pn-tabla"><thead><tr><th scope="col">Negocio</th><th scope="col">Entró</th><th scope="col">Devuelto</th><th scope="col">Gastos</th><th scope="col">Queda</th></tr></thead>
          <tbody>{filas.map((x) => <tr key={x.nombre}><th scope="row">{x.nombre}</th><td data-t="Entró">{money(x.e)}</td><td data-t="Devuelto">{x.dev ? `−${money(x.dev)}` : money(0)}</td><td data-t="Gastos">{x.gas ? `−${money(x.gas)}` : money(0)}</td><td data-t="Queda">{money(x.q)}</td></tr>)}</tbody></table>
        {retiros > 0 && <p className="nx-sub">Además se retiraron {money(retiros)} de las cajas. No es un gasto: es plata que cambió de lugar.</p>}</section>
      <section className="nx-box"><h2>Cómo pagaron</h2><ul className="pn-medios">{METHODS.map((x) => { const v = suma(l.filter((p) => p.medio === x.id)); return <li key={x.id}><span>{x.name}</span><b>{money(v)}</b><i aria-hidden style={{ transform: `scaleX(${tot.e ? v / tot.e : 0})` }} /></li> })}</ul>
        <p className="nx-sub">La comisión de Mercado Pago y del posnet se va a restar acá cuando estén conectados.</p></section>
      <Cuentas pagos={l} />
      <section className="nx-box"><h2>Cuándo se usa</h2><ul className="pn-lineas">
        <li><span>Se pagó en {monthName(ym)} para usar más adelante</span><b>{money(despues)}</b></li>
        <li><span>Se pagó en {monthName(ym)} y era de meses anteriores</span><b>{money(antes)}</b></li>
        <li><span>Se había pagado antes y se usa en {monthName(ym)}</span><b>{money(previo)}</b></li></ul>
        <p className="nx-sub">Vencido y sin cobrar al día de hoy: {money(deben)}. No suma en ningún mes hasta que entre.</p></section>
      <section className="nx-box pn-cierre"><h2>{hecho ? 'Mes cerrado' : 'Para cerrar el mes'}</h2>
        {hecho ? <><p className="nx-sub">Lo cerró {hecho.quien} el {fmtDay(iso(new Date(hecho.at))).toLowerCase()} con {money(hecho.total)}.{hecho.total !== tot.q ? ` Después cambió: ahora da ${money(tot.q)}.` : ''}</p><Sure className="nx-btn is-quiet" yes="¿Abrir el mes de nuevo? Sí" onYes={() => { club.mes(ym, null); notify('El mes quedó abierto') }}>Abrirlo de nuevo</Sure></>
          : <><ul>{pasos.map(([ok, x], i) => <li key={i} className={ok ? 'is-ok' : ''}>{ok ? <Check size={18} aria-hidden /> : <TriangleAlert size={18} aria-hidden />}{x}</li>)}</ul>
            <button type="button" className="nx-btn is-main" disabled={!termino || !!trabaCaja} onClick={() => { club.mes(ym, tot.q); notify(`${monthLabel(ym)} quedó cerrado`, () => club.mes(ym, null)) }}><Lock size={18} aria-hidden /> Cerrar {monthName(ym)}</button></>}
        <button type="button" className="nx-btn" onClick={csv} disabled={!l.length}><Download size={18} aria-hidden /> Descargar Excel</button></section>
    </div>
  </>
}
