import { Check, Minus } from 'lucide-react'
import { Tabs } from '../nexo/bits'
import { AjustesGym } from '../nexo/PanelGym'
import { AjustesCanchas } from '../views/AdminAjustes'
import { Movements } from '../views/AdminLists'
import { Viejo } from './Agenda'
import type { Ir, Ruta } from './ruta'

/** Propuesta de accesos del plan: se activa cuando haya usuarios de verdad. */
const QUIEN = [
  { n: 'Dueña', entra: 'Hoy', puede: 'Todo', no: 'Borrar el historial de cambios' },
  { n: 'Recepción', entra: 'Agenda', puede: 'Canchas, gimnasio, personas y su caja', no: 'Precios, reportes y usuarios. Una devolución la pide, no la hace' },
  { n: 'Barra', entra: 'Pedidos', puede: 'Vender, pedidos, su caja y marcar que algo no hay', no: 'Ver la plata de los otros negocios. Una devolución la pide, no la hace' },
  { n: 'Profe', entra: 'Sus clases', puede: 'Ver anotados y tomar asistencia', no: 'Ver montos' },
]
export function Ajustes({ r, ir }: { r: Required<Ruta>; ir: Ir }) {
  return <>
    <header className="pn-cab"><h1>Ajustes</h1></header>
    <Tabs items={[{ id: 'canchas', label: 'Canchas' }, { id: 'gimnasio', label: 'Gimnasio' }, { id: 'accesos', label: 'Quién entra a qué' }, { id: 'historial', label: 'Historial de cambios' }]} value={r.sub} onChange={(sub) => ir({ sec: 'ajustes', sub }, true)} />
    {r.sub === 'canchas' && <Viejo><AjustesCanchas /></Viejo>}
    {r.sub === 'gimnasio' && <AjustesGym />}
    {r.sub === 'historial' && <Viejo><Movements /></Viejo>}
    {r.sub === 'accesos' && <>
      <p className="nx-lead">Es la propuesta. En esta demo todos ven todo: los accesos empiezan a valer cuando cada uno entre con su usuario.</p>
      <ul className="pn-acc">{QUIEN.map((x) => <li key={x.n}><h2>{x.n}</h2><p>Al entrar ve <b>{x.entra}</b></p><p><Check size={18} aria-hidden /><span>{x.puede}</span></p><p className="no"><Minus size={18} aria-hidden /><span>{x.no}</span></p></li>)}</ul></>}
  </>
}
