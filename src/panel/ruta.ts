import { useEffect, useState } from 'react'
import { releaseSheetHistory } from '../ui'

/* El panel es uno solo (#panel). Cada sección y cada solapa tienen su dirección: #panel-agenda-semana, #panel-personas~clave.
 * Lo que va después de ~ es lo elegido (una fecha, una persona, un horario). El "atrás" vuelve a la sección anterior. */
export const SECCIONES = {
  hoy: [''], pendientes: [''],
  dar: ['cancha', 'fijo', 'clase', 'gimnasio'],
  agenda: ['dia', 'semana', 'fijos', 'clases'],
  gimnasio: ['turnos', 'socios', 'profe'],
  confiteria: ['vender', 'pedidos', 'cuentas', 'carta', 'ventas', 'caja'],
  personas: [''],
  plata: ['dia', 'cajas', 'devolver', 'mes', 'reportes'],
  ajustes: ['canchas', 'clases', 'gimnasio', 'historial'],
} as const
export type Sec = keyof typeof SECCIONES
export type Ruta = { sec: Sec; sub?: string; q?: string }

/** Las direcciones de los tres paneles de antes siguen andando: llevan a su lugar en el nuevo. */
const VIEJAS: Record<string, string> = {
  admin: 'agenda', 'admin-cobrar': 'pendientes', 'admin-hoy': 'agenda', 'admin-agenda': 'agenda-semana', 'admin-suelto': 'dar', 'admin-bloquear': 'agenda',
  'admin-clases': 'ajustes-clases', 'admin-grupos': 'agenda-fijos', 'admin-caja': 'plata-cajas', 'admin-numeros': 'plata', 'admin-movimientos': 'ajustes-historial',
  'admin-ocupacion': 'plata-reportes', 'admin-reportes': 'plata-reportes', 'admin-ajustes': 'ajustes',
  adminGym: 'gimnasio', 'adminGym-personas': 'gimnasio-socios', 'adminGym-cobros': 'plata', 'adminGym-ajustes': 'ajustes-gimnasio',
  adminBar: 'confiteria', 'adminBar-pedidos': 'confiteria-pedidos', 'adminBar-cuentas': 'confiteria-cuentas', 'adminBar-ventas': 'confiteria-ventas', 'adminBar-caja': 'confiteria-caja', 'adminBar-carta': 'confiteria-carta',
}
/** Cambia una dirección vieja por la nueva, sin sumar un paso al historial. */
export function alDia() {
  const h = location.hash.slice(1)
  if (!/^admin/.test(h)) return
  history.replaceState(history.state, '', `#panel-${VIEJAS[h] ?? VIEJAS[h.split('-')[0]] ?? 'hoy'}`)
}
export const aHash = ({ sec, sub, q }: Ruta) => {
  const s = sub && sub !== SECCIONES[sec][0] ? `-${sub}` : ''
  return `#panel${sec === 'hoy' ? '' : `-${sec}${s}`}${q ? `~${encodeURIComponent(q)}` : ''}`
}
export function leer(): Required<Ruta> {
  const [dir, q = ''] = location.hash.slice(1).split('~'), [, sec, sub] = dir.split('-')
  const s = (sec && sec in SECCIONES ? sec : 'hoy') as Sec, subs = SECCIONES[s] as readonly string[]
  let que = ''; try { que = decodeURIComponent(q) } catch {}
  return { sec: s, sub: subs.includes(sub) ? sub : subs[0], q: que }
}

const alturas = new Map<string, number>()
/** Una solapa o una fecha cambian la pantalla sin sumar pasos (`queda`); una sección nueva sí suma. */
export type Ir = (r: Ruta, queda?: boolean) => void
export function useRuta(): [Required<Ruta>, Ir] {
  const [r, setR] = useState(leer)
  useEffect(() => {
    const f = () => {
      if (!/^#panel(-|~|$)/.test(location.hash)) return
      const n = leer(), h = aHash(n)
      setR((o) => { if (aHash(o) === h) return o; if (o.sec !== n.sec) requestAnimationFrame(() => scrollTo(0, alturas.get(h) ?? 0)); return n })
    }
    addEventListener('hashchange', f); addEventListener('popstate', f)
    return () => { removeEventListener('hashchange', f); removeEventListener('popstate', f) }
  }, [])
  const ir: Ir = (n, queda) => {
    const h = aHash(n)
    void releaseSheetHistory().then(() => {
      alturas.set(aHash(leer()), scrollY)
      if (queda || h === location.hash) history.replaceState(history.state, '', h)
      else history.pushState({ n46: 1 }, '', h)
      const otra = leer(); setR((o) => (aHash(o) === aHash(otra) ? { ...otra } : otra))
      if (!queda) scrollTo(0, 0)
    })
  }
  return [r, ir]
}
