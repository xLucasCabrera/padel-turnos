import { ArrowRight } from 'lucide-react'
import fotoPesas from '../assets/gimnasio-pesas.webp'
import fotoBar from '../assets/confiteria.webp'
import { addDays, fromIso, iso, money } from '../store'
import type { View } from '../App'
import { SLOTS, closedFor, leftAt, slotStart, slotText, useGym, type Gym } from './gym'
import { useBar } from './bar'
import { today, useNow } from './persist'
import { dayLabel, plural } from './bits'

/** El próximo turno del gimnasio con lugar, de hoy en adelante. */
function nextGym(g: Gym, now: Date) {
  for (let d = 0; d < 14; d++) {
    const date = iso(addDays(fromIso(today(now)), d))
    for (const slot of SLOTS) if (slotStart(date, slot) > now && !closedFor(g, date, slot)) {
      const left = leftAt(g, date, slot)
      if (left > 0) return `${dayLabel(date)} de ${slotText(slot)}: ${plural(left, 'lugar', 'lugares')}`
    }
  }
}

/** En la portada, después de las canchas: el gimnasio y la confitería, con lo que hay ahora. */
export function Lugares({ go }: { go: (v: View) => void }) {
  const g = useGym(), b = useBar(), now = useNow()
  const prices = b.products.filter((p) => p.on && p.price > 0).map((p) => p.price)
  const rows = [
    { to: 'gimnasio', name: 'Gimnasio', foto: fotoPesas, text: `Turnos de 2 horas, hasta ${g.settings.capacity} personas.`, live: nextGym(g, now) ?? 'Sin lugares por ahora', cta: 'Sacar turno' },
    { to: 'confiteria', name: 'Confitería', foto: fotoBar, text: 'Mirás la carta y pedís en la barra.', live: prices.length ? `Desde ${money(Math.min(...prices))}` : '', cta: 'Ver la carta' },
  ] as const
  return (
    <section className="nx nxo" aria-label="Gimnasio y confitería">
      {rows.map((r) => (
        <a key={r.to} href={`#${r.to}`} className={`nxo-l is-${r.to}`} onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); go(r.to) }}>
          <span className="nxo-f" aria-hidden><img src={r.foto} alt="" loading="lazy" /></span>
          <span className="nxo-t"><strong>{r.name}</strong><span>{r.text}</span>{r.live && <em>{r.live}</em>}<b>{r.cta} <ArrowRight size={20} aria-hidden /></b></span>
        </a>
      ))}
    </section>
  )
}
