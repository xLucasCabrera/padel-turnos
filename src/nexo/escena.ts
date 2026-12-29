import { useLayoutEffect, type RefObject } from 'react'
import { reduced } from '../ui'

/** A qué altura de la pantalla viaja la pelota y pega. Más abajo = los efectos entran antes al ir bajando. */
export const ALTURA = .74

/* Las escenas de la landing. Cada [data-escena] recibe dos números que su CSS usa para mover las capas:
 *   --e  de 0 a 1 mientras entra; vale 1 justo cuando su [data-centro] (o ella misma) llega a la altura de la pelota (74 % de la pantalla, ver linea.ts)
 *        (con ese número se prende .is-on; data-escena=".5" la prende antes)
 *   --s  de 0 a 1 mientras sale por arriba.
 * Solo se escriben cuando la escena está a la vista. Con "reducir movimiento" quedan armadas y quietas. */
export function useEscenas(root: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const el = root.current
    if (!el) return
    // Los números van solo a las capas que se mueven ([data-capa]): ponerlos en la sección obliga a recalcular todo lo de adentro
    const capas = (n: HTMLElement) => { const c = [...n.querySelectorAll<HTMLElement>('[data-capa]')]; return c.length ? c : [n] }
    const all = [...el.querySelectorAll<HTMLElement>('[data-escena]')].map((n) => ({ n, c: n.querySelector<HTMLElement>('[data-centro]') ?? n, m: capas(n), on: Number(n.dataset.escena) || .94, last: '' }))
    if (reduced()) { all.forEach(({ n, m }) => { m.forEach((x) => { x.style.setProperty('--e', '1'); x.style.setProperty('--s', '0') }); n.classList.add('is-on') }); return }
    let frame = 0
    const clamp = (v: number) => Math.min(1, Math.max(0, v))
    const run = () => {
      frame = 0
      const vh = window.innerHeight
      const read = all.map(({ n, c }) => { const r = n.getBoundingClientRect(), k = c === n ? r : c.getBoundingClientRect(); return { r, mid: (k.top + k.height / 2) / vh } })
      read.forEach(({ r, mid }, i) => {
        const a = all[i]
        if (a.last && (r.bottom < -200 || r.top > vh + 200)) return
        if (!r.height) return
        const e = clamp((ALTURA + .5 - mid) / .5), s = clamp(-r.top / r.height), v = `${e.toFixed(3)}|${s.toFixed(3)}`
        if (v === a.last) return
        a.last = v
        for (const m of a.m) { m.style.setProperty('--e', e.toFixed(3)); m.style.setProperty('--s', s.toFixed(3)) }
        a.n.classList.toggle('is-on', e > a.on)
      })
    }
    const ask = () => { if (!frame) frame = requestAnimationFrame(run) }
    run()
    window.addEventListener('scroll', ask, { passive: true }); window.addEventListener('resize', ask)
    return () => { cancelAnimationFrame(frame); window.removeEventListener('scroll', ask); window.removeEventListener('resize', ask) }
  }, [root])
}
