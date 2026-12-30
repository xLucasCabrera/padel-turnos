import React, { useState, type ReactNode } from 'react'
import logo from "../assets/logo-dark.webp"
import { ChevronLeft, ChevronRight, Lock, Plus } from 'lucide-react'
import { COURTS, TIMES, WEEKDAYS, addDays, countText, dayCount, fmtDay, fromIso, iso, slotDate, slotLive, slotOver, startOfWeek } from '../store'
import { today } from '../nexo/persist'
import { Tabs, dayLabel } from '../nexo/bits'
import { BlockHitsSheet, BlockSheet, ClassSheet, SingleInfoSheet, SingleSheet, TurnSheet } from '../views/AdminOps'
import { Groups } from '../views/AdminLists'
import { ClassesAdmin } from '../views/AdminClases'
import { cancha, huecoEn, type Estado, type Hueco } from './datos'
import { claseDe } from './Hoy'
import type { Ir, Ruta } from './ruta'

/** Las herramientas de Canchas que ya andaban bien se usan tal cual; viejo.css las viste como el resto del panel. */
export const Viejo = ({ children }: { children: ReactNode }) => (
  <div className="pn-viejo" style={{ '--logo-oscuro': `url(${logo})` } as React.CSSProperties}>{children}</div>
)

export function Agenda({ s, now, r, ir }: { s: Estado; now: Date; r: Required<Ruta>; ir: Ir }) {
  const t = today(now), [d, id] = r.sub === 'dia' || r.sub === 'semana' ? r.q.split('|') : ['']
  const date = /^\d{4}-\d\d-\d\d$/.test(d) ? d : t
  const [cerrar, setCerrar] = useState(false)
  const a = (n: Partial<Ruta>) => ir({ sec: 'agenda', sub: r.sub, q: date === t ? '' : date, ...n }, true)
  return <>
    <header className="pn-cab"><h1>Agenda</h1>{(r.sub === 'dia' || r.sub === 'semana') && <button type="button" className="nx-btn" onClick={() => setCerrar(true)}><Lock size={18} aria-hidden /> Cerrar una cancha</button>}</header>
    <Tabs items={[{ id: 'dia', label: 'Día' }, { id: 'semana', label: 'Semana' }, { id: 'fijos', label: 'Turnos fijos' }, { id: 'clases', label: 'Clases' }]} value={r.sub} onChange={(sub) => a({ sub })} />
    {r.sub === 'dia' && <Dia key={`${date}${id ?? ''}`} s={s} now={now} date={date} abre={id} cambia={(q) => a({ q: q === t ? '' : q })} />}
    {r.sub === 'semana' && <Semana s={s} now={now} date={date} cambia={(q) => a({ q: q === t ? '' : q })} ver={(q) => a({ sub: 'dia', q: q === t ? '' : q })} />}
    {r.sub === 'fijos' && <Viejo><Groups key={r.q} initialQ={r.q} /></Viejo>}
    {r.sub === 'clases' && <>
      <div className="pn-filtros" role="group" aria-label="Qué mirar">{[['', 'Quién viene'], ['horarios', 'Horarios, profes y precio']].map(([q, x]) => <button key={x} type="button" aria-pressed={(r.q === 'horarios' ? r.q : '') === q} onClick={() => ir({ sec: 'agenda', sub: 'clases', q }, true)}>{x}</button>)}</div>
      <Viejo>{r.q === 'horarios' ? <ClassesAdmin /> : <Groups tab="clases" />}</Viejo></>}
    {cerrar && <BlockSheet onClose={() => setCerrar(false)} />}
  </>
}

type Abierta = { x: Hueco; date: string } | { nuevo: { courtId: string; date: string; time: string } }
function Dia({ s, now, date, abre, cambia }: { s: Estado; now: Date; date: string; abre?: string; cambia: (d: string) => void }) {
  const t = today(now), lun = startOfWeek(fromIso(date)), dias = Array.from({ length: 7 }, (_, i) => iso(addDays(lun, i)))
  const filas = TIMES.map((h) => ({ h, c: COURTS.map((k) => huecoEn(s, k.id, date, h, now)) }))
  const [open, setOpen] = useState<Abierta | null>(() => { const x = abre && filas.flatMap((f) => f.c).find((y) => [y.b?.id, y.s?.id, y.k?.id, y.bl?.id].includes(abre)); return x ? { x, date } : null })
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
    <table className="pn-agenda"><thead><tr><th><span className="nx-sr">Horario</span></th>{COURTS.map((k) => <th key={k.id} scope="col">{k.name}</th>)}</tr></thead>
      <tbody>{filas.map(({ h, c }) => { const vivo = slotLive(date, h, 90, now), fue = slotOver(date, h, 90, now), abierto = slotDate(date, h) > now; return (
        <tr key={h} className={vivo ? 'is-ahora' : fue ? 'is-ya' : ''}><th scope="row">{h}{vivo && <small>Ahora</small>}</th>
          {c.map((x, i) => { const k = COURTS[i]; return <td key={k.id}>{x.tipo === 'libre'
            ? abierto ? <button type="button" className="pn-hueco" onClick={() => setOpen({ nuevo: { courtId: k.id, date, time: h } })} aria-label={`Anotar en la ${k.name} a las ${h}${x.sub ? `. ${x.sub}` : ''}`}><Plus size={18} aria-hidden /><span>{x.sub || 'Anotar'}</span></button> : <span className="pn-hueco is-fue">{x.sub}</span>
            : <button type="button" className={`pn-turno ${claseDe(x)}`} onClick={() => setOpen({ x, date })} aria-label={`${k.name}, ${h}: ${x.quien}, ${x.sub}`}><strong>{x.quien}</strong><small>{x.sub}</small></button>}</td> })}
        </tr>) })}</tbody></table>
    {open && 'nuevo' in open && <SingleSheet en={open.nuevo} onClose={cerrar} />}
    {open && 'x' in open && (open.x.b ? <TurnSheet b={open.x.b} date={date} onClose={cerrar} /> : open.x.s ? <SingleInfoSheet id={open.x.s.id} onClose={cerrar} /> : open.x.k ? <ClassSheet k={open.x.k} date={date} onClose={cerrar} /> : open.x.bl ? <BlockHitsSheet bl={open.x.bl} onClose={cerrar} /> : null)}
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
