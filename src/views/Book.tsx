import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import gsap from 'gsap'
import { Check, Lock } from 'lucide-react'
import { COURTS, TIMES, WEEKDAYS, WEEKDAYS_LONG, WEEK_ORDER, actions, money, normPhone, share, slotOwner, useStore, type Player } from '../store'
import { Sheet, reduced, useReveal } from '../ui'

const empty = (): Player[] => Array.from({ length: 4 }, () => ({ name: '', phone: '' }))

export default function Book({ onBooked }: { onBooked: (id: string, code: string) => void }) {
  const { bookings, settings } = useStore()
  const [court, setCourt] = useState(COURTS[0].id)
  const [days, setDays] = useState<number[]>([1, 4])
  const [time, setTime] = useState<string | null>(null)
  const [group, setGroup] = useState('')
  const [players, setPlayers] = useState<Player[]>(empty)
  const [tried, setTried] = useState(false)
  const [open, setOpen] = useState(false)
  const ref = useReveal<HTMLDivElement>()
  const tabs = useRef<HTMLDivElement>(null)
  const grid = useRef<HTMLDivElement>(null)

  // Indicador deslizante de la cancha elegida
  useLayoutEffect(() => {
    const t = tabs.current
    if (!t) return
    const active = t.querySelector<HTMLElement>('[aria-pressed="true"]')
    const pill = t.querySelector<HTMLElement>('.seg-pill')
    if (!active || !pill) return
    gsap.to(pill, { x: active.offsetLeft, width: active.offsetWidth, duration: reduced() ? 0 : 0.45, ease: 'expo.out' })
  }, [court])

  // Ola de aparición de la grilla al cambiar cancha o días
  useLayoutEffect(() => {
    if (!grid.current || reduced()) return
    gsap.fromTo(grid.current.children, { opacity: 0.35 }, { opacity: 1, duration: 0.15, ease: 'power1.out', clearProps: 'opacity' })
  }, [court, days.join()])

  const slots = useMemo(() => TIMES.map((t) => {
    const taken = days.length > 0 && days.some((d) => slotOwner(bookings, court, d, t))
    return { t, taken }
  }), [bookings, court, days])

  const toggleDay = (d: number) => {
    setTime(null)
    setDays((ds) => (ds.includes(d) ? ds.filter((x) => x !== d) : [...ds, d].sort()))
  }

  const valid = group.trim() && players.every((p) => p.name.trim() && normPhone(p.phone))
  const courtName = COURTS.find((c) => c.id === court)!.name
  const daysText = WEEK_ORDER.filter((d) => days.includes(d)).map((d) => WEEKDAYS_LONG[d])
  const daysLabel = daysText.length > 1 ? `${daysText.slice(0, -1).join(', ')} y ${daysText.at(-1)}` : daysText[0]

  const confirm = () => {
    setTried(true)
    if (!valid || !time) {
      // Llevar el foco al primer campo con error
      requestAnimationFrame(() => document.querySelector<HTMLElement>('.sheet [aria-invalid="true"]')?.focus())
      return
    }
    const b = actions.addBooking({ courtId: court, weekdays: days, time, group: group.trim(), players: players.map((p) => ({ name: p.name.trim(), phone: normPhone(p.phone)! })) })
    setOpen(false); setTime(null); setGroup(''); setPlayers(empty()); setTried(false)
    onBooked(b.id, b.code)
  }

  return (
    <div ref={ref} className="view">
      <header className="view-head" data-anim>
        <h1 className="view-title">Elegí tu horario</h1>
        <p className="muted">Se repite todas las semanas en los días que marques.</p>
      </header>

      <div className="seg" ref={tabs} role="group" aria-label="Cancha" data-anim>
        <div className="seg-pill" />
        {COURTS.map((c) => (
          <button key={c.id} aria-pressed={court === c.id} onClick={() => { setCourt(c.id); setTime(null) }}>
            <strong>{c.name}</strong><small>{c.kind}</small>
          </button>
        ))}
      </div>

      <div className="block" data-anim>
        <h2 className="label">Días de la semana</h2>
        <div className="days">
          {WEEK_ORDER.map((d) => (
            <button key={d} className={`day ${days.includes(d) ? 'on' : ''}`} aria-pressed={days.includes(d)} onClick={() => toggleDay(d)}>
              {WEEKDAYS[d]}
            </button>
          ))}
        </div>
      </div>

      <div className="block" data-anim>
        <h2 className="label">Horario <span className="muted">· 90 minutos</span></h2>
        {days.length === 0 ? (
          <p className="hint">Marcá al menos un día para ver los horarios libres.</p>
        ) : (
          <div className="slots" ref={grid}>
            {slots.map(({ t, taken }) => (
              <button
                key={t}
                className={`slot ${taken ? 'taken' : ''} ${time === t ? 'on' : ''}`}
                disabled={taken}
                aria-pressed={time === t}
                onClick={() => setTime(t)}
                aria-label={taken ? `${t} ocupado` : `${t} libre`}
              >
                <span className="slot-t">{t}</span>
                <span className="slot-s">{taken ? <><Lock size={12} /> Ocupado</> : 'Libre'}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className={`dock ${time ? 'show' : ''}`}>
        <div>
          <strong>{courtName} · {time}</strong>
          <small>Todos los {daysLabel}</small>
        </div>
        <button className="btn btn-primary" onClick={() => setOpen(true)} disabled={!time}>
          Continuar
        </button>
      </div>

      <BookSheet
        open={open && !!time}
        onClose={() => setOpen(false)}
        summary={`${courtName} · todos los ${daysLabel} · ${time}`}
        price={settings.pricePerSlot}
        group={group} setGroup={setGroup}
        players={players} setPlayers={setPlayers}
        tried={tried}
        onConfirm={confirm}
      />
    </div>
  )
}

function BookSheet(p: {
  open: boolean; onClose: () => void; summary: string; price: number
  group: string; setGroup: (s: string) => void
  players: Player[]; setPlayers: (f: (ps: Player[]) => Player[]) => void
  tried: boolean; onConfirm: () => void
}) {
  const upd = (i: number, k: keyof Player, v: string) => p.setPlayers((ps) => ps.map((x, j) => (j === i ? { ...x, [k]: v } : x)))
  const err = (ok: boolean) => p.tried && !ok
  return (
    <Sheet open={p.open} onClose={p.onClose} title="Tu grupo de 4">
      <p className="sheet-summary">{p.summary}</p>
      <label className="field">
        <span>Nombre del grupo</span>
        <input value={p.group} onChange={(e) => p.setGroup(e.target.value)} placeholder="Ej: Los del Lunes" maxLength={40} enterKeyHint="next"
          aria-invalid={err(!!p.group.trim())} aria-describedby={err(!!p.group.trim()) ? 'err-group' : undefined} />
        {err(!!p.group.trim()) && <em className="field-err" id="err-group">Poné un nombre para reconocer el turno.</em>}
      </label>
      <div className="players-form">
        {p.players.map((pl, i) => (
          <fieldset key={i} className="player-row">
            <legend>Jugador {i + 1}{i === 0 ? ' (vos)' : ''}</legend>
            <input value={pl.name} onChange={(e) => upd(i, 'name', e.target.value)} placeholder="Nombre" maxLength={30} enterKeyHint="next"
              aria-label={`Nombre jugador ${i + 1}`} aria-invalid={err(!!pl.name.trim())} aria-describedby={p.tried ? 'err-players' : undefined} autoComplete={i === 0 ? 'name' : 'off'} />
            <input value={pl.phone} onChange={(e) => upd(i, 'phone', e.target.value)} placeholder="11 5555 0000" type="tel" inputMode="tel" maxLength={20} enterKeyHint={i === 3 ? 'done' : 'next'}
              aria-label={`WhatsApp jugador ${i + 1}`} aria-invalid={err(!!normPhone(pl.phone))} aria-describedby={p.tried ? 'err-players' : undefined} autoComplete={i === 0 ? 'tel' : 'off'} />
          </fieldset>
        ))}
        {p.tried && p.players.some((x) => !x.name.trim() || !normPhone(x.phone)) && (
          <em className="field-err" id="err-players" role="alert">Completá nombre y WhatsApp (con código de área, 10 números) de los 4 jugadores.</em>
        )}
      </div>
      <div className="split-box">
        <div><small>Turno</small><strong>{money(p.price)}</strong></div>
        <span className="split-op">÷ 4</span>
        <div className="split-each"><small>Cada uno paga</small><strong>{money(share({ pricePerSlot: p.price, policy: 'keep', deadlineHours: 0 }))}</strong></div>
      </div>
      <p className="hint">Cada semana, cada jugador recibe su link para pagar su parte. El turno se confirma cuando pagan los 4.</p>
      <button className="btn btn-primary btn-lg btn-block" onClick={p.onConfirm}>
        <Check size={20} /> Reservar turno fijo
      </button>
    </Sheet>
  )
}
