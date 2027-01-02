import { useState } from 'react'
import { ChevronDown, RotateCcw, Wallet } from 'lucide-react'
import { money } from '../store'
import { MoneyInput, buzz } from '../ui'
import { Dentro } from './Boton'
import { Sure, hhmm, notify } from './bits'

/* Lo que comparten la caja de recepción y la de la barra: se mira, se mueve y se cierra igual en las dos. */
type Tipo = 'gasto' | 'retiro' | 'ingreso'
type Mov = { id: string; at: string; kind: Tipo; amount: number; text: string }
const KIND: Record<Tipo, [string, string]> = { gasto: ['Gasto', 'En qué se gastó'], retiro: ['Retiro', 'Quién se lo llevó'], ingreso: ['Ingreso', 'De dónde salió'] }

/** Cuánto tiene que haber. Arranca tapado: el que cierra cuenta primero, sin saber a cuánto tiene que llegar. */
export function TieneQueHaber({ total, filas, pie, visto = false }: { total: number; filas: [string, number][]; pie: string; visto?: boolean }) {
  const [ve, setVe] = useState(false), on = ve || visto
  return <section className="nx-box nx-drawer"><div className="nx-box-h"><h2>El cajón</h2>{!visto && <button type="button" className="nx-btn is-quiet" aria-expanded={on} onClick={() => setVe(!ve)}>{on ? 'Ocultar' : 'Ver cuánto tiene que haber'} <ChevronDown size={18} aria-hidden style={{ transform: on ? 'rotate(180deg)' : undefined }} /></button>}</div>
    {on ? <><b className="nx-huge">{money(total)}</b>
      <dl>{filas.filter(([, n], i) => i === 0 || n !== 0).map(([t, n], i) => <div key={t}><dt>{t}</dt><dd>{i === 0 ? '' : n < 0 ? '− ' : '+ '}{money(Math.abs(n))}</dd></div>)}</dl>{pie && <p>{pie}</p>}</>
      : <p>Para cerrar, primero contá los billetes. Después se compara solo.</p>}</section>
}

/** Plata que entra o sale del cajón sin ser una venta. Nunca puede salir más de lo que hay. */
export function Salidas({ hay, moves, anotar, quitar }: { hay: number; moves: Mov[]; anotar: (k: Tipo, n: number, t: string) => boolean; quitar: (id: string) => void }) {
  const [kind, setKind] = useState<Tipo>('gasto'), [amount, setAmount] = useState<number | ''>(''), [text, setText] = useState('')
  const over = kind !== 'ingreso' && amount !== '' && amount > hay
  return <form className="nx-box" onSubmit={(e) => { e.preventDefault(); if (!amount || !text.trim() || over) return; if (anotar(kind, amount, text.trim())) { notify(`${KIND[kind][0]} de ${money(amount)} anotado`); setAmount(''); setText('') } }}>
    <h2>Entró o salió plata</h2>
    <div className="nx-seg" role="group" aria-label="Tipo">{(Object.keys(KIND) as Tipo[]).map((k) => <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}>{KIND[k][0]}</button>)}</div>
    <div className="nx-f2"><label className="nx-f"><span>Monto</span><MoneyInput value={amount} onChange={setAmount} placeholder="0" /></label><label className="nx-f"><span>{KIND[kind][1]}</span><input value={text} onChange={(e) => setText(e.target.value)} maxLength={60} autoComplete="off" /></label></div>
    {over && <p className="nx-err" role="alert">En el cajón hay {money(hay)}: no puede salir más que eso. Si falta anotar plata que entró, cargala como Ingreso.</p>}
    <button type="submit" className="nx-btn is-wide" disabled={!amount || !text.trim() || over}>Anotar</button>
    {moves.length > 0 && <ul className="nx-list is-tight">{[...moves].reverse().map((x) => <li key={x.id}><span><strong>{x.text || KIND[x.kind][0]}</strong><small>{KIND[x.kind][0]}, {hhmm(x.at)}</small></span><b>{x.kind === 'ingreso' ? '+' : '−'} {money(x.amount)}</b><Sure className="nx-btn is-quiet" yes="¿Quitar? Sí" onYes={() => { quitar(x.id); notify('Movimiento quitado') }}>Quitar</Sure></li>)}</ul>}
  </form>
}

/** Cerrar en dos pasos: contar, y recién ahí comparar. */
export function Cierre({ debe, avisos = [], cerrar }: { debe: number; avisos?: string[]; cerrar: (contado: number, nota: string) => void }) {
  const [n, setN] = useState<number | ''>(''), [ve, setVe] = useState(false), [nota, setNota] = useState('')
  const dif = (n || 0) - debe
  return <form className="nx-box nx-cierre" onSubmit={(e) => { e.preventDefault(); if (n === '') return; if (!ve) { setVe(true); return } buzz([10, 40, 14]); cerrar(n, nota.trim()) }}>
    <h2>Cerrar la caja</h2>
    {avisos.map((x) => <p key={x} className="nx-err">{x}</p>)}
    {!ve ? <>
      <label className="nx-f"><span>Contá los billetes del cajón</span><MoneyInput value={n} onChange={setN} placeholder="0" /></label>
      <button type="submit" className="nx-cta" disabled={n === ''}><Dentro icono={Wallet}>Comparar</Dentro></button>
    </> : <>
      <div className={`nx-compara${dif ? ' is-bad' : ''}`} role="status"><strong>{dif === 0 ? 'Da justo' : dif > 0 ? `Sobran ${money(dif)}` : `Faltan ${money(-dif)}`}</strong>
        <dl><div><dt>Contaste</dt><dd>{money(n || 0)}</dd></div><div><dt>Tiene que haber</dt><dd>{money(debe)}</dd></div></dl></div>
      {dif !== 0 && <label className="nx-f"><span>¿Qué pasó? (si todavía no sabés, queda en Pendientes)</span><input value={nota} onChange={(e) => setNota(e.target.value)} maxLength={120} autoComplete="off" /></label>}
      <button type="submit" className="nx-cta"><Dentro icono={Wallet} flecha={false}>Cerrar la caja</Dentro></button>
      <button type="button" className="nx-btn is-wide" onClick={() => setVe(false)}><RotateCcw size={18} aria-hidden /> Contar de nuevo</button>
    </>}
  </form>
}
