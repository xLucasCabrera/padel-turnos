import { fmtDay } from '../store'
import './elegir.css'

/** El mes de un turno fijo: cada fecha con la cancha que le toca. La usan la confirmación, el alta del Panel y la ficha del grupo. */
export function Mes({ dates, title = 'Ya quedan en la agenda' }: { dates: { date: string; time: string; court: string }[]; title?: string }) {
  if (!dates.length) return null
  return (
    <section className="el-mes">
      <h4>{title}</h4>
      <ol>{dates.map((d) => <li key={d.date + d.time}><b>{fmtDay(d.date)}</b><span>{d.time}</span><em>{d.court}</em></li>)}</ol>
    </section>
  )
}
