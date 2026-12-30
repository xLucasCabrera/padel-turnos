import { useMemo, useState } from 'react'
import { ArrowRightLeft } from 'lucide-react'
import { AVISO_H, CAMBIO_DIAS, TIMES, addDays, fmtDay, freeCourtsAt, iso, reschedule, timeOn, useStore, type FixedBooking, type Single } from '../store'

/** Cambiar una fecha paga del turno fijo, avisando con tiempo. La usan el titular (Pagar) y la recepción (Panel). */
export function CambiarFecha({ b, date, onDone }: { b: FixedBooking; date: string; onDone: (x: Single) => void }) {
  const s = useStore()
  const [open, setOpen] = useState(false), [day, setDay] = useState(''), [time, setTime] = useState(''), [err, setErr] = useState('')
  const days = useMemo(() => !open ? [] : Array.from({ length: CAMBIO_DIAS + 1 }, (_, i) => iso(addDays(new Date(), i))).map((d) => ({ d, times: TIMES.filter((t) => !(d === date && t === timeOn(b, date)) && freeCourtsAt(s, d, t).length) })).filter((x) => x.times.length), [open, s, b, date])
  const cur = days.find((x) => x.d === day)
  return (
    <div className="el-falta" role="group" aria-label="Cambiar la fecha">
      {!open ? <>
        <p>¿No pueden ir? Avisando {AVISO_H} h antes pueden pasarla a otro día. No se devuelve la plata y no cuenta como falta.</p>
        <button type="button" className="btn btn-sm btn-ghost-dark" onClick={() => setOpen(true)}><ArrowRightLeft size={16} aria-hidden /> Cambiar esta fecha</button>
      </> : <>
        <p><b>¿A qué día pasa el {fmtDay(date).toLowerCase()}?</b> Es solo esta fecha: el turno fijo sigue igual. La cancha se sortea.</p>
        <div className="el-falta-c">
          <label className="field"><span>Día</span><select value={day} onChange={(e) => { setDay(e.target.value); setTime(''); setErr('') }}><option value="">Elegí</option>{days.map((x) => <option key={x.d} value={x.d}>{fmtDay(x.d)}</option>)}</select></label>
          <label className="field"><span>Horario</span><select value={time} disabled={!cur} onChange={(e) => { setTime(e.target.value); setErr('') }}><option value="">Elegí</option>{cur?.times.map((t) => <option key={t}>{t}</option>)}</select></label>
        </div>
        {err && <p className="field-err" role="alert">{err}</p>}
        <div className="mj3-row">
          <button type="button" className="btn btn-sm btn-primary" disabled={!day || !time} onClick={() => { const x = reschedule(b.id, date, { date: day, time }); if (x) onDone(x); else setErr('Ese horario se ocupó recién. Elegí otro.') }}>Cambiar la fecha</button>
          <button type="button" className="btn btn-sm btn-ghost-dark" onClick={() => setOpen(false)}>No, volver</button>
        </div>
      </>}
    </div>
  )
}
