import { useState } from 'react'
import { AlarmClock, Check, ChevronRight, Coffee, Dumbbell, UserRound } from 'lucide-react'
import { money } from '../store'
import { buzz, shieldTaps, waLink } from '../ui'

import { notify } from '../nexo/bits'
import { Pala, WhatsApp } from '../nexo/Iconos'
import type { Icono } from '../nexo/Boton'
import { CobrarHoja, DevolverHoja, ExplicarHoja } from './Cobrar'
import { EQUIPO, LUGARES, club, pospuesta, primero, type Club, type Tarea } from './datos'
import type { Ir } from './ruta'

export const ICONOS: Icono[] = [Pala, Dumbbell, Coffee]
const hace = (at: string, now: Date) => { const m = Math.max(0, Math.floor((+now - +new Date(at)) / 60000)); return m < 1 ? 'recién' : m < 60 ? `hace ${m} min` : m < 1440 ? `hace ${Math.floor(m / 60)} h` : `hace ${Math.floor(m / 1440)} ${m < 2880 ? 'día' : 'días'}` }
const manana = () => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(8, 0, 0, 0); return d.toISOString() }

/** La lista de tareas. Es la misma en Hoy (las tres más urgentes) y en Pendientes (todas). */
export function Tareas({ lista, c, now, ir }: { lista: Tarea[]; c: Club; now: Date; ir: Ir }) {
  const [abre, setAbre] = useState<Tarea | null>(null)
  return <>
    <ul className="pn-tareas">{lista.map((x) => <Fila key={x.k} x={x} c={c} now={now} ir={ir} abrir={() => setAbre(x)} />)}</ul>
    {abre?.cobrar && <CobrarHoja que={abre.cobrar} onClose={() => setAbre(null)} />}
    {abre?.devolver && <DevolverHoja o={abre.devolver} onClose={() => setAbre(null)} />}
    {abre?.explicar && <ExplicarHoja k={abre.k} que={abre.que} det={abre.det} onClose={() => setAbre(null)} />}
  </>
}
function Fila({ x, c, now, ir, abrir }: { x: Tarea; c: Club; now: Date; ir: Ir; abrir: () => void }) {
  const I = ICONOS[x.lugar], toma = c.tomadas[x.k], aviso = c.avisos[x.k], tarde = pospuesta(c, x, now)
  const hacer = () => { if (document.body.classList.contains('tap-shield')) return; const undo = x.hacer!.run(); shieldTaps(); if (undo) { buzz(10); notify(`Listo: ${x.que.charAt(0).toLowerCase()}${x.que.slice(1)}`, undo) } }
  return (
    <li className={`n${x.nivel}${toma ? ' is-tomada' : ''}`}>
      <i className="pn-lug" title={LUGARES[x.lugar]}><I size={20} /><span className="nx-sr">{LUGARES[x.lugar]}</span></i>
      <div className="pn-t-txt">
        {x.ver ? <button type="button" onClick={() => ir(x.ver!)}>{x.que}</button> : <strong>{x.que}</strong>}
        <small>{x.det}{aviso && <span className="pn-aviso">Recordado {hace(aviso, now)}</span>}</small>
      </div>
      {x.monto !== undefined && <b className="pn-t-monto">{money(x.monto)}</b>}
      <div className="pn-t-acts">
        {x.hacer ? <button type="button" className="nx-btn is-main" onClick={hacer}><Check size={18} aria-hidden /> {x.hacer.texto}</button>
          : x.cobrar ? <button type="button" className="nx-btn is-main" onClick={abrir}>Cobrar</button>
          : x.devolver ? <button type="button" className="nx-btn is-main" onClick={abrir}>Resolver</button>
          : x.explicar ? <button type="button" className="nx-btn is-main" onClick={abrir}>Explicar</button>
          : <button type="button" className="nx-btn is-main" onClick={() => ir(x.ver!)}>{x.verTexto ?? 'Ver'} <ChevronRight size={18} aria-hidden /></button>}
        {x.tel && x.msg && <a className="pn-ico" target="_blank" rel="noreferrer" href={waLink(x.tel, x.msg)} onClick={() => club.aviso(x.k)} aria-label={`Escribirle a ${primero(x.nombre ?? '')} por WhatsApp`} title="Escribir por WhatsApp"><WhatsApp size={20} /></a>}
        {tarde ? <button type="button" className="nx-btn is-quiet" onClick={() => club.luego(x.k, '')}>Traer de nuevo</button>
          : x.nivel > 0 && <button type="button" className="pn-ico" onClick={() => { club.luego(x.k, manana()); notify('Vuelve mañana a las 8', () => club.luego(x.k, '')) }} aria-label="Dejar para mañana" title="Dejar para mañana"><AlarmClock size={20} aria-hidden /></button>}
        <label className="pn-quien" title={toma ? `La tomó ${toma.quien} ${hace(toma.at, now)}` : 'Nadie la tomó'}><UserRound size={16} aria-hidden /><span className="nx-sr">Quién la resuelve</span>
          <select value={toma?.quien ?? ''} onChange={(e) => club.toma(x.k, e.target.value)}><option value="">Sin tomar</option>{EQUIPO.map((n) => <option key={n} value={n}>{n === c.yo ? `${n} (vos)` : n}</option>)}</select>
          {toma && <small>{hace(toma.at, now)}</small>}</label>
      </div>
    </li>
  )
}

const NIVEL = ['No puede esperar', 'Para hoy', 'En estos días']
export function Pendientes({ lista, c, now, ir }: { lista: Tarea[]; c: Club; now: Date; ir: Ir }) {
  const [f, setF] = useState<'' | 'mias' | 0 | 1 | 2>('')
  const ya = lista.filter((x) => !pospuesta(c, x, now)), tarde = lista.filter((x) => pospuesta(c, x, now))
  const va = (x: Tarea) => f === '' || (f === 'mias' ? c.tomadas[x.k]?.quien === c.yo : x.lugar === f), ve = ya.filter(va)
  const chips: [typeof f, string, number][] = [['', 'Todas', ya.length], [0, 'Canchas', ya.filter((x) => x.lugar === 0).length], [1, 'Gimnasio', ya.filter((x) => x.lugar === 1).length], [2, 'Confitería', ya.filter((x) => x.lugar === 2).length], ['mias', 'Las mías', ya.filter((x) => c.tomadas[x.k]?.quien === c.yo).length]]
  const suma = ve.reduce((n, x) => n + (x.cobrar ? x.monto ?? 0 : 0), 0)
  return <>
    <header className="pn-cab"><h1>Pendientes</h1>{suma > 0 && <p>Hay <b>{money(suma)}</b> por cobrar en esta lista</p>}</header>
    <div className="pn-filtros" role="group" aria-label="Qué mostrar">{chips.map(([id, t, n]) => <button key={t} type="button" aria-pressed={f === id} onClick={() => setF(id)}>{t} <small>{n}</small></button>)}</div>
    {NIVEL.map((t, n) => { const l = ve.filter((x) => x.nivel === n); return l.length > 0 && <section key={t} className={`pn-grupo n${n}`}><h2>{t} <small>{l.length}</small></h2><Tareas lista={l} c={c} now={now} ir={ir} /></section> })}
    {!ve.length && <div className="nx-blank"><Check size={30} aria-hidden /><strong>{f === 'mias' ? 'No tomaste ninguna tarea' : 'Está todo al día'}</strong><p>{f === 'mias' ? 'En cada tarea podés elegir quién la resuelve, para que dos personas no hagan lo mismo.' : 'No queda nada por cobrar, avisar ni resolver.'}</p></div>}
    {tarde.length > 0 && f === '' && <section className="pn-grupo n3"><h2>Para mañana <small>{tarde.length}</small></h2><Tareas lista={tarde} c={c} now={now} ir={ir} /></section>}
  </>
}
