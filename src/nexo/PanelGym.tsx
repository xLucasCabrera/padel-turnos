import { Dentro } from './Boton'
import { useState } from 'react'
import { Check, MessageCircle, Plus, Search } from 'lucide-react'
import { WEEKDAYS, WEEK_ORDER, addDays, fmtDay, fromIso, iso, money, normPhone } from '../store'
import { MoneyInput, Sheet, waLink } from '../ui'
import { fmtPhone, nameIssue, phoneIssue, typedPhone } from '../views/Join'
import './horario.css'
import { GRACE, ISSUE, SLOTS, closedFor, currentSlot, gym, gymDebts, gymIncome, gymTotal, heldPlans, heldUntil, lastPass, leftAt, passOn, people, planText, rosterAt, slotOnAt, slotOverAt, slotStart, slotText, takenAt, useGym, weekLeft, type Debt, type Gym, type Person, type Plan, type Visit } from './gym'
import { METHODS, methodName, today, useNow, type Method } from './persist'
import { DayNav, Notes, PayButtons, Sure, Tabs, dayLabel, first, hhmm, notify, plural, useSub } from './bits'
import { Meter } from './Cierre'

const SUBS = ['turnos', 'personas', 'cobros', 'ajustes'] as const
type SubId = typeof SUBS[number]
/** Hay que cobrarle: vence en 3 días o menos, está vencido con el lugar guardado, o recién se anotó. */
const porCobrar = (p: Person, t: string) => p.held && (!p.pass || p.pass.until <= iso(addDays(fromIso(t), 3)))
const plain = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')

export default function PanelGym() {
  const g = useGym(), now = useNow()
  const [sub, setSub] = useSub<SubId>('adminGym', SUBS)
  const soon = people(g).filter((p) => porCobrar(p, today(now))).length
  return (
    <div className="nx nx-panel nx-gym">
      <header className="nx-ph"><h1>Gimnasio</h1></header>
      <Tabs items={[{ id: 'turnos', label: 'Turnos' }, { id: 'personas', label: 'Personas', badge: soon }, { id: 'cobros', label: 'Cobros' }, { id: 'ajustes', label: 'Ajustes' }]} value={sub} onChange={setSub} />
      {sub === 'turnos' && <Turnos g={g} now={now} />}
      {sub === 'personas' && <Personas g={g} />}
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
  const [pay, setPay] = useState<Visit | null>(null), [add, setAdd] = useState(false)
  const list = rosterAt(g, date, slot), taken = takenAt(g, date, slot), left = leftAt(g, date, slot), closed = closedFor(g, date, slot)
  const on = slotOnAt(date, slot, now), over = slotOverAt(date, slot, now), started = slotStart(date, slot) <= now
  const came = list.filter((v) => v.came).length
  const canAdd = !closed && left > 0 && (!over || date === t)
  return <>
    <DayNav date={date} onChange={(d) => { setDate(d); setPick(null) }} />
    <div className="nx-slotbar" role="group" aria-label="Turno">
      {SLOTS.map((s) => { const n = takenAt(g, date, s), c = closedFor(g, date, s); return (
        <button key={s} type="button" aria-pressed={s === slot} className={`${slotOnAt(date, s, now) ? 'is-now' : ''}${slotOverAt(date, s, now) ? ' is-past' : ''}`} onClick={() => setPick(s)} aria-label={`${slotText(s)}, ${c ?? `${n} de ${g.settings.capacity}`}`}>
          <b>{slotText(s)}</b><small>{c ? 'Cerrado' : `${n}/${g.settings.capacity}`}</small><i style={{ transform: `scaleX(${c ? 0 : Math.min(1, n / g.settings.capacity)})` }} aria-hidden /></button>) })}
    </div>
    <section className="nx-box">
      <div className="nx-box-h"><div><h2>{on ? 'Ahora, ' : ''}{slotText(slot)} h</h2>
        <p className="nx-sub">{closed ?? (started ? `${came} de ${taken} ya vinieron` : left ? `${plural(left, 'lugar libre', 'lugares libres')}` : 'Completo')}</p></div>
        {canAdd && <button type="button" className="nx-btn is-main" onClick={() => { setPick(slot); setAdd(true) }}><Plus size={18} aria-hidden /> Anotar</button>}</div>
      {!closed && <Meter n={taken} of={Math.max(g.settings.capacity, taken)} />}
      {closed && list.length > 0 && <p className="nx-err">Hay {plural(list.length, 'persona anotada', 'personas anotadas')} en este turno cerrado: avisales.</p>}
      {taken > g.settings.capacity && <p className="nx-err">Hay más anotados que lugares: bajaste el cupo después.</p>}
      {!list.length && !closed && <p className="nx-empty">{over ? 'No vino nadie en este turno.' : 'Todavía no hay nadie anotado.'}</p>}
      <ul className="nx-list">{list.map((v) => {
        const month = passOn(g, v.phone, v.date), last = lastPass(g, v.phone), when = month ? 'Mes pago' : last && last.from > v.date ? 'Mes pago' : last ? 'Mes vencido' : 'Falta el mes', ok = when === 'Mes pago'
        return (
          <li key={v.id} className={v.came === false ? 'is-out' : ''}>
            <span><strong>{v.name}</strong><small>{v.phone ? fmtPhone(v.phone) : 'Sin WhatsApp'}{v.plan ? '' : ', solo por este día'}</small></span>
            <span className={`nx-tag${v.came === false ? '' : ok ? ' is-ok' : v.came ? ' is-bad' : ''}`}>{v.came === false ? (date > t || !started ? 'No viene' : 'No vino') : when}</span>
            <div className="nx-acts">
              {date <= t && <button type="button" className={`nx-btn nx-came${v.came ? ' is-on' : ''}`} aria-pressed={!!v.came} onClick={() => gym.came(v, v.came ? undefined : true)}><Check size={18} aria-hidden /> {v.came ? 'Vino' : 'Llegó'}</button>}
              {!ok && v.came !== false && date <= t && <button type="button" className="nx-btn is-main" onClick={() => setPay(v)}>Cobrar el mes</button>}
              {!v.came && v.came !== false && (over || (v.plan && date <= t)) && <button type="button" className="nx-btn is-quiet" onClick={() => gym.came(v, false)}>No vino</button>}
              {v.plan && date > t && v.came === undefined && <button type="button" className="nx-btn is-quiet" onClick={() => { gym.came(v, false); notify(`Ese día queda libre el lugar de ${first(v.name)}`, () => gym.came(v, undefined)) }}>Avisó que no viene</button>}
              {!v.plan && !v.came && !over && <Sure className="nx-btn is-quiet" yes="¿Sacar? Sí" onYes={() => { const o = gym.drop(v.id); if (o) notify(`${v.name} salió del turno`, () => { if (!gym.putBack(o)) notify('No se pudo: el turno se llenó, se cerró o ya está anotado') }) }}>Sacar</Sure>}
              {v.came === false && <button type="button" className="nx-btn is-quiet" onClick={() => { if (!over && leftAt(g, v.date, v.slot) < 1) { notify('No se puede: el turno ya se completó'); return } gym.came(v, undefined) }}>Corregir</button>}
            </div>
          </li>) })}</ul>
    </section>
    <Semana g={g} />
    <CobrarMes g={g} who={pay} onClose={() => setPay(null)} />
    <Sheet open={add} onClose={() => setAdd(false)} title={`Anotar, ${dayLabel(date).toLowerCase()} de ${slotText(slot)}`}><div className="nx nx-sheet nx-panel"><p className="nx-sub">Para alguien que viene solo ese día, fuera de su horario. Si va a venir siempre, anotalo en Personas.</p><Who key={`${add}`} g={g} button="Anotar" onDone={(w) => {
      const r = gym.book({ ...w, date, slot }); if ('issue' in r) return r.issue === 'dup' ? 'Esa persona ya está anotada en este turno.' : ISSUE[r.issue]
      if (slotStart(date, slot) <= now) gym.came(r.visit, true)
      setAdd(false); notify(`${w.name} quedó en el turno de ${slotText(slot)}`); return ''
    }} /></div></Sheet>
  </>
}

/** Buscar a alguien que ya vino o cargarlo nuevo. El WhatsApp es opcional si se anota en el mostrador, salvo para el mes. */
function Who({ g, onDone, button, needPhone, children }: { g: Gym; onDone: (w: { name: string; phone: string }) => string; button: string; needPhone?: boolean; children?: React.ReactNode }) {
  const [name, setName] = useState(''), [phone, setPhone] = useState(''), [err, setErr] = useState('')
  const known = new Map<string, { name: string; phone: string }>()
  for (const p of [...g.plans, ...g.passes, ...g.visits]) if (p.phone && !known.has(p.phone)) known.set(p.phone, { name: p.name, phone: p.phone })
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
/** Cuántos lugares fijos quedan en cada horario de la semana. */
function Semana({ g }: { g: Gym }) {
  return <section className="nx-box"><h2>Lugares libres en la semana</h2><p className="nx-sub">Los que quedan para vender en cada horario fijo.</p>
    <table className="gh-sem"><thead><tr><th><span className="sr-only">Horario</span></th>{WEEK_ORDER.map((d) => <th key={d} scope="col">{WEEKDAYS[d]}</th>)}</tr></thead>
      <tbody>{SLOTS.map((s) => <tr key={s}><th scope="row">{slotText(s)}</th>{WEEK_ORDER.map((d) => { const off = !g.settings.days.includes(d), n = weekLeft(g, d, s); return <td key={d} className={off ? 'is-off' : n < 1 ? 'is-full' : n <= 3 ? 'is-few' : ''}>{off ? <span aria-label="no abre">-</span> : n}</td> })}</tr>)}</tbody></table></section>
}

/** Elegir días y horario, con los lugares que quedan. */
function Cuando({ g, days, slot, onChange, except }: { g: Gym; days: number[]; slot: string; onChange: (d: number[], s: string) => void; except?: string }) {
  const room = (s: string) => days.length ? Math.min(...days.map((d) => weekLeft(g, d, s, except))) : null
  return <div className="gh-cuando"><span>Días</span>
    <div className="nx-chips" role="group" aria-label="Días">{WEEK_ORDER.filter((d) => g.settings.days.includes(d)).map((d) => <button key={d} type="button" aria-pressed={days.includes(d)} onClick={() => onChange(days.includes(d) ? days.filter((x) => x !== d) : [...days, d], slot)}>{WEEKDAYS[d]}</button>)}</div>
    <span>Horario</span>
    <div className="nx-chips" role="group" aria-label="Horario">{SLOTS.map((s) => { const n = room(s); return <button key={s} type="button" aria-pressed={slot === s} disabled={n !== null && n < 1 && slot !== s} onClick={() => onChange(days, s)}>{slotText(s)}{n !== null && <small>{n < 1 ? 'completo' : plural(n, 'lugar', 'lugares')}</small>}</button> })}</div></div>
}

/** La hoja para cobrar el mes. Si la persona perdió su lugar y se llenó, primero hay que darle otro horario. */
function CobrarMes({ g, who, onClose }: { g: Gym; who: { name: string; phone: string; visit?: string; id?: string } | null; onClose: () => void }) {
  const [phone, setPhone] = useState(''), [err, setErr] = useState('')
  const price = money(g.settings.priceMonth)
  const shut = () => { setPhone(''); setErr(''); onClose() }
  const pay = (m: Method) => {
    if (!who) return
    if (!who.phone && phoneIssue(phone)) { setErr(phoneIssue(phone)); return }
    const p = gym.payMonth({ name: who.name, phone: who.phone || (normPhone(phone) ?? phone) }, m, who.phone ? undefined : who.visit ?? who.id)
    if (!p) { setErr('Perdió su lugar y el horario se llenó. Cambiale el horario en Personas y después cobrale.'); return }
    shut(); notify(`${who.name}: mes pago hasta el ${fmtDay(p.until).toLowerCase()}`, () => { gym.voidPay(p.id); notify('Cobro anulado') })
  }
  return <Sheet open={!!who} onClose={shut} title={who ? `Cobrar a ${first(who.name)}` : 'Cobrar'}>{who && <div className="nx nx-sheet nx-panel">
    <p className="nx-total"><span>Un mes de gimnasio</span><b>{price}</b></p>
    {!who.phone && <label className="nx-f"><span>WhatsApp</span><input type="tel" inputMode="tel" value={phone} onChange={(e) => { setPhone(typedPhone(e)); setErr('') }} maxLength={24} autoComplete="off" placeholder="Para saber de quién es el mes" /></label>}
    {err && <p className="nx-err" role="alert">{err}</p>}
    <PayButtons onPay={pay} verb={`Cobrar ${price} con`} /></div>}</Sheet>
}

function Personas({ g }: { g: Gym }) {
  const t = today(), [q, setQ] = useState(''), [add, setAdd] = useState(false), [pay, setPay] = useState<Person | null>(null), [mov, setMov] = useState<Person | null>(null)
  const [days, setDays] = useState<number[]>([]), [slot, setSlot] = useState(''), [err, setErr] = useState(''), [m, setM] = useState<Method | ''>('')
  const digits = q.replace(/\D/g, ''), all = people(g), list = all.filter((p) => !q.trim() || plain(p.name).includes(plain(q.trim())) || (digits.length >= 3 && p.phone.replace(/\D/g, '').includes(digits)))
  const urge = list.filter((p) => porCobrar(p, t)), lost = list.filter((p) => !p.held), ok = list.filter((p) => p.held && !porCobrar(p, t))
  const when = (d: number[], s: string) => { setDays(d); setSlot(s); setErr('') }
  const save = () => {
    if (!mov) return
    if (!days.length || !slot) { setErr('Elegí los días y el horario.'); return }
    if (mov.plan) {
      const old: Plan = mov.plan, bad = gym.move(old.id, days, slot); if (bad) { setErr(ISSUE[bad]); return }
      notify(`${first(mov.name)} pasa a ${planText({ days, slot }).toLowerCase()}`, () => { if (!gym.putPlan(old)) notify('No se pudo: su lugar anterior ya no está libre') })
    } else { const r = gym.join({ name: mov.name, phone: mov.phone, days, slot, by: 'club' }); if ('issue' in r) { setErr(ISSUE[r.issue]); return } notify(`${first(mov.name)} quedó en ${planText({ days, slot }).toLowerCase()}`) }
    setMov(null)
  }
  const row = (p: Person) => {
    const until = p.pass?.until, late = !!until && until < t
    const tag = !p.pass ? (p.held ? 'Falta el mes' : 'No vino a pagar') : late ? `Venció el ${fmtDay(until!).toLowerCase()}` : until === t ? 'Vence hoy' : `Pago hasta el ${fmtDay(until!).toLowerCase()}`
    const due = porCobrar(p, t) || !p.held
    return <li key={p.key}><span><strong>{p.name}</strong><small>{p.plan ? planText(p.plan) : 'Sin horario'}</small><small>{fmtPhone(p.phone)}{p.held && p.plan && (late || !p.pass) ? `, se le guarda hasta el ${fmtDay(heldUntil(g, p.plan)).toLowerCase()}` : ''}</small></span>
      <span className={`nx-tag${late || !p.pass ? ' is-bad' : porCobrar(p, t) ? '' : ' is-ok'}`}>{tag}</span>
      <div className="nx-acts">
        {due && <button type="button" className="nx-btn is-main" onClick={() => setPay(p)}>Cobrar</button>}
        <button type="button" className="nx-btn" onClick={() => { when((p.plan?.days ?? []).filter((d) => g.settings.days.includes(d)), p.plan?.slot ?? ''); setMov(p) }}>{p.plan ? 'Horario' : 'Dar horario'}</button>
        {due && normPhone(p.phone) && <a className="nx-btn" target="_blank" rel="noreferrer" href={waLink(p.phone, `Hola ${first(p.name)}, ${p.pass ? `tu mes de gimnasio en Nexo 46 ${late ? 'venció' : 'vence'} el ${fmtDay(until!).toLowerCase()}` : 'te falta pagar el mes de gimnasio en Nexo 46'}. Son ${money(g.settings.priceMonth)} y lo podés pagar en la recepción. ¡Te esperamos!`)}><MessageCircle size={18} aria-hidden /> Recordar</a>}
      </div></li>
  }
  const box = (title: string, note: string, l: Person[]) => l.length > 0 && <section className="nx-box"><h2>{title}</h2>{note && <p className="nx-sub">{note}</p>}<ul className="nx-list">{l.map(row)}</ul></section>
  return <>
    <div className="nx-box-h"><p className="nx-lead"><b>{all.filter((p) => p.held).length}</b> con lugar guardado. El mes sale {money(g.settings.priceMonth)}.</p><button type="button" className="nx-btn is-main" onClick={() => { when([], ''); setM(''); setAdd(true) }}><Plus size={18} aria-hidden /> Anotar</button></div>
    <label className="nx-search"><Search size={20} aria-hidden /><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar persona" aria-label="Buscar persona" autoComplete="off" /></label>
    {box('Para cobrar', `Vencen en estos días, vencieron o recién se anotaron. El lugar se guarda ${GRACE} días después de vencido.`, urge)}
    {box('Al día', '', ok)}
    {box('Sin lugar guardado', 'Pasaron los días para pagar y su lugar quedó libre.', lost)}
    {!list.length && <p className="nx-empty">{q ? `No hay nadie con “${q}”.` : 'Todavía no hay nadie anotado.'}</p>}
    <CobrarMes g={g} who={pay} onClose={() => setPay(null)} />
    <Sheet open={!!mov} onClose={() => setMov(null)} title={mov ? `Horario de ${first(mov.name)}` : 'Horario'}>{mov && <div className="nx nx-sheet nx-panel">
      <Cuando g={g} days={days} slot={slot} onChange={when} except={mov.plan?.id} />
      {err && <p className="nx-err" role="alert">{err}</p>}
      <button type="button" className="nx-cta" onClick={save}><Dentro icono={Check} flecha={false}>Guardar horario</Dentro></button>
      {mov.plan && <Sure className="nx-btn is-quiet is-wide" yes="¿Dar de baja y liberar su lugar? Sí" onYes={() => { const o = gym.leave(mov.plan!.id); setMov(null); if (o) notify(`${mov.name} dejó su lugar`, () => { if (!gym.putPlan(o)) notify('No se pudo: ese lugar ya no está libre') }) }}>Dar de baja</Sure>}
    </div>}</Sheet>
    <Sheet open={add} onClose={() => setAdd(false)} title="Anotar persona"><div className="nx nx-sheet nx-panel"><Who key={`${add}`} g={g} needPhone button={m ? `Anotar y cobrar ${money(g.settings.priceMonth)}` : 'Anotar'} onDone={(w) => {
      if (!days.length || !slot) return 'Elegí los días y el horario.'
      const r = gym.join({ ...w, days, slot, by: 'club' }); if ('issue' in r) return r.issue === 'dup' ? 'Esa persona ya tiene un horario guardado. Buscala en la lista.' : ISSUE[r.issue]
      const p = m ? gym.payMonth(w, m) : null
      setAdd(false); notify(p ? `${w.name}: mes pago hasta el ${fmtDay(p.until).toLowerCase()}` : `${w.name} quedó anotado, falta cobrar el mes`, () => { if (p) gym.voidPay(p.id); gym.leave(r.plan.id); notify('Se deshizo') }); return ''
    }}><Cuando g={g} days={days} slot={slot} onChange={when} /><div className="gh-cuando"><span>¿Paga ahora?</span><div className="nx-chips" role="group" aria-label="¿Paga ahora?"><button type="button" aria-pressed={!m} onClick={() => setM('')}>El primer día</button>{METHODS.map((x) => <button key={x.id} type="button" aria-pressed={m === x.id} onClick={() => setM(x.id)}>{x.name}</button>)}</div></div></Who></div></Sheet>
  </>
}

function Cobros({ g }: { g: Gym }) {
  const [date, setDate] = useState(today()), [pay, setPay] = useState<Debt | null>(null)
  const inc = gymIncome(g, date), debts = gymDebts(g), [more, setMore] = useState(false)
  return <>
    <DayNav date={date} onChange={setDate} max={today()} />
    <div className="nx-kpis"><div className="is-big"><small>Cobrado</small><b>{money(gymTotal(g, date))}</b><em>{plural(inc.length, 'cobro', 'cobros')}</em></div>
      <ul>{METHODS.map((m) => <li key={m.id}><span>{m.name}</span><b>{money(inc.reduce((n, x) => n + (x.pay.method === m.id ? x.pay.amount : 0), 0))}</b></li>)}</ul></div>
    {debts.length > 0 && <section className="nx-box"><div className="nx-box-h"><h2>Vinieron y falta cobrar el mes</h2><b className="nx-sum is-red">{money(debts.length * g.settings.priceMonth)}</b></div><ul className="nx-list">{(more ? debts : debts.slice(0, 6)).map((v) => <li key={v.key}><span><strong>{v.name}</strong><small>Vino {dayLabel(v.date).toLowerCase()} de {slotText(v.slot)}</small></span><b className="is-red">{money(g.settings.priceMonth)}</b>
      <div className="nx-acts"><button type="button" className="nx-btn is-main" onClick={() => setPay(v)}>Cobrar</button>{normPhone(v.phone) && <a className="nx-btn" target="_blank" rel="noreferrer" href={waLink(v.phone, `Hola ${first(v.name)}, te falta pagar el mes de gimnasio en Nexo 46: ${money(g.settings.priceMonth)}. Lo podés pagar en la recepción. ¡Gracias!`)}><MessageCircle size={18} aria-hidden /> Recordar</a>}</div></li>)}</ul>{debts.length > 6 && !more && <button type="button" className="nx-btn is-wide" onClick={() => setMore(true)}>Ver los {debts.length}</button>}</section>}
    <section className="nx-box"><h2>Cobros</h2>{!inc.length && <p className="nx-empty">{date === today() ? 'Todavía no hay cobros hoy.' : 'No hubo cobros ese día.'}</p>}
      <ul className="nx-list is-tight">{inc.map((x) => <li key={x.id}><span><strong>{x.name}</strong><small>{hhmm(x.pay.at)}, {x.what}</small></span><span className="nx-r"><b>{money(x.pay.amount)}</b><small>{methodName(x.pay.method)}</small></span>
        <Sure className="nx-btn is-quiet" yes="¿Anular? Sí" onYes={() => { gym.voidPay(x.id); notify(`Se anuló el cobro a ${x.name}`) }}>Anular</Sure></li>)}</ul></section>
    <CobrarMes g={g} who={pay} onClose={() => setPay(null)} />
  </>
}

function Num({ label, value, min, max, onSave }: { label: string; value: number; min: number; max: number; onSave: (n: number) => void }) {
  return <div className="nx-numf"><span>{label}</span><span className="nx-step"><button type="button" disabled={value <= min} onClick={() => onSave(value - 1)} aria-label={`Una menos, ${label.toLowerCase()}`}>−</button><b aria-live="polite">{value}</b><button type="button" disabled={value >= max} onClick={() => onSave(value + 1)} aria-label={`Una más, ${label.toLowerCase()}`}>+</button></span></div>
}
function Price({ label, value, onSave }: { label: string; value: number; onSave: (n: number) => void }) {
  const [v, setV] = useState<number | ''>(value)
  return <form className="nx-pricef" onSubmit={(e) => { e.preventDefault(); if (v && v !== value) { onSave(v); notify('Precio guardado. Los meses ya pagos no cambian') } }}>
    <label className="nx-f"><span>{label}</span><MoneyInput value={v} onChange={setV} /></label><button type="submit" className="nx-btn is-main" disabled={!v || v === value}>Guardar</button></form>
}
function Ajustes({ g }: { g: Gym }) {
  const s = g.settings, t = today()
  const [date, setDate] = useState(t), [slots, setSlots] = useState<string[]>([]), [reason, setReason] = useState('')
  const hit = slots.reduce((n, x) => n + takenAt(g, date, x), 0), next = g.closures.filter((c) => c.date >= t).sort((a, b) => a.date.localeCompare(b.date))
  return <div className="nx-cols"><div>
    <section className="nx-box"><h2>Lugares y precio</h2>
      <Num label="Personas por turno" value={s.capacity} min={1} max={60} onSave={(capacity) => gym.settings({ capacity })} />
      <Price key={`m${s.priceMonth}`} label="Precio por mes" value={s.priceMonth} onSave={(priceMonth) => gym.settings({ priceMonth })} /></section>
    <section className="nx-box"><h2>Días que abre</h2><div className="nx-chips">{WEEK_ORDER.map((d) => <button key={d} type="button" aria-pressed={s.days.includes(d)} onClick={() => { if (s.days.length === 1 && s.days.includes(d)) { notify('Tiene que abrir al menos un día'); return } const off = s.days.includes(d); gym.settings({ days: off ? s.days.filter((x) => x !== d) : [...s.days, d] }); const n = off ? heldPlans(g).filter((p) => p.days.includes(d)).length : 0; if (n) notify(`Hay ${plural(n, 'persona', 'personas')} con ese día en su horario: avisales`, () => gym.settings({ days: s.days })) }}>{WEEKDAYS[d]}</button>)}</div></section>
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
