import { useState } from 'react'
import { ChevronDown, Pencil, Plus, Trash2, X } from 'lucide-react'
import { CLASSES, COACHES, COURTS, LEVELS, TIMES, WEEKDAYS_LONG, actions, classPrice, money, saveClasses, saveCoaches, useStore, type ClassSlot, type Level } from '../store'
import { MoneyInput } from '../ui'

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
  const save = (k: ClassSlot) => { saveClasses(isNew ? [...CLASSES, k] : CLASSES.map((x) => (x.id === k.id ? k : x))); setEdit(null) }
  const del = (id: string) => { saveClasses(CLASSES.filter((x) => x.id !== id)); setEdit(null) }
  const signed = (id: string) => Object.entries(store.signups).filter(([key, l]) => key.startsWith(`${id}|`) && l.length).length
  const form = edit && <ClassForm key={edit.id} k={edit} isNew={isNew} onSave={save} onCancel={() => setEdit(null)} onDelete={() => del(edit.id)} signed={signed(edit.id)} />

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

function ClassForm({ k, isNew, onSave, onCancel, onDelete, signed }: { k: ClassSlot; isNew: boolean; onSave: (k: ClassSlot) => void; onCancel: () => void; onDelete: () => void; signed: number }) {
  const [f, setF] = useState(k)
  const [sure, setSure] = useState(false)
  const up = (p: Partial<ClassSlot>) => setF((x) => ({ ...x, ...p }))
  const clash = CLASSES.find((x) => x.id !== f.id && x.weekday === f.weekday && x.time === f.time && x.courtId === f.courtId)
  const coaches = COACHES.some((c) => c.name === f.coach) || !f.coach ? COACHES : [...COACHES, { name: f.coach, phone: '' }]
  return (
    <form className="pc-form card" onSubmit={(e) => { e.preventDefault(); if (!clash && f.coach) onSave(f) }}>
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
          <select value={f.capacity} onChange={(e) => up({ capacity: Number(e.target.value) })}>{[1, 2, 3, 4, 5, 6, 8].map((n) => <option key={n} value={n}>{n} personas</option>)}</select></label>
      </div>
      {clash && <p className="field-err">Ese día y horario la {court(f.courtId)} ya tiene la clase de {clash.level.toLowerCase()}. Elegí otro horario o cancha.</p>}
      {!f.coach && <p className="field-err">Primero agregá un profe en “Profes y precio de la clase”.</p>}
      <div className="pc-form-acts">
        <button className="btn btn-primary" type="submit" disabled={!!clash || !f.coach}>{isNew ? 'Agregar la clase' : 'Guardar los cambios'}</button>
        <button className="btn btn-ghost-dark" type="button" onClick={onCancel}>Cancelar</button>
        {!isNew && (sure
          ? <button className="btn btn-ghost-dark pc-del" type="button" onClick={onDelete}><Trash2 size={16} aria-hidden /> Sí, borrarla</button>
          : <button className="btn btn-ghost-dark pc-del" type="button" onClick={() => setSure(true)}><Trash2 size={16} aria-hidden /> Borrar la clase</button>)}
      </div>
      {sure && <p className="hint">{signed ? `Tiene gente anotada en ${signed} ${signed === 1 ? 'fecha' : 'fechas'}: avisales antes de borrarla.` : 'Nadie está anotado. Se deja de ofrecer desde ya.'}</p>}
    </form>
  )
}

function Profes() {
  const store = useStore()
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [price, setPrice] = useState<number | ''>(classPrice(store.settings))
  const used = (n: string) => CLASSES.filter((k) => k.coach === n).length
  const add = () => { const n = name.trim(); if (!n || COACHES.some((c) => c.name.toLowerCase() === n.toLowerCase())) return; saveCoaches([...COACHES, { name: n, phone: phone.trim() }]); setName(''); setPhone('') }
  const pErr = price === '' || price < 500 ? 'Ingresá un precio de al menos $ 500.' : ''
  return (
    <div className="pc-profes">
      <label className="field"><span>Precio de la clase (1 hora, por persona)</span>
        <MoneyInput value={price} onChange={setPrice} onBlur={() => { if (!pErr && price !== classPrice(store.settings)) actions.settings({ classPrice: price as number }) }} />
        {pErr && <em className="field-err">{pErr}</em>}
      </label>
      <ul className="pc-plist">
        {COACHES.map((c, i) => (
          <li key={c.name} className="pc-row">
            <span><b>{c.name}</b><small>{c.phone || 'sin WhatsApp'} · {used(c.name)} {used(c.name) === 1 ? 'clase' : 'clases'}</small></span>
            <input className="pc-phone" value={c.phone} inputMode="tel" placeholder="WhatsApp" aria-label={`WhatsApp de ${c.name}`}
              onChange={(e) => saveCoaches(COACHES.map((x, j) => (j === i ? { ...x, phone: e.target.value } : x)))} />
            <button className="icon-btn" disabled={used(c.name) > 0} title={used(c.name) ? 'Tiene clases: cambiales el profe primero' : 'Sacar'} aria-label={`Sacar a ${c.name}`}
              onClick={() => saveCoaches(COACHES.filter((_, j) => j !== i))}><Trash2 size={16} /></button>
          </li>
        ))}
      </ul>
      <div className="pc-add">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nombre del profe" aria-label="Nombre del profe nuevo" />
        <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="WhatsApp" inputMode="tel" aria-label="WhatsApp del profe nuevo" />
        <button className="btn btn-ghost-dark" onClick={add} disabled={!name.trim()}><Plus size={16} aria-hidden /> Agregar profe</button>
      </div>
    </div>
  )
}
