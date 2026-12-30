import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, CalendarPlus, ChevronRight, Search } from 'lucide-react'
import { COURTS, addDays, allOccurrencesInWeek, fmtCode, fmtDay, iso, money, scheduleText, slotDate, startOfWeek, timeOn, courtNameOn, normPhone } from '../store'
import { waLink } from '../ui'
import { today, methodName } from '../nexo/persist'
import { GRACE, planText } from '../nexo/gym'
import { plain } from '../nexo/bar'
import { plural } from '../nexo/bits'
import { fmtPhone } from '../views/Join'
import { WhatsApp } from '../nexo/Iconos'
import { CobrarHoja } from './Cobrar'
import { debeDe, primero, type Persona } from './datos'
import { link } from './Hoy'
import type { Ir } from './ruta'

const inicial = (n: string) => n.trim().split(/\s+/).slice(0, 2).map((x) => x[0]?.toUpperCase()).join('')
const F = [['', 'Todas'], ['debe', 'Deben'], ['fijo', 'Turno fijo'], ['gym', 'Gimnasio'], ['clase', 'Clases']] as const
const TOPE = 40

export function Personas({ todas, now, q: sel, ir }: { todas: Persona[]; now: Date; q: string; ir: Ir }) {
  const [q, setQ] = useState(''), [f, setF] = useState<typeof F[number][0]>(''), [mas, setMas] = useState(false)
  const dig = q.replace(/\D/g, ''), n = plain(q.trim())
  const es = (p: Persona, x: typeof f) => x === '' || (x === 'debe' ? p.debe.length > 0 : x === 'fijo' ? p.fijos.length > 0 : x === 'gym' ? !!p.socio?.held : p.clases.length > 0)
  const l = todas.filter((p) => es(p, f) && (!n || plain(p.nombre).includes(n) || (dig.length >= 3 && p.tel.replace(/\D/g, '').includes(dig))))
  const p = todas.find((x) => x.key === sel)
  const donde = (x: Persona) => [x.fijos.length > 0 && 'turno fijo', x.socio?.held && 'gimnasio', x.clases.length > 0 && 'clases', !x.fijos.length && x.sueltos.length > 0 && 'turno único', x.favor.length > 0 && `${money(x.favor.reduce((n, y) => n + y.amount, 0))} a favor`].filter(Boolean).join(', ')
  return <div className={`pn-dos${sel ? ' is-ficha' : ''}`}>
    <div className="pn-lista">
      <header className="pn-cab"><h1>Personas</h1><p>{todas.length} entre canchas y gimnasio</p></header>
      <label className="nx-search"><Search size={20} aria-hidden /><input type="search" value={q} onChange={(e) => { setQ(e.target.value); setMas(false) }} placeholder="Nombre o teléfono" aria-label="Buscar por nombre o teléfono" autoComplete="off" /></label>
      <div className="pn-filtros" role="group" aria-label="Qué mostrar">{F.map(([id, t]) => <button key={t} type="button" aria-pressed={f === id} onClick={() => { setF(id); setMas(false) }}>{t} <small>{todas.filter((x) => es(x, id)).length}</small></button>)}</div>
      {l.length ? <ul className="pn-gente">{(mas ? l : l.slice(0, TOPE)).map((x) => <li key={x.key}><a {...link(ir, { sec: 'personas', q: x.key })} aria-current={x.key === sel || undefined}><i aria-hidden>{inicial(x.nombre)}</i><span><strong>{x.nombre}</strong><small>{donde(x) || 'Sin nada vigente'}</small></span>{x.debe.length > 0 && <b>Debe {money(debeDe(x))}</b>}<ChevronRight size={18} aria-hidden /></a></li>)}</ul>
        : <p className="nx-empty">No hay nadie {q ? `con “${q}”` : 'acá'}.</p>}
      {l.length > TOPE && !mas && <button type="button" className="nx-btn is-wide" onClick={() => setMas(true)}>Ver las {l.length}</button>}
    </div>
    <div className="pn-ficha">{p ? <Ficha key={p.key} p={p} now={now} ir={ir} /> : <div className="nx-blank"><strong>{sel ? 'Esa persona ya no está' : 'Elegí una persona'}</strong><p>Acá se ve todo lo suyo junto: turnos, gimnasio, pagos y lo que debe.</p></div>}</div>
  </div>
}

function Ficha({ p, now, ir }: { p: Persona; now: Date; ir: Ir }) {
  const [cobra, setCobra] = useState(false), [todos, setTodos] = useState(false), t = today(now), h = useRef<HTMLHeadingElement>(null)
  useEffect(() => { h.current?.focus({ preventScroll: true }) }, [])
  const ws = startOfWeek(now), debe = debeDe(p), g = p.socio, u = g?.pass?.until
  const sig = (b: Persona['fijos'][number]['b']) => [ws, addDays(ws, 7), addDays(ws, 14)].flatMap((w) => allOccurrencesInWeek(b, w)).find((d) => slotDate(d, timeOn(b, d)) > now)
  const vienen = p.sueltos.filter((x) => slotDate(x.date, x.time) > now).reverse(), clases = p.clases.filter((x) => x.date >= t).reverse()
  return <article>
    <button type="button" className="nx-btn is-quiet pn-atras" onClick={() => ir({ sec: 'personas' })}><ArrowLeft size={18} aria-hidden /> Personas</button>
    <header className="pn-ficha-h"><h2 ref={h} tabIndex={-1}>{p.nombre}</h2><p>{p.tel ? fmtPhone(p.tel) : 'Sin WhatsApp cargado'}</p>
      <div>{normPhone(p.tel) && <a className="nx-btn" target="_blank" rel="noreferrer" href={waLink(p.tel, `Hola ${primero(p.nombre)}, te escribimos de Nexo 46.`)}><WhatsApp size={18} /> Escribirle</a>}
      <a className="nx-btn" {...link(ir, { sec: 'dar', q: `p|${p.key}` })}><CalendarPlus size={18} aria-hidden /> Darle un turno</a></div></header>
    {p.debe.length > 0 ? <section className="pn-debe"><div><h3>Debe</h3><b>{money(debe)}</b></div><ul>{p.debe.map((x) => <li key={x.k}><span>{x.que}</span><b>{money(x.monto)}</b></li>)}</ul><button type="button" className="nx-btn is-main" onClick={() => setCobra(true)}>Cobrar</button></section>
      : <p className="pn-aldia">No debe nada</p>}
    {p.favor.length > 0 && <p className="pn-aldia">Tiene {money(p.favor.reduce((n, x) => n + x.amount, 0))} a favor</p>}
    {(p.fijos.length > 0 || vienen.length > 0 || clases.length > 0) && <section><h3>Canchas</h3><ul className="pn-cosas">
      {p.fijos.map(({ b }) => { const d = sig(b); return <li key={b.id}><a {...link(ir, { sec: 'agenda', sub: 'fijos', q: b.group })}><span><strong>Turno fijo, {scheduleText(b)}</strong><small>Código {fmtCode(b.code)}{d ? `. Próxima: ${fmtDay(d).toLowerCase()}, ${courtNameOn(b, d)}` : ''}</small></span><ChevronRight size={18} aria-hidden /></a></li> })}
      {vienen.map((x) => <li key={x.id}><a {...link(ir, { sec: 'agenda', q: `${x.date}|${x.id}` })}><span><strong>{fmtDay(x.date)} {x.time}</strong><small>Turno único, {COURTS.find((c) => c.id === x.courtId)?.name}</small></span><ChevronRight size={18} aria-hidden /></a></li>)}
      {clases.map((x) => <li key={`${x.k}${x.date}`}><a {...link(ir, { sec: 'agenda', q: `${x.date}|${x.k}` })}><span><strong>{fmtDay(x.date)}</strong><small>{x.que}{x.pago ? '' : ', falta pagar'}</small></span><ChevronRight size={18} aria-hidden /></a></li>)}
    </ul></section>}
    {g && <section><h3>Gimnasio</h3><ul className="pn-cosas"><li><a {...link(ir, { sec: 'gimnasio', sub: 'socios' })}><span><strong>{g.plan ? planText(g.plan) : 'Sin horario'}</strong><small>{!u ? 'Todavía no pagó ningún mes' : u < t ? `Venció el ${fmtDay(u).toLowerCase()}${g.held ? `, el lugar se guarda ${GRACE} días` : ', perdió su lugar'}` : `Pago hasta el ${fmtDay(u).toLowerCase()}${g.plan ? '' : ', falta que elija sus días'}`}</small></span><ChevronRight size={18} aria-hidden /></a></li></ul></section>}
    <section><h3>Pagos</h3>{p.pagos.length ? <ul className="pn-cosas is-plata">{(todos ? p.pagos : p.pagos.slice(0, 6)).map((x) => <li key={x.k}><span><strong>{x.que}</strong><small>{fmtDay(iso(new Date(x.at)))}, {methodName(x.medio).toLowerCase()}</small></span><b>{money(x.monto)}</b></li>)}</ul> : <p className="nx-empty">Todavía no hay pagos a su nombre.</p>}
      {p.pagos.length > 6 && !todos && <button type="button" className="nx-btn is-quiet" onClick={() => setTodos(true)}>Ver {plural(p.pagos.length, 'pago', 'pagos')}</button>}</section>
    {cobra && <CobrarHoja que={{ nombre: p.nombre, items: p.debe }} onClose={() => setCobra(false)} />}
  </article>
}
