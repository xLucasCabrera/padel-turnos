import React, { useState, type ReactNode } from 'react'
import logo from "../assets/logo-dark.webp"
import { ChevronDown, ChevronLeft, ChevronRight, Lock, Plus, Settings } from 'lucide-react'
import { COURTS, TIMES, WEEKDAYS, addDays, countText, dayCount, fmtDay, fromIso, iso, slotDate, slotLive, slotOver, startOfWeek } from '../store'
import { today } from '../nexo/persist'
import { Tabs, dayLabel } from '../nexo/bits'
import { BlockHitsSheet, BlockSheet, ClassSheet, SingleInfoSheet, TurnSheet } from '../views/AdminOps'
import { Groups } from '../views/AdminLists'
import { cancha, huecoEn, type Estado, type Hueco } from './datos'
import { claseDe, link } from './Hoy'
import type { Ir, Ruta } from './ruta'

/** Las herramientas de Canchas que ya andaban bien se usan tal cual; viejo.css las viste como el resto del panel. */
export const Viejo = ({ children }: { children: ReactNode }) => (
  <div className="pn-viejo" style={{ '--logo-oscuro': `url(${logo})` } as React.CSSProperties}>{children}</div>
)

export function Agenda({ s, now, r, ir }: { s: Estado; now: Date; r: Required<Ruta>; ir: Ir }) {
  const t = today(now), [d, id] = r.sub === 'dia' || r.sub === 'semana' ? r.q.split('|') : ['']
  const date = /^\d{4}-\d\d-\d\d$/.test(d) ? d : t
  const [cerrar, setCerrar] = useState<string | null>(null)
  const a = (n: Partial<Ruta>) => ir({ sec: 'agenda', sub: r.sub, q: date === t ? '' : date, ...n }, true)
  return <>
    <header className="pn-cab"><h1>Canchas</h1>{(r.sub === 'dia' || r.sub === 'semana') && <button type="button" className="nx-btn" onClick={() => setCerrar('')}><Lock size={18} aria-hidden /> Cerrar una cancha</button>}</header>
    <Tabs items={[{ id: 'dia', label: 'Día' }, { id: 'semana', label: 'Semana' }, { id: 'fijos', label: 'Turnos fijos' }, { id: 'clases', label: 'Clases' }]} value={r.sub} onChange={(sub) => a({ sub })} />
    {r.sub === 'dia' && <Dia key={`${date}${id ?? ''}`} s={s} now={now} date={date} abre={id} cambia={(q) => a({ q: q === t ? '' : q })} cierra={setCerrar} dar={(q, sub) => ir({ sec: 'dar', sub, q })} />}
    {r.sub === 'semana' && <Semana s={s} now={now} date={date} cambia={(q) => a({ q: q === t ? '' : q })} ver={(q) => a({ sub: 'dia', q: q === t ? '' : q })} />}
    {r.sub === 'fijos' && <Viejo><Groups key={r.q} initialQ={r.q} /></Viejo>}
    {r.sub === 'clases' && <><Viejo><Groups tab="clases" anotar={(q) => ir({ sec: 'dar', sub: 'clase', q })} /></Viejo>
      <a className="nx-btn is-quiet pn-lleva" {...link(ir, { sec: 'ajustes', sub: 'clases' })}><Settings size={18} aria-hidden /> Cambiar horarios, profes o precio</a></>}
    {cerrar !== null && <BlockSheet court={cerrar} date={date} onClose={() => setCerrar(null)} />}
  </>
}

type Abierta = { x: Hueco; date: string }
function Dia({ s, now, date, abre, cambia, dar, cierra }: { cierra: (court: string) => void; dar: (q: string, sub?: string) => void; s: Estado; now: Date; date: string; abre?: string; cambia: (d: string) => void }) {
  const t = today(now), lun = startOfWeek(fromIso(date)), dias = Array.from({ length: 7 }, (_, i) => iso(addDays(lun, i)))
  const filas = TIMES.map((h) => ({ h, c: COURTS.map((k) => huecoEn(s, k.id, date, h, now)) }))
  const [open, setOpen] = useState<Abierta | null>(() => { const x = abre && filas.flatMap((f) => f.c).find((y) => [y.b?.id, y.s?.id, y.k?.id, y.bl?.id].includes(abre)); return x ? { x, date } : null })
  const [antes, setAntes] = useState(!!abre), pasadas = date === t ? filas.filter(({ h }) => slotOver(date, h, 90, now)).length : 0
  const paso = (n: number) => cambia(iso(addDays(fromIso(date), n)))
  const cerrar = () => setOpen(null)
  return <>
    <div className="pn-dias">
      <button type="button" className="pn-ico" onClick={() => paso(-7)} aria-label="Semana anterior"><ChevronLeft size={20} /></button>
      <div role="group" aria-label="Día">{dias.map((d) => { const n = dayCount(s, d); return <button key={d} type="button" aria-pressed={d === date} className={d === t ? 'is-hoy' : ''} onClick={() => cambia(d)} aria-label={`${fmtDay(d)}, ${countText(n)}`}><small>{d === t ? 'Hoy' : WEEKDAYS[fromIso(d).getDay()]}</small><b>{fromIso(d).getDate()}</b><i aria-hidden style={{ transform: `scaleX(${Math.min(1, (n.turns + n.classes) / (TIMES.length * COURTS.length))})` }} /></button> })}</div>
      <button type="button" className="pn-ico" onClick={() => paso(7)} aria-label="Semana siguiente"><ChevronRight size={20} /></button>
    </div>
    <p className="pn-lead"><span><b>{dayLabel(date)}</b>{dayLabel(date) !== fmtDay(date) ? `, ${fmtDay(date).toLowerCase()}` : ''}: {countText(dayCount(s, date))}</span>
      <span className="pn-clave" aria-hidden><i className="h-fijo e-pago" />Pago<i className="h-fijo e-falta" />Falta pagar<i className="h-fijo e-debe" />Debe<i className="h-clase" />Clase</span></p>
    <table className="pn-agenda"><thead><tr><th><span className="nx-sr">Horario</span></th>{COURTS.map((k) => <th key={k.id} scope="col">{date >= t ? <button type="button" onClick={() => cierra(k.id)} title={`Cerrar la ${k.name}`} aria-label={`${k.name}. Cerrar esta cancha`}>{k.name}<Lock size={16} aria-hidden /></button> : k.name}</th>)}</tr></thead>
      <tbody>{pasadas > 1 && <tr className="pn-antes"><td colSpan={COURTS.length + 1}><button type="button" aria-expanded={antes} onClick={() => setAntes(!antes)}><ChevronDown size={18} aria-hidden style={{ transform: antes ? 'rotate(180deg)' : undefined }} />{antes ? 'Ocultar lo que ya pasó' : `Ver los ${pasadas} horarios que ya pasaron`}</button></td></tr>}
        {(antes || pasadas < 2 ? filas : filas.slice(pasadas)).map(({ h, c }) => { const vivo = slotLive(date, h, 90, now), fue = slotOver(date, h, 90, now), abierto = slotDate(date, h) > now; return (
        <tr key={h} className={vivo ? 'is-ahora' : fue ? 'is-ya' : ''}><th scope="row">{h}{vivo && <small>Ahora</small>}</th>
          {c.map((x, i) => { const k = COURTS[i]; return <td key={k.id}>{x.tipo === 'libre'
            ? abierto ? <button type="button" className={`pn-hueco ${x.sub ? "is-lib" : ""}`} onClick={() => dar(`${date}|${k.id}|${h}`)} aria-label={`Anotar en la ${k.name} a las ${h}${x.sub ? `. ${x.sub}` : ''}`}><Plus size={18} aria-hidden /><span>{x.sub || 'Anotar'}</span></button> : <span className="pn-hueco is-fue">{x.sub}</span>
            : <button type="button" className={`pn-turno ${claseDe(x)}`} onClick={() => setOpen({ x, date })} aria-label={`${k.name}, ${h}: ${x.quien}, ${x.sub}`}><strong>{x.quien}</strong><small>{x.sub}</small></button>}</td> })}
        </tr>) })}</tbody></table>
    {open && (open.x.b ? <TurnSheet b={open.x.b} date={date} onClose={cerrar} /> : open.x.s ? <SingleInfoSheet id={open.x.s.id} onClose={cerrar} /> : open.x.k ? <ClassSheet k={open.x.k} date={date} onClose={cerrar} anotar={() => { cerrar(); dar(`${open.x.k!.id}|${date}`, 'clase') }} /> : open.x.bl ? <BlockHitsSheet bl={open.x.bl} onClose={cerrar} /> : null)}
  </>
}

/** La semana: cuántas canchas quedan en cada horario. Tocar un casillero lleva a ese día. */
function Semana({ s, now, date, cambia, ver }: { s: Estado; now: Date; date: string; cambia: (d: string) => void; ver: (d: string) => void }) {
  const t = today(now), lun = startOfWeek(fromIso(date)), dias = Array.from({ length: 7 }, (_, i) => iso(addDays(lun, i)))
  return <>
    <div className="pn-dias is-sem"><button type="button" className="pn-ico" onClick={() => cambia(iso(addDays(fromIso(date), -7)))} aria-label="Semana anterior"><ChevronLeft size={20} /></button>
      <strong>{dias.includes(t) ? 'Esta semana' : `Semana del ${fmtDay(dias[0]).toLowerCase()}`}</strong>
      <button type="button" className="pn-ico" onClick={() => cambia(iso(addDays(fromIso(date), 7)))} aria-label="Semana siguiente"><ChevronRight size={20} /></button></div>
    <table className="pn-sem"><thead><tr><th><span className="nx-sr">Horario</span></th>{dias.map((d) => <th key={d} scope="col"><button type="button" className={d === t ? 'is-hoy' : ''} onClick={() => ver(d)} aria-label={`Ver ${fmtDay(d)}`}><small>{WEEKDAYS[fromIso(d).getDay()]}</small>{fromIso(d).getDate()}</button></th>)}</tr></thead>
      <tbody>{TIMES.map((h) => <tr key={h}><th scope="row">{h}</th>{dias.map((d) => { const c = COURTS.map((k) => huecoEn(s, k.id, d, h, now)), libres = c.filter((x) => x.tipo === 'libre').length, ya = slotDate(d, h) <= now; return (
        <td key={d}><button type="button" className={ya ? 'is-ya' : ''} onClick={() => ver(d)} aria-label={`${fmtDay(d)} ${h}: ${ya ? `${3 - libres} jugadas` : libres ? `${libres} libres` : 'completo'}`}><span aria-hidden>{c.map((x, i) => <i key={COURTS[i].id} className={claseDe(x)} title={`${cancha(COURTS[i].id)}: ${x.quien || 'libre'}`} />)}</span><small aria-hidden>{ya ? '' : libres ? `${libres} ${libres === 1 ? 'libre' : 'libres'}` : 'Completo'}</small></button></td>) })}</tr>)}</tbody></table>
  </>
}
