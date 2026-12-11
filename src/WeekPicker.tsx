import { useEffect, useState } from 'react'
import { CalendarDays, Check, ChevronDown } from 'lucide-react'
import { addDays, fmtDay, iso, startOfWeek } from './store'
import { Sheet } from './ui'

export const weekName = (w: number) =>
  w === 0 ? 'Esta semana' : w === -1 ? 'Semana pasada' : w === 1 ? 'Semana que viene' : `Semana del ${fmtDay(iso(addDays(startOfWeek(), w * 7)))}`

/** El nombre de la semana es un botón: abre la lista de semanas para saltar directo a una. */
export function WeekPicker({ week, onChange, from = -12, to = 8 }: { week: number; onChange: (w: number) => void; from?: number; to?: number }) {
  const [open, setOpen] = useState(false)
  // Al abrir, la semana elegida queda a la vista y con el foco
  useEffect(() => {
    if (!open) return
    const t = setTimeout(() => { const el = document.querySelector<HTMLElement>('.week-list button[aria-pressed="true"]'); el?.scrollIntoView({ block: 'center' }); el?.focus({ preventScroll: true }) }, 50)
    return () => clearTimeout(t)
  }, [open])
  const weeks = Array.from({ length: to - from + 1 }, (_, i) => from + i)
  return (
    <>
      <button className="week-pick" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-live="polite">
        <CalendarDays size={18} aria-hidden /> <strong>{weekName(week)}</strong> <ChevronDown size={18} aria-hidden />
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Elegir semana">
        {week !== 0 && <button className="btn btn-ghost-dark btn-block week-today" onClick={() => { onChange(0); setOpen(false) }}>Volver a esta semana</button>}
        <ul className="week-list">
          {weeks.map((w) => {
            const ws = addDays(startOfWeek(), w * 7)
            return (
              <li key={w}>
                <button aria-pressed={w === week} onClick={() => { onChange(w); setOpen(false) }}>
                  <span><strong>{w === 0 || w === 1 || w === -1 ? weekName(w) : `Lun ${fmtDay(iso(ws)).split(' ')[1]} al Dom ${fmtDay(iso(addDays(ws, 6))).split(' ')[1]}`}</strong>
                    <small>{w === 0 || w === 1 || w === -1 ? `Del ${fmtDay(iso(ws))} al ${fmtDay(iso(addDays(ws, 6)))}` : w < 0 ? `Hace ${-w} semanas` : `En ${w} semanas`}</small></span>
                  {w === week && <Check size={20} aria-hidden />}
                </button>
              </li>
            )
          })}
        </ul>
      </Sheet>
    </>
  )
}
