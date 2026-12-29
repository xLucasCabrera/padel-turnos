import { Dentro } from './Boton'
import { useState } from 'react'
import { Check, MessageCircle, Plus, Search } from 'lucide-react'
import { WEEKDAYS, WEEK_ORDER, addDays, fmtDay, fromIso, iso, money, normPhone } from '../store'
import { MoneyInput, Sheet, waLink } from '../ui'
import { fmtPhone, nameIssue, phoneIssue, typedPhone } from '../views/Join'
import { ISSUE, SLOTS, closedFor, currentSlot, gym, gymDebts, gymIncome, gymTotal, leftAt, members, passOn, slotOnAt, slotOverAt, slotStart, slotText, useGym, visitsAt, type Gym, type Visit } from './gym'
import { METHODS, methodName, today, useNow, type Method } from './persist'
import { DayNav, Notes, PayButtons, Sure, Tabs, dayLabel, first, hhmm, notify, plural, useSub } from './bits'
import { Meter } from './Cierre'

const SUBS = ['turnos', 'mensuales', 'cobros', 'ajustes'] as const
type SubId = typeof SUBS[number]
const plain = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')

export default function PanelGym() {
  const g = useGym(), now = useNow()
  const [sub, setSub] = useSub<SubId>('adminGym', SUBS)
  const soon = members(g).filter((p) => p.until < iso(addDays(now, 4)) && p.until >= iso(addDays(now, -15))).length
  return (
    <div className="nx nx-panel nx-gym">
      <header className="nx-ph"><h1>Gimnasio</h1></header>
      <Tabs items={[{ id: 'turnos', label: 'Turnos' }, { id: 'mensuales', label: 'Mensuales', badge: soon }, { id: 'cobros', label: 'Cobros' }, { id: 'ajustes', label: 'Ajustes' }]} value={sub} onChange={setSub} />
      {sub === 'turnos' && <Turnos g={g} now={now} />}
      {sub === 'mensuales' && <Mensuales g={g} />}
      {sub === 'cobros' && <Cobros g={g} />}
      {sub === 'ajustes' && <Ajustes g={g} />}
      <Notes />
    </div>
  )
}

function Turnos({ g, now }: { g: Gym; now: Date }) {
  const t = today(now)
  const [date, setDate] = useState(t)
  const [pick, setPick] = useState<string | null>(null)
  const slot = pick ?? (date === t ? currentSlot(now) ?? SLOTS[SLOTS.length - 1] : SLOTS[0])
  const [pay, setPay] = useState<string | null>(null), [add, setAdd] = useState(false)
  const list = visitsAt(g, date, slot), left = leftAt(g, date, slot), closed = closedFor(g, date, slot)
  const on = slotOnAt(date, slot, now), over = slotOverAt(date, slot, now), started = slotStart(date, slot) <= now
  const came = list.filter((v) => v.came).length, paying = g.visits.find((v) => v.id === pay)
  const canAdd = !closed && left > 0 && (!over || date === t)
  const charge = (v: Visit, m: Method) => { const n = gym.payVisit(v.id, m); setPay(null); if (n) notify(`Cobraste ${money(n)} a ${v.name}`, () => { gym.voidPay('turno', v.id); gym.came(v.id, v.came); notify('Cobro anulado') }) }
  return <>
    <DayNav date={date} onChange={(d) => { setDate(d); setPick(null) }} />
    <div className="nx-slotbar" role="group" aria-label="Turno">
      {SLOTS.map((s) => { const n = visitsAt(g, date, s).length, c = closedFor(g, date, s); return (
        <button key={s} type="button" aria-pressed={s === slot} className={`${slotOnAt(date, s, now) ? 'is-now' : ''}${slotOverAt(date, s, now) ? ' is-past' : ''}`} onClick={() => setPick(s)} aria-label={`${slotText(s)}, ${c ?? `${n} de ${g.settings.capacity}`}`}>
          <b>{slotText(s)}</b><small>{c ? 'Cerrado' : `${n}/${g.settings.capacity}`}</small><i style={{ transform: `scaleX(${c ? 0 : Math.min(1, n / g.settings.capacity)})` }} aria-hidden /></button>) })}
    </div>
    <section className="nx-box">
      <div className="nx-box-h"><div><h2>{on ? 'Ahora, ' : ''}{slotText(slot)} h</h2>
        <p className="nx-sub">{closed ?? (started ? `${came} de ${list.length} ya vinieron` : left ? `${plural(left, 'lugar libre', 'lugares libres')}` : 'Completo')}</p></div>
        {canAdd && <button type="button" className="nx-btn is-main" onClick={() => { setPick(slot); setAdd(true) }}><Plus size={18} aria-hidden /> Anotar</button>}</div>
      {!closed && <Meter n={list.length} of={Math.max(g.settings.capacity, list.length)} />}
      {closed && list.length > 0 && <p className="nx-err">Hay {plural(list.length, 'persona anotada', 'personas anotadas')} en este turno cerrado: avisales.</p>}
      {list.length > g.settings.capacity && <p className="nx-err">Hay más anotados que lugares: bajaste el cupo después.</p>}
      {!list.length && !closed && <p className="nx-empty">{over ? 'No vino nadie en este turno.' : 'Todavía no hay nadie anotado.'}</p>}
      <ul className="nx-list">{list.map((v) => {
        const pass = passOn(g, v.phone, v.date), paid = v.pay ? `Pagó ${money(v.pay.amount)}` : pass ? 'Mes pago' : v.came ? `Debe ${money(v.price)}` : 'Paga al llegar'
        return (
          <li key={v.id} className={v.came === false ? 'is-out' : ''}>
            <span><strong>{v.name}</strong><small>{v.phone ? fmtPhone(v.phone) : 'Sin WhatsApp'}{v.by === 'web' ? ', por la web' : ''}</small></span>
            <span className={`nx-tag${v.came === false ? '' : v.pay || pass ? ' is-ok' : v.came ? ' is-bad' : ''}`}>{v.came === false ? 'No vino' : paid}</span>
            <div className="nx-acts">
              {date <= t && <button type="button" className={`nx-btn nx-came${v.came ? ' is-on' : ''}`} aria-pressed={!!v.came} onClick={() => { if (v.came && v.pay) { notify('Ya pagó: para cambiarlo, anulá el cobro en Cobros'); return } gym.came(v.id, v.came ? undefined : true) }}><Check size={18} aria-hidden /> {v.came ? 'Vino' : 'Llegó'}</button>}
              {!v.pay && !pass && v.came !== false && date <= t && <button type="button" className="nx-btn is-main" onClick={() => setPay(v.id)}>Cobrar {money(v.price)}</button>}
              {!v.came && !v.pay && (over ? v.came === undefined && <button type="button" className="nx-btn is-quiet" onClick={() => gym.came(v.id, false)}>No vino</button>
                : <Sure className="nx-btn is-quiet" yes="¿Dar de baja? Sí" onYes={() => { const o = gym.drop(v.id); if (o) notify(`${v.name} salió del turno`, () => { if (!gym.putBack(o)) notify('No se pudo: el turno se llenó, se cerró o ya está anotado') }) }}>Dar de baja</Sure>)}
              {v.came === false && <button type="button" className="nx-btn is-quiet" onClick={() => gym.came(v.id, undefined)}>Corregir</button>}
            </div>
          </li>) })}</ul>
    </section>
    <Sheet open={!!paying} onClose={() => setPay(null)} title={paying ? `Cobrar a ${first(paying.name)}` : 'Cobrar'}>{paying && <div className="nx nx-sheet nx-panel">
      <p className="nx-total"><span>Turno de {slotText(paying.slot)}</span><b>{money(paying.price)}</b></p>
      <PayButtons onPay={(m) => charge(paying, m)} verb={`Cobrar ${money(paying.price)} con`} />
    </div>}</Sheet>
    <Sheet open={add} onClose={() => setAdd(false)} title={`Anotar, ${dayLabel(date).toLowerCase()} de ${slotText(slot)}`}><div className="nx nx-sheet nx-panel"><Who key={`${add}`} g={g} button="Anotar" onDone={(w) => {
      const r = gym.book({ ...w, date, slot, by: 'club' }); if ('issue' in r) return r.issue === 'dup' ? 'Esa persona ya está anotada en este turno.' : ISSUE[r.issue]
      if (slotStart(date, slot) <= now) gym.came(r.visit.id, true)
      setAdd(false); notify(`${w.name} quedó en el turno de ${slotText(slot)}`); return ''
    }} /></div></Sheet>
  </>
}

/** Buscar a alguien que ya vino o cargarlo nuevo. El WhatsApp es opcional si se anota en el mostrador, salvo para el mes. */
function Who({ g, onDone, button, needPhone, children }: { g: Gym; onDone: (w: { name: string; phone: string }) => string; button: string; needPhone?: boolean; children?: React.ReactNode }) {
  const [name, setName] = useState(''), [phone, setPhone] = useState(''), [err, setErr] = useState('')
  const known = new Map<string, { name: string; phone: string }>()
  for (const p of [...g.passes, ...g.visits]) if (p.phone && !known.has(p.phone)) known.set(p.phone, { name: p.name, phone: p.phone })
  const q = plain(name.trim()), hits = q.length < 2 ? [] : [...known.values()].filter((p) => plain(p.name).includes(q) && p.phone !== phone && normPhone(p.phone) !== normPhone(phone)).slice(0, 4)
  return (
    <form onSubmit={(e) => { e.preventDefault(); const bad = nameIssue(name) || ((needPhone || phone.trim()) ? phoneIssue(phone) : ''); setErr(bad || onDone({ name: name.trim(), phone: phone.trim() ? normPhone(phone) ?? phone.trim() : '' })) }} noValidate>
      <label className="nx-f"><span>Nombre y apellido</span><input value={name} onChange={(e) => { setName(e.target.value); setErr('') }} maxLength={30} autoComplete="off" /></label>
      {hits.length > 0 && <div className="nx-chips" role="group" aria-label="Ya vinieron antes">{hits.map((p) => <button key={p.phone} type="button" onClick={() => { setName(p.name); setPhone(fmtPhone(p.phone)); setErr('') }}>{p.name}</button>)}</div>}
      <label className="nx-f"><span>WhatsApp{needPhone ? '' : ' (opcional)'}</span><input type="tel" inputMode="tel" value={phone} onChange={(e) => { setPhone(typedPhone(e)); setErr('') }} maxLength={24} autoComplete="off" placeholder="Con código de área" /></label>
      {children}
      {err && <p className="nx-err" role="alert">{err}</p>}
      <button type="submit" className="nx-cta"><Dentro icono={Check} flecha={false}>{button}</Dentro></button>
    </form>
  )
}
function MethodPick({ value, onChange }: { value: Method; onChange: (m: Method) => void }) {
  return <div className="nx-chips" role="group" aria-label="Medio de pago">{METHODS.map((m) => <button key={m.id} type="button" aria-pressed={value === m.id} onClick={() => onChange(m.id)}>{m.name}</button>)}</div>
}

function Mensuales({ g }: { g: Gym }) {
  const t = today(), [q, setQ] = useState(''), [add, setAdd] = useState(false), [renew, setRenew] = useState<{ name: string; phone: string } | null>(null), [m, setM] = useState<Method>('efectivo')
  const all = members(g), list = all.filter((p) => !q.trim() || plain(p.name).includes(plain(q.trim())) || (q.replace(/\D/g, '').length >= 3 && p.phone.replace(/\D/g, '').includes(q.replace(/\D/g, ''))))
  const active = all.filter((p) => p.until >= t).length, late = all.length - active
  const charge = (w: { name: string; phone: string }, method: Method) => { const p = gym.payMonth(w, method); setRenew(null); setAdd(false); notify(`${w.name}: mes pago hasta el ${fmtDay(p.until).toLowerCase()}`, () => { gym.voidPay('mes', p.id); notify('Cobro anulado') }) }
  return <>
    <div className="nx-box-h"><p className="nx-lead"><b>{active}</b> al día{late ? <>, <b>{late}</b> {late === 1 ? 'vencido' : 'vencidos'}</> : ''}. El mes sale {money(g.settings.priceMonth)}.</p><button type="button" className="nx-btn is-main" onClick={() => { setM('efectivo'); setAdd(true) }}><Plus size={18} aria-hidden /> Cobrar un mes</button></div>
    <label className="nx-search"><Search size={20} aria-hidden /><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar persona" aria-label="Buscar persona" autoComplete="off" /></label>
    <section className="nx-box"><ul className="nx-list">{list.map((p) => {
      const days = Math.round((+fromIso(p.until) - +fromIso(t)) / 86400000), bad = days < 0, soon = days <= 3
      return <li key={p.id}><span><strong>{p.name}</strong><small>{fmtPhone(p.phone)}</small></span>
        <span className={`nx-tag${bad ? ' is-bad' : soon ? '' : ' is-ok'}`}>{bad ? `Venció el ${fmtDay(p.until).toLowerCase()}` : p.from > t ? `Pago hasta el ${fmtDay(p.until).toLowerCase()}` : days === 0 ? 'Vence hoy' : `Vence el ${fmtDay(p.until).toLowerCase()}`}</span>
        {soon && <div className="nx-acts"><button type="button" className="nx-btn is-main" onClick={() => setRenew(p)}>Renovar</button>
          {normPhone(p.phone) && <a className="nx-btn" target="_blank" rel="noreferrer" href={waLink(p.phone, `Hola ${first(p.name)}, tu mes de gimnasio en Nexo 46 ${bad ? 'venció' : 'vence'} el ${fmtDay(p.until).toLowerCase()}. Son ${money(g.settings.priceMonth)} y lo podés pagar en la recepción. ¡Te esperamos!`)}><MessageCircle size={18} aria-hidden /> Recordar</a>}</div>}</li> })}</ul>
      {!list.length && <p className="nx-empty">{q ? `No hay nadie con “${q}”.` : 'Todavía no hay mensuales.'}</p>}</section>
    <Sheet open={!!renew} onClose={() => setRenew(null)} title={renew ? `Renovar a ${first(renew.name)}` : 'Renovar'}>{renew && <div className="nx nx-sheet nx-panel"><p className="nx-total"><span>Un mes</span><b>{money(g.settings.priceMonth)}</b></p><PayButtons onPay={(x) => charge(renew, x)} verb={`Cobrar ${money(g.settings.priceMonth)} con`} /></div>}</Sheet>
    <Sheet open={add} onClose={() => setAdd(false)} title="Cobrar un mes"><div className="nx nx-sheet nx-panel"><Who key={`${add}`} g={g} needPhone button={`Cobrar ${money(g.settings.priceMonth)}`} onDone={(w) => { charge(w, m); return '' }}><MethodPick value={m} onChange={setM} /></Who></div></Sheet>
  </>
}

function Cobros({ g }: { g: Gym }) {
  const [date, setDate] = useState(today()), [pay, setPay] = useState<Visit | null>(null)
  const inc = gymIncome(g, date), debts = gymDebts(g), [more, setMore] = useState(false)
  return <>
    <DayNav date={date} onChange={setDate} max={today()} />
    <div className="nx-kpis"><div className="is-big"><small>Cobrado</small><b>{money(gymTotal(g, date))}</b><em>{plural(inc.length, 'cobro', 'cobros')}</em></div>
      <ul>{METHODS.map((m) => <li key={m.id}><span>{m.name}</span><b>{money(inc.reduce((n, x) => n + (x.pay.method === m.id ? x.pay.amount : 0), 0))}</b></li>)}</ul></div>
    {debts.length > 0 && <section className="nx-box"><div className="nx-box-h"><h2>Vinieron y falta cobrar</h2><b className="nx-sum is-red">{money(debts.reduce((n, v) => n + v.price, 0))}</b></div><ul className="nx-list">{(more ? debts : debts.slice(0, 6)).map((v) => <li key={v.id}><span><strong>{v.name}</strong><small>{dayLabel(v.date)} de {slotText(v.slot)}</small></span><b className="is-red">{money(v.price)}</b>
      <div className="nx-acts"><button type="button" className="nx-btn is-main" onClick={() => setPay(v)}>Cobrar</button>{normPhone(v.phone) && <a className="nx-btn" target="_blank" rel="noreferrer" href={waLink(v.phone, `Hola ${first(v.name)}, te quedó pendiente el turno de gimnasio del ${fmtDay(v.date).toLowerCase()}: ${money(v.price)}. ¡Gracias!`)}><MessageCircle size={18} aria-hidden /> Recordar</a>}</div></li>)}</ul>{debts.length > 6 && !more && <button type="button" className="nx-btn is-wide" onClick={() => setMore(true)}>Ver las {debts.length} deudas</button>}</section>}
    <section className="nx-box"><h2>Cobros</h2>{!inc.length && <p className="nx-empty">{date === today() ? 'Todavía no hay cobros hoy.' : 'No hubo cobros ese día.'}</p>}
      <ul className="nx-list is-tight">{inc.map((x) => <li key={x.id}><span><strong>{x.name}</strong><small>{hhmm(x.pay.at)}, {x.what}</small></span><span className="nx-r"><b>{money(x.pay.amount)}</b><small>{methodName(x.pay.method)}</small></span>
        <Sure className="nx-btn is-quiet" yes="¿Anular? Sí" onYes={() => { gym.voidPay(x.kind, x.id); notify(`Se anuló el cobro a ${x.name}`) }}>Anular</Sure></li>)}</ul></section>
    <Sheet open={!!pay} onClose={() => setPay(null)} title={pay ? `Cobrar a ${first(pay.name)}` : 'Cobrar'}>{pay && <div className="nx nx-sheet nx-panel"><p className="nx-total"><span>Turno de {slotText(pay.slot)}</span><b>{money(pay.price)}</b></p><PayButtons onPay={(m) => { const n = gym.payVisit(pay.id, m), v = pay; setPay(null); if (n) notify(`Cobraste ${money(n)} a ${v.name}`, () => { gym.voidPay('turno', v.id); notify('Cobro anulado') }) }} /></div>}</Sheet>
  </>
}

function Num({ label, value, min, max, onSave }: { label: string; value: number; min: number; max: number; onSave: (n: number) => void }) {
  return <div className="nx-numf"><span>{label}</span><span className="nx-step"><button type="button" disabled={value <= min} onClick={() => onSave(value - 1)} aria-label={`Una menos, ${label.toLowerCase()}`}>−</button><b aria-live="polite">{value}</b><button type="button" disabled={value >= max} onClick={() => onSave(value + 1)} aria-label={`Una más, ${label.toLowerCase()}`}>+</button></span></div>
}
function Price({ label, value, onSave }: { label: string; value: number; onSave: (n: number) => void }) {
  const [v, setV] = useState<number | ''>(value)
  return <form className="nx-pricef" onSubmit={(e) => { e.preventDefault(); if (v && v !== value) { onSave(v); notify('Precio guardado. Los turnos ya reservados mantienen el anterior') } }}>
    <label className="nx-f"><span>{label}</span><MoneyInput value={v} onChange={setV} /></label><button type="submit" className="nx-btn is-main" disabled={!v || v === value}>Guardar</button></form>
}
function Ajustes({ g }: { g: Gym }) {
  const s = g.settings, t = today()
  const [date, setDate] = useState(t), [slots, setSlots] = useState<string[]>([]), [reason, setReason] = useState('')
  const hit = slots.reduce((n, x) => n + visitsAt(g, date, x).length, 0), next = g.closures.filter((c) => c.date >= t).sort((a, b) => a.date.localeCompare(b.date))
  return <div className="nx-cols"><div>
    <section className="nx-box"><h2>Lugares y precios</h2>
      <Num label="Personas por turno" value={s.capacity} min={1} max={60} onSave={(capacity) => gym.settings({ capacity })} />
      <Price key={`t${s.priceTurn}`} label="Precio por turno" value={s.priceTurn} onSave={(priceTurn) => gym.settings({ priceTurn })} />
      <Price key={`m${s.priceMonth}`} label="Precio por mes" value={s.priceMonth} onSave={(priceMonth) => gym.settings({ priceMonth })} /></section>
    <section className="nx-box"><h2>Días que abre</h2><div className="nx-chips">{WEEK_ORDER.map((d) => <button key={d} type="button" aria-pressed={s.days.includes(d)} onClick={() => { if (s.days.length === 1 && s.days.includes(d)) { notify('Tiene que abrir al menos un día'); return } const off = s.days.includes(d); gym.settings({ days: off ? s.days.filter((x) => x !== d) : [...s.days, d] }); const n = off ? g.visits.filter((v) => v.date >= t && !v.came && fromIso(v.date).getDay() === d).length : 0; if (n) notify(`Hay ${plural(n, 'persona anotada', 'personas anotadas')} los próximos ${WEEKDAYS[d].toLowerCase()}: avisales`, () => gym.settings({ days: s.days })) }}>{WEEKDAYS[d]}</button>)}</div></section>
  </div><div>
    <form className="nx-box" onSubmit={(e) => { e.preventDefault(); if (!slots.length || !date || date < t) return; gym.close(date, slots, reason.trim()); setSlots([]); setReason(''); notify(hit ? `Turnos cerrados. Avisale a ${plural(hit, 'persona anotada', 'personas anotadas')}` : 'Turnos cerrados') }}>
      <h2>Cerrar turnos de un día</h2>
      <label className="nx-f"><span>Día</span><input type="date" value={date} min={t} onChange={(e) => e.target.value && setDate(e.target.value)} /></label>
      <div className="nx-chips"><button type="button" aria-pressed={slots.length === SLOTS.length} onClick={() => setSlots(slots.length === SLOTS.length ? [] : [...SLOTS])}>Todo el día</button>{SLOTS.map((x) => <button key={x} type="button" aria-pressed={slots.includes(x)} onClick={() => setSlots(slots.includes(x) ? slots.filter((y) => y !== x) : [...slots, x])}>{slotText(x)}</button>)}</div>
      <label className="nx-f"><span>Motivo (lo ve la gente)</span><input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={40} placeholder="Ej: Feriado" autoComplete="off" /></label>
      {hit > 0 && <p className="nx-err">Hay {plural(hit, 'persona anotada', 'personas anotadas')} en esos turnos. No se borran: vas a tener que avisarles.</p>}
      <button type="submit" className="nx-btn is-wide" disabled={!slots.length || date < t}>Cerrar esos turnos</button>
      {next.length > 0 && <ul className="nx-list is-tight">{next.map((c) => <li key={c.id}><span><strong>{dayLabel(c.date)}{c.reason ? `, ${c.reason}` : ''}</strong><small>{c.slots.length === SLOTS.length ? 'Todo el día' : c.slots.map(slotText).join(', ')}</small></span><button type="button" className="nx-btn is-quiet" onClick={() => { gym.reopen(c.id); notify('Turnos abiertos de nuevo') }}>Abrir</button></li>)}</ul>}
    </form>
    <Sure className="nx-btn is-quiet" yes="¿Volver a los datos de ejemplo? Sí" onYes={() => { gym.reset(); notify('Gimnasio volvió a los datos de ejemplo') }}>Reiniciar los datos de ejemplo de Gimnasio</Sure>
  </div></div>
}
