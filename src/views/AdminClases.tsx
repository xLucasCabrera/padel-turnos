import { useState } from 'react'
import { ChevronDown, Pencil, Plus, Trash2, X } from 'lucide-react'
import { CLASSES, COACHES, COURTS, LEVELS, TIMES, WEEKDAYS_LONG, classPrice, classPriceOn, deleteClass, fmtDay, fromIso, futureSignups, iso, money, moveClass, normPhone, saveClasses, saveCoaches, fixedIn, repool, useStore, type ClassSlot, type Level } from '../store'
import { PriceInput } from './Admin'

/* PANEL-C · Clases: lista por día, editar profe/día/horario/nivel/cupo/cancha, agregar y borrar; profes y precio. */
const DAYS = [1, 2, 3, 4, 5, 6, 0]
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const court = (id: string) => COURTS.find((c) => c.id === id)?.name ?? id

export function ClassesAdmin() {
  const store = useStore()
  const [edit, setEdit] = useState<ClassSlot | null>(null)
  const [isNew, setIsNew] = useState(false)
  const [profes, setProfes] = useState(false)
  const startNew = (weekday = 1) => {
    setIsNew(true)
    setEdit({ id: `k${Date.now().toString(36)}`, weekday, time: '18:30', level: 'Iniciación', coach: COACHES[0]?.name ?? '', courtId: 'c3', capacity: 4 })
  }
  // R1-QA-2/3 · Mover pasa los anotados futuros a la fecha nueva; borrar libera los futuros y deja las deudas vencidas en Cobrar
  const save = (k: ClassSlot) => { if (isNew) saveClasses([...CLASSES, k]); else moveClass(k); setEdit(null) }
  const del = (id: string) => { deleteClass(id); setEdit(null) }
  const form = edit && <ClassForm key={edit.id} k={edit} isNew={isNew} onSave={save} onCancel={() => setEdit(null)} onDelete={() => del(edit.id)} />

  return (
    <div className="pc-cls">
      <div className="pc-cls-top">
        <p className="muted">{CLASSES.length} clases por semana · {money(classPrice(store.settings))} por persona</p>
        <button className="btn btn-primary" onClick={() => startNew()}><Plus size={18} aria-hidden /> Agregar una clase</button>
      </div>

      {isNew && form}

      <ul className="pc-days">
        {DAYS.map((d) => {
          const list = CLASSES.filter((k) => k.weekday === d)
          return (
            <li key={d} className="pc-day">
              <h3>{cap(WEEKDAYS_LONG[d])}</h3>
              {list.length === 0 ? <p className="pc-empty">Sin clases. <button className="pc-link" onClick={() => startNew(d)}>Agregar una</button></p> : (
                <ul>
                  {list.map((k) => edit?.id === k.id && !isNew ? <li key={k.id}>{form}</li> : (
                    <li key={k.id}>
                      <button className="pc-row" onClick={() => { setIsNew(false); setEdit({ ...k }) }} aria-label={`Cambiar la clase del ${WEEKDAYS_LONG[d]} a las ${k.time}: ${k.level} con ${k.coach}`}>
                        <strong>{k.time}</strong>
                        <span><b>{k.level}</b><small>con {k.coach} · {court(k.courtId)} · {k.capacity} cupos</small></span>
                        <Pencil size={18} aria-hidden />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          )
        })}
      </ul>

      <section className={`pc-fold card ${profes ? 'open' : ''}`}>
        <button className="pc-fold-h" aria-expanded={profes} onClick={() => setProfes((v) => !v)}>
          <span><strong>Profes y precio de la clase</strong><small>{COACHES.map((c) => c.name).join(', ')} · {money(classPrice(store.settings))}</small></span>
          <ChevronDown size={20} aria-hidden />
        </button>
        {profes && <Profes />}
      </section>
    </div>
  )
}

function ClassForm({ k, isNew, onSave, onCancel, onDelete }: { k: ClassSlot; isNew: boolean; onSave: (k: ClassSlot) => void; onCancel: () => void; onDelete: () => void }) {
  const store = useStore()
  const [f, setF] = useState(k)
  const [sure, setSure] = useState(false)
  const [sureMove, setSureMove] = useState(false)
  const up = (p: Partial<ClassSlot>) => { setF((x) => ({ ...x, ...p })); setSureMove(false) }
  const clash = CLASSES.find((x) => x.id !== f.id && x.weekday === f.weekday && x.time === f.time && x.courtId === f.courtId)
  // R1-QA-1 · El mismo control de choques que Reservar: turno fijo, turno suelto futuro o bloqueo futuro en esa cancha, día y hora
  const today = iso(new Date())
  const moved = isNew || f.weekday !== k.weekday || f.time !== k.time || f.courtId !== k.courtId
  const sameSlot = (date: string, c: string, t: string) => c === f.courtId && t === f.time && date >= today && fromIso(date).getDay() === f.weekday
  // La cancha del turno fijo va cambiando: una clase nueva saca esa cancha del sorteo, si quedan otras para todos
  const next = isNew ? [...CLASSES, f] : CLASSES.map((x) => (x.id === f.id ? f : x)), redraw = moved && !clash ? repool(store, next) : ''
  const fijos = moved && f.courtId ? fixedIn(store.bookings, f.weekday, f.time).map((x) => x.b.group) : []
  const single = moved ? store.singles.find((x) => sameSlot(x.date, x.courtId, x.time)) : undefined
  const block = moved ? store.blocks.find((b) => b.date >= today && fromIso(b.date).getDay() === f.weekday && b.courtIds.includes(f.courtId) && b.times.includes(f.time)) : undefined
  const taken = single ? `Hay un turno suelto de ${single.name} el ${fmtDay(single.date)}.` : block ? `La cancha está bloqueada el ${fmtDay(block.date)} (${block.reason}).` : typeof redraw === 'string' ? redraw : ''
  // R1-QA-2/3/5 · Anotados en fechas futuras (las pasadas no cuentan)
  const fut = isNew ? [] : futureSignups(k)
  const nFut = fut.reduce((n, x) => n + x.list.length, 0)
  const owe = fut.flatMap((x) => x.list.filter((p) => !p.payment).map(() => classPriceOn(store.settings, x.date)))
  const who = nFut ? `Tiene ${nFut} ${nFut === 1 ? 'anotado' : 'anotados'} en ${fut.length === 1 ? `la clase del ${fmtDay(fut[0].date)}` : `${fut.length} fechas`}${owe.length ? `; ${owe.length} ${owe.length === 1 ? 'debe' : 'deben'} ${money(owe.reduce((a, b) => a + b, 0))}` : ''}` : ''
  const paidN = fut.flatMap((x) => x.list.filter((p) => p.payment)), paidSum = paidN.reduce((n, p) => n + (p.payment!.amount ?? classPrice(store.settings)), 0)
  // R22 · El mismo profe no puede estar en dos canchas a la vez: se avisa, no se impide
  const busy = CLASSES.find((x) => x.id !== f.id && x.weekday === f.weekday && x.time === f.time && x.coach === f.coach && x.courtId !== f.courtId)
  const minCap = Math.max(1, ...fut.map((x) => x.list.length))
  const posChanged = !isNew && (f.weekday !== k.weekday || f.time !== k.time)
  const needsSure = posChanged && nFut > 0
  const blocked = !!clash || !!taken || !f.coach || f.capacity < minCap
  const coaches = COACHES.some((c) => c.name === f.coach) || !f.coach ? COACHES : [...COACHES, { name: f.coach, phone: '' }]
  return (
    <form className="pc-form card" onSubmit={(e) => { e.preventDefault(); if (blocked) return; if (needsSure && !sureMove) { setSureMove(true); return } onSave(f) }}>
      <div className="pc-form-h">
        <h3>{isNew ? 'Clase nueva' : `Clase del ${WEEKDAYS_LONG[k.weekday]} ${k.time}`}</h3>
        <button type="button" className="icon-btn" onClick={onCancel} aria-label="Cerrar sin guardar"><X size={18} /></button>
      </div>
      <div className="pc-grid">
        <label className="field"><span>Día</span>
          <select value={f.weekday} onChange={(e) => up({ weekday: Number(e.target.value) })}>{DAYS.map((d) => <option key={d} value={d}>{cap(WEEKDAYS_LONG[d])}</option>)}</select></label>
        <label className="field"><span>Horario</span>
          <select value={f.time} onChange={(e) => up({ time: e.target.value })}>{[...new Set([...TIMES, f.time])].sort().map((t) => <option key={t}>{t}</option>)}</select></label>
        <label className="field"><span>Nivel</span>
          <select value={f.level} onChange={(e) => up({ level: e.target.value as Level })}>{LEVELS.map((l) => <option key={l}>{l}</option>)}</select></label>
        <label className="field"><span>Profe</span>
          <select value={f.coach} onChange={(e) => up({ coach: e.target.value })}>{coaches.map((c) => <option key={c.name}>{c.name}</option>)}</select></label>
        <label className="field"><span>Cancha</span>
          <select value={f.courtId} onChange={(e) => up({ courtId: e.target.value })}>{COURTS.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        <label className="field"><span>Cupos</span>
          <select value={f.capacity} onChange={(e) => up({ capacity: Number(e.target.value) })}>{[1, 2, 3, 4, 5, 6, 8].filter((n) => n >= minCap || n === f.capacity).map((n) => <option key={n} value={n}>{n} personas</option>)}</select></label>
      </div>
      {clash && <p className="field-err">Ese día y horario la {court(f.courtId)} ya tiene la clase de {clash.level.toLowerCase()}. Elegí otro horario o cancha.</p>}
      {!clash && taken && <p className="field-err">{taken} Elegí otro horario o cancha.</p>}
      {!clash && !taken && fijos.length > 0 && <p className="hint pc-warn" role="status">A esa hora juega{fijos.length > 1 ? 'n' : ''} {fijos.join(' y ')}. Si les tocaba la {court(f.courtId)}, pasan a otra desde hoy: fijate en la semana y avisales.</p>}
      {f.capacity < minCap && <p className="field-err">Hay {minCap} anotados en una fecha que viene: el cupo no puede ser menor.</p>}
      {busy && !clash && <p className="hint pc-warn" role="status">Ojo: a esa hora {f.coach} ya da la clase de {busy.level.toLowerCase()} en la {court(busy.courtId)}.</p>}
      {!f.coach && <p className="field-err">Primero agregá un profe en “Profes y precio de la clase”.</p>}
      {sureMove && <p className="hint pc-warn" role="alert">{who}. Pasan a la clase del {WEEKDAYS_LONG[f.weekday]} {f.time} de esa misma semana: avisales. Tocá otra vez para confirmar.</p>}
      <div className="pc-form-acts">
        <button className="btn btn-primary" type="submit" disabled={blocked}>{isNew ? 'Agregar la clase' : sureMove ? 'Sí, moverla' : 'Guardar los cambios'}</button>
        <button className="btn btn-ghost-dark" type="button" onClick={onCancel}>Cancelar</button>
        {!isNew && (sure
          ? <button className="btn btn-ghost-dark pc-del" type="button" onClick={onDelete}><Trash2 size={16} aria-hidden /> Sí, borrarla</button>
          : <button className="btn btn-ghost-dark pc-del" type="button" onClick={() => { setSure(true); setSureMove(false) }}><Trash2 size={16} aria-hidden /> Borrar la clase</button>)}
      </div>
      {sure && <p className="hint pc-warn" role="alert">{who ? `${who}. Al borrarla se quedan sin clase: avisales antes.${paidN.length ? ` ${paidN.length} ya ${paidN.length === 1 ? 'pagó' : 'pagaron'} ${money(paidSum)}: queda en “Devolver o reprogramar”, dentro de Cobrar.` : ''}` : 'Nadie está anotado en las próximas fechas. Se deja de ofrecer desde ya.'} Lo que quedó sin pagar de clases ya dadas sigue en Cobrar.</p>}
    </form>
  )
}

function Profes() {
  const store = useStore()
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const used = (n: string) => CLASSES.filter((k) => k.coach === n).length
  const [bad, setBad] = useState<Record<number, string>>({})
  // R3-QA-4 · Renombrar un profe: cambia también en sus clases
  const rename = (i: number, raw: string) => {
    const n = raw.trim(), old = COACHES[i].name
    if (!n || n === old) return
    if (COACHES.some((c, j) => j !== i && c.name.toLowerCase() === n.toLowerCase())) { setBad((b) => ({ ...b, [i]: `Ya hay un profe que se llama ${n}.` })); return }
    saveCoaches(COACHES.map((x, j) => (j === i ? { ...x, name: n } : x)))
    if (CLASSES.some((k) => k.coach === old)) saveClasses(CLASSES.map((k) => (k.coach === old ? { ...k, coach: n } : k)))
  }
  const fixPhone = (i: number, raw: string) => {
    if (!raw.trim()) { setBad((b) => ({ ...b, [i]: '' })); return }
    const ph = normPhone(raw)
    if (!ph) { setBad((b) => ({ ...b, [i]: 'Revisá el WhatsApp: va con código de área.' })); return }
    setBad((b) => ({ ...b, [i]: '' }))
    saveCoaches(COACHES.map((x, j) => (j === i ? { ...x, phone: ph } : x)))
  }
  const newPhoneBad = phone.trim() && !normPhone(phone)
  const add = () => { const n = name.trim(); if (!n || newPhoneBad || COACHES.some((c) => c.name.toLowerCase() === n.toLowerCase())) return; saveCoaches([...COACHES, { name: n, phone: phone.trim() ? normPhone(phone) || '' : '' }]); setName(''); setPhone('') }
  return (
    <div className="pc-profes">
      <label className="field"><span>Precio de la clase (1 hora, por persona)</span>
        <PriceInput key={classPrice(store.settings)} kind="clase" value={classPrice(store.settings)} />
      </label>
      <ul className="pc-plist">
        {COACHES.map((c, i) => (
          <li key={`${i}-${c.name}`} className="pc-row pc-prow">
            <span><input className="pc-pname" defaultValue={c.name} aria-label={`Nombre de ${c.name}`} onBlur={(e) => { rename(i, e.target.value); if (!e.target.value.trim()) e.target.value = c.name }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} />
              <small>{c.phone || 'sin WhatsApp'} · {used(c.name)} {used(c.name) === 1 ? 'clase' : 'clases'}</small>
              {bad[i] && <em className="field-err">{bad[i]}</em>}</span>
            <input className="pc-phone" defaultValue={c.phone} key={c.phone} inputMode="tel" placeholder="WhatsApp" aria-label={`WhatsApp de ${c.name}`} aria-invalid={!!bad[i] || undefined}
              onBlur={(e) => fixPhone(i, e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} />
            <button className="icon-btn" disabled={used(c.name) > 0} title={used(c.name) ? 'Tiene clases: cambiales el profe primero' : 'Sacar'} aria-label={`Sacar a ${c.name}`}
              onClick={() => saveCoaches(COACHES.filter((_, j) => j !== i))}><Trash2 size={16} /></button>
          </li>
        ))}
      </ul>
      <div className="pc-add">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nombre del profe" aria-label="Nombre del profe nuevo" />
        <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="WhatsApp" inputMode="tel" aria-label="WhatsApp del profe nuevo" />
        <button className="btn btn-ghost-dark" onClick={add} disabled={!name.trim() || !!newPhoneBad}><Plus size={16} aria-hidden /> Agregar profe</button>
      </div>
      {newPhoneBad && <p className="field-err">Revisá el WhatsApp: va con código de área.</p>}
    </div>
  )
}
