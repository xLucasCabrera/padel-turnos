import type { CSSProperties } from 'react'
import { ChevronRight } from 'lucide-react'
import { CLASSES, COURTS, TIMES, allOccurrencesInWeek, blockAt, classKey, countText, courtOn, dayCount, fromIso, iso, missingParts, slotDate, slotLive, startOfWeek, timeOn, turnStatus, useStore } from '../store'

type Cell = { tone: 'paid' | 'due' | 'late' | 'class' | 'off' | 'free'; text: string }

/** El día de un vistazo: una fila por cancha, una casilla por horario y el color dice si está pago. */
export function DayBoard({ onOpen }: { onOpen: () => void }) {
  const s = useStore()
  const now = new Date(), date = iso(now), ws = startOfWeek(now), wd = fromIso(date).getDay()
  const cell = (courtId: string, t: string): Cell => {
    const off = blockAt(s.blocks, courtId, date, t)
    if (off) return { tone: 'off', text: `cerrada (${off.reason})` }
    const b = s.bookings.find((x) => courtOn(x, date) === courtId && timeOn(x, date) === t && allOccurrencesInWeek(x, ws).includes(date) && turnStatus(s, x, date, now) !== 'released')
    if (b) {
      const miss = missingParts(s.payments, b, date).length
      return miss === 0 ? { tone: 'paid', text: `${b.group}, pago` } : { tone: turnStatus(s, b, date, now) === 'late' ? 'late' : 'due', text: `${b.group}, ${miss === 1 ? 'falta 1 parte' : `faltan ${miss} partes`}` }
    }
    const x = s.singles.find((y) => y.courtId === courtId && y.date === date && y.time === t)
    if (x) return x.payment ? { tone: 'paid', text: `${x.name}, pago` } : { tone: slotDate(date, t) < now ? 'late' : 'due', text: `${x.name}, a cobrar` }
    const k = CLASSES.find((y) => y.courtId === courtId && y.weekday === wd && y.time === t)
    if (k) return { tone: 'class', text: `clase, ${(s.signups[classKey(k.id, date)] ?? []).length} anotados` }
    return { tone: 'free', text: 'libre' }
  }
  const info = dayCount(s, date)
  const next = info.list.find((x) => slotDate(date, x.time) > now)
  const tones = new Set<Cell['tone']>()
  const rows = COURTS.map((c) => ({ c, cells: TIMES.map((t) => { const v = cell(c.id, t); tones.add(v.tone); return { t, ...v } }) }))
  const KEY = ([['paid', 'Pago'], ['due', 'A cobrar'], ['late', 'Vencido'], ['class', 'Clase'], ['off', 'Cerrada']] as const).filter(([t]) => tones.has(t))
  return (
    <button className="v5-day" onClick={onOpen}>
      <span className="v5-day-h"><b>Hoy: {countText(info)}</b><ChevronRight size={18} aria-hidden /></span>
      {next ? <span className="v5-day-n">Sigue {next.time} en {COURTS.find((c) => c.id === next.courtId)?.name}, {next.who}</span> : info.list.length > 0 && <span className="v5-day-n">Ya empezaron todos</span>}
      <span className="v5-grid" style={{ '--n': TIMES.length } as CSSProperties} aria-hidden>
        <i />{TIMES.map((t) => <em key={t} className={slotLive(date, t, 90, now) ? 'now' : ''}>{t.slice(0, 2)}<small>{t.slice(3)}</small></em>)}
        {rows.map(({ c, cells }, r) => [
          <strong key={c.id}>{c.name.replace(/\D/g, '')}</strong>,
          ...cells.map((x, i) => <span key={c.id + x.t} className={`v5-c is-${x.tone} ${slotLive(date, x.t, 90, now) ? 'now' : ''}`} style={{ '--d': `${(i + r) * 22}ms` } as CSSProperties} />),
        ])}
      </span>
      <span className="v5-key" aria-hidden>{KEY.map(([t, l]) => <span key={t}><i className={`v5-c is-${t}`} />{l}</span>)}</span>
      <span className="sr-only">{rows.map(({ c, cells }) => `${c.name}: ${cells.filter((x) => x.tone !== 'free').map((x) => `${x.t} ${x.text}`).join('; ') || 'libre'}. `)}</span>
    </button>
  )
}
