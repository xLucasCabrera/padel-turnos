import { actions } from '../store'
import { Sure, Tabs, notify } from '../nexo/bits'
import { bar } from '../nexo/bar'
import { gym } from '../nexo/gym'
import { AjustesGym } from '../nexo/PanelGym'
import { AjustesCanchas } from '../views/AdminAjustes'
import { ClassesAdmin } from '../views/AdminClases'
import { Movements } from '../views/AdminLists'
import { Viejo } from './Agenda'
import { club } from './datos'
import type { Ir, Ruta } from './ruta'

export function Ajustes({ r, ir }: { r: Required<Ruta>; ir: Ir }) {
  return <>
    <header className="pn-cab"><h1>Ajustes</h1></header>
    <Tabs items={[{ id: 'canchas', label: 'Canchas' }, { id: 'clases', label: 'Clases y profes' }, { id: 'gimnasio', label: 'Gimnasio' }, { id: 'historial', label: 'Historial' }]} value={r.sub} onChange={(sub) => ir({ sec: 'ajustes', sub }, true)} />
    {r.sub === 'canchas' && <Viejo><AjustesCanchas /></Viejo>}
    {r.sub === 'clases' && <Viejo><ClassesAdmin /></Viejo>}
    {r.sub === 'gimnasio' && <AjustesGym />}
    {r.sub === 'historial' && <Viejo><Movements /></Viejo>}
    <footer className="pn-reinicia"><p>Estos datos son de ejemplo y se guardan en este aparato.</p>
      <Sure className="nx-btn is-quiet" yes="¿Borrar lo cargado y empezar de cero? Sí" onYes={() => { actions.reset(); gym.reset(); bar.reset(); club.reset(); try { sessionStorage.removeItem('nexo46-venta-a-medias') } catch {} notify('La demo volvió a los datos de ejemplo') }}>Reiniciar la demo</Sure></footer>
  </>
}
