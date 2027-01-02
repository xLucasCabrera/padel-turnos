import { Dentro } from './Boton'
import { useState } from 'react'
import { Check, ChevronDown, Lock, MessageCircle, Plus, Search, CalendarX2 } from 'lucide-react'
import { WEEKDAYS, WEEK_ORDER, addDays, fmtCode, fmtDay, fromIso, iso, money, normPhone } from '../store'
import { uid } from './persist'
import { MoneyInput, Sheet, waLink } from '../ui'
import { fmtPhone, nameIssue, phoneIssue, typedPhone } from '../views/Join'
import './horario.css'
import { GRACE, ISSUE, SLOTS, capDe, conProfe, daysText, diasDe, eligeOtra, enTurno, mismoTipo, noCobra, precioTipo, profesCon, seDa, slotsDe, slotsProfe, tipoDe, tipoText, tipoVisita, tipos, todosSlots, turnoKey, type Profe, type Tipo, type Turno, closedFor, currentSlot, faltaElegir, gym, heldPlans, heldUntil, lastPass, leftAt, passOn, people, planText, rosterAt, slotOnAt, slotOverAt, slotStart, slotText, takenAt, useGym, weekLeft, type Gym, type Pass, type Person, type Plan, type Visit } from './gym'
import { today, useNow, type Method } from './persist'
import { DayNav, PayButtons, Sure, Tabs, dayLabel, first, notify, plural } from './bits'
import { Meter } from './Cierre'
import { CAJA_CERRADA, cajaCerrada } from '../undo'

/** Hay que cobrarle: vence en 3 días o menos, está vencido con el lugar guardado, o recién se anotó. */
export const porCobrar = (p: Person, t: string) => p.held && (!p.pass || p.pass.until <= iso(addDays(fromIso(t), 3)))
const plain = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')

/** La parte del Gimnasio en el panel único. Los cobros están en Plata y los precios en Ajustes. */
export default function PanelGym({ sub, setSub, dar }: { sub: string; setSub: (s: string) => void; dar: () => void }) {
  const g = useGym(), now = useNow()
  const soon = people(g).filter((p) => porCobrar(p, today(now))).length
  const [cierra, setCierra] = useState(false)
  return <>
    <header className="pn-cab"><h1>Gimnasio</h1><button type="button" className="nx-btn" onClick={() => setCierra(true)}><Lock size={18} aria-hidden /> Cerrar turnos</button></header>
    <Tabs items={[{ id: 'turnos', label: 'Turnos' }, { id: 'socios', label: 'Socios', badge: soon }, { id: 'profe', label: 'Profe' }]} value={sub} onChange={setSub} />
    {sub === 'socios' ? <Personas g={g} dar={dar} /> : sub === 'profe' ? <Profes g={g} /> : <Turnos g={g} now={now} />}
    <Sheet open={cierra} onClose={() => setCierra(false)} title="Cerrar turnos de un día"><div className="nx nx-sheet nx-panel"><CerrarTurnos g={g} /></div></Sheet>
  </>
}

function Turnos({ g, now }: { g: Gym; now: Date }) {
  const t = today(now)
  const [date, setDate] = useState(t)
  const [pick, setPick] = useState<string | null>(null)
  const dow = fromIso(date).getDay(), deProfe = profesCon(g).map((p) => ({ p, l: slotsProfe(g, p.id).filter((s) => seDa(g, dow, s) || takenAt(g, date, s) > 0) })).filter((x) => x.l.length)
  const slot = (pick && (SLOTS.includes(pick) || deProfe.some((x) => x.l.includes(pick))) ? pick : null) ?? (date === t ? currentSlot(now) ?? SLOTS[SLOTS.length - 1] : SLOTS[0])
  const [pay, setPay] = useState<Visit | null>(null), [add, setAdd] = useState(false)
  const list = rosterAt(g, date, slot), taken = takenAt(g, date, slot), left = leftAt(g, date, slot), closed = closedFor(g, date, slot)
  const on = slotOnAt(date, slot, now), over = slotOverAt(date, slot, now), started = slotStart(date, slot) <= now
  const came = list.filter((v) => v.came).length
  const canAdd = !closed && left > 0 && (!over || date === t)
  const barra = (l: string[], name: string) => <div className={`nx-slotbar${l.some((s) => slotText(s).length > 8) ? ' is-larga' : ''}`} role="group" aria-label={name}>
      {l.map((s) => { const n = takenAt(g, date, s), c = closedFor(g, date, s); return (
        <button key={s} type="button" aria-pressed={s === slot} className={`${slotOnAt(date, s, now) ? 'is-now' : ''}${slotOverAt(date, s, now) ? ' is-past' : ''}`} onClick={() => setPick(s)} aria-label={`${slotText(s)}, ${c ?? `${n} de ${capDe(g, s)}`}`}>
          <b>{slotText(s)}</b><small>{c ? 'Cerrado' : `${n}/${capDe(g, s)}`}</small><i style={{ transform: `scaleX(${c ? 0 : Math.min(1, n / (capDe(g, s) || 1))})` }} aria-hidden /></button>) })}
    </div>
  // Un día que no abre no muestra turnos vacíos, salvo que haya quedado alguien anotado
  const abre = (d: string) => g.settings.days.includes(fromIso(d).getDay()), nadie = todosSlots(g).every((s) => !takenAt(g, date, s))
  const sig = Array.from({ length: 7 }, (_, i) => iso(addDays(fromIso(date), i + 1))).find(abre)
  const nav = <DayNav date={date} onChange={(d) => { setDate(d); setPick(null) }} />
  if (!abre(date) && nadie) return <>{nav}<div className="nx-blank"><CalendarX2 size={30} aria-hidden /><strong>{date === t ? 'Hoy no abre el gimnasio' : 'Ese día no abre el gimnasio'}</strong><p>Abre {/ a /.test(daysText(g.settings.days)) ? 'de ' : ''}{daysText(g.settings.days)}. Se cambia en Ajustes.</p>{sig && <button type="button" className="nx-btn" onClick={() => { setDate(sig); setPick(null) }}>Ver el {fmtDay(sig).toLowerCase()}</button>}</div><Semana g={g} /></>
  return <>
    {nav}
    {deProfe.length > 0 && <h2 className="gh-quien">Musculación</h2>}
    {barra(SLOTS, 'Turnos de musculación')}
    {deProfe.map(({ p, l }) => <div key={p.id}><h2 className="gh-quien">Con {p.name}</h2>{barra(l, `Turnos con ${p.name}`)}</div>)}
    <section className="nx-box">
      <div className="nx-box-h"><div><h2>{on ? 'Ahora, ' : ''}{slotText(slot)} h{conProfe(slot)}</h2>
        <p className="nx-sub">{closed ?? (started ? `${came} de ${taken} ya vinieron` : left ? `${plural(left, 'lugar libre', 'lugares libres')}` : 'Completo')}</p></div>
        {canAdd && <button type="button" className="nx-btn is-main" onClick={() => { setPick(slot); setAdd(true) }}><Plus size={18} aria-hidden /> Anotar</button>}</div>
      {!closed && <Meter n={taken} of={Math.max(capDe(g, slot), taken)} />}
      {closed && list.length > 0 && <p className="nx-err">Hay {plural(list.length, 'persona anotada', 'personas anotadas')} en este turno cerrado: avisales.</p>}
      {taken > capDe(g, slot) && <p className="nx-err">Hay más anotados que lugares: bajaste el cupo después.</p>}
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
    <CobrarMes g={g} who={pay} tipo={pay ? tipoVisita(g, pay) : {}} onClose={() => setPay(null)} />
    <Sheet open={add} onClose={() => setAdd(false)} title={`Anotar, ${dayLabel(date).toLowerCase()} de ${slotText(slot)}${conProfe(slot)}`}><div className="nx nx-sheet nx-panel"><p className="nx-sub">Para alguien que viene solo ese día, fuera de su horario. Si va a venir siempre, cobrale el mes en Dar un turno, Gimnasio.</p><Who key={`${add}`} g={g} button="Anotar" onDone={(w) => {
      const r = gym.book({ ...w, date, slot }); if ('issue' in r) return r.issue === 'dup' ? 'Esa persona ya está anotada en este turno.' : ISSUE[r.issue]
      if (slotStart(date, slot) <= now) gym.came(r.visit, true)
      setAdd(false); notify(`${w.name} quedó en el turno de ${slotText(slot)}`); return ''
    }} /></div></Sheet>
  </>
}

/** Buscar a alguien que ya vino o cargarlo nuevo. El WhatsApp es opcional si se anota en el mostrador, salvo para el mes. */
function Who({ g, onDone, button, needPhone }: { g: Gym; onDone: (w: { name: string; phone: string }) => string; button: string; needPhone?: boolean }) {
  const [name, setName] = useState(''), [phone, setPhone] = useState(''), [err, setErr] = useState('')
  const known = new Map<string, { name: string; phone: string }>()
  for (const p of [...g.plans, ...g.passes, ...g.visits]) if (p.phone && !known.has(p.phone)) known.set(p.phone, { name: p.name, phone: p.phone })
  const q = plain(name.trim()), hits = q.length < 2 ? [] : [...known.values()].filter((p) => plain(p.name).includes(q) && p.phone !== phone && normPhone(p.phone) !== normPhone(phone)).slice(0, 4)
  return (
    <form onSubmit={(e) => { e.preventDefault(); const bad = nameIssue(name) || ((needPhone || phone.trim()) ? phoneIssue(phone) : ''); setErr(bad || onDone({ name: name.trim(), phone: phone.trim() ? normPhone(phone) ?? phone.trim() : '' })) }} noValidate>
      <label className="nx-f"><span>Nombre y apellido</span><input value={name} onChange={(e) => { setName(e.target.value); setErr('') }} maxLength={30} autoComplete="off" /></label>
      {hits.length > 0 && <div className="nx-chips" role="group" aria-label="Ya vinieron antes">{hits.map((p) => <button key={p.phone} type="button" onClick={() => { setName(p.name); setPhone(fmtPhone(p.phone)); setErr('') }}>{p.name}</button>)}</div>}
      <label className="nx-f"><span>WhatsApp{needPhone ? '' : ' (opcional)'}</span><input type="tel" inputMode="tel" value={phone} onChange={(e) => { setPhone(typedPhone(e)); setErr('') }} maxLength={24} autoComplete="off" placeholder="Con código de área" /></label>
      {err && <p className="nx-err" role="alert">{err}</p>}
      <button type="submit" className="nx-cta"><Dentro icono={Check} flecha={false}>{button}</Dentro></button>
    </form>
  )
}
/** Cuántos lugares fijos quedan en cada horario de la semana. */
function Semana({ g }: { g: Gym }) {
  const dias = WEEK_ORDER.filter((d) => g.settings.days.includes(d))
  return <section className="nx-box"><h2>Lugares libres en la semana</h2><p className="nx-sub">Los que quedan para vender en cada horario fijo.</p>
    <table className="gh-sem"><thead><tr><th><span className="sr-only">Horario</span></th>{dias.map((d) => <th key={d} scope="col">{WEEKDAYS[d]}</th>)}</tr></thead>
      {[{ n: '', l: SLOTS }, ...profesCon(g).map((p) => ({ n: `Con ${p.name}`, l: slotsProfe(g, p.id) }))].map(({ n: con, l }) => <tbody key={con}>{con && <tr><th scope="rowgroup" colSpan={dias.length + 1} className="gh-con">{con}</th></tr>}{l.map((s) => <tr key={s}><th scope="row">{slotText(s)}</th>{dias.map((d) => { const off = !seDa(g, d, s), n = weekLeft(g, d, s); return <td key={d} className={off ? 'is-off' : n < 1 ? 'is-full' : n <= 3 ? 'is-few' : ''}>{off ? <span aria-label="no se da">-</span> : n}</td> })}</tr>)}</tbody>)}</table></section>
}

/** Elegir días y horario, con los lugares que quedan. */
function Cuando({ g, tipo, days, slot, onChange, except }: { g: Gym; /** solo lo que entra en lo que pagó */ tipo: Tipo; days: number[]; slot: string; onChange: (d: number[], s: string) => void; except?: string }) {
  const room = (s: string) => days.length ? Math.min(...days.map((d) => weekLeft(g, d, s, except))) : null
  const pocos = (d: number) => !!tipo.hasta && days.length >= tipo.hasta && !days.includes(d)
  return <div className="gh-cuando"><p className="nx-sub">{tipoText(g, tipo)}.</p><span>Días</span>
    <div className="nx-chips" role="group" aria-label="Días">{diasDe(g, tipo).map((d) => <button key={d} type="button" aria-pressed={days.includes(d)} disabled={pocos(d)} onClick={() => onChange(days.includes(d) ? days.filter((x) => x !== d) : [...days, d], slot)}>{WEEKDAYS[d]}</button>)}</div>
    <span>Horario</span>
    <div className="nx-chips" role="group" aria-label="Horario">{slotsDe(g, tipo).map((s) => { const n = room(s); return <button key={s} type="button" aria-pressed={slot === s} disabled={n !== null && n < 1 && slot !== s} onClick={() => onChange(days, s)}>{slotText(s)}{n !== null && <small>{n < 1 ? 'completo' : plural(n, 'lugar', 'lugares')}</small>}</button> })}</div></div>
}

/** La hoja para cobrar el mes. Si la persona perdió su lugar y se llenó, primero hay que darle otro horario. */
function CobrarMes({ g, who, tipo: pide, onClose }: { g: Gym; tipo: Tipo; who: { name: string; phone: string; visit?: string; id?: string } | null; onClose: () => void }) {
  const [phone, setPhone] = useState(''), [err, setErr] = useState('')
  const [otro, setOtro] = useState<Tipo | null>(null), tipo = otro ?? pide, price = money(precioTipo(g, tipo)), cambia = !!who?.phone && eligeOtra(g, who.phone, tipo)
  const shut = () => { setOtro(null); setPhone(''); setErr(''); onClose() }
  const pay = (m: Method) => {
    if (!who) return
    if (m === 'efectivo' && cajaCerrada()) { setErr(CAJA_CERRADA); return }
    if (!who.phone && phoneIssue(phone)) { setErr(phoneIssue(phone)); return }
    const tel = who.phone || (normPhone(phone) ?? phone), mal = noCobra(g, tel, tipo); if (mal) { setErr(mal); return }
    const p = gym.payMonth({ name: who.name, phone: tel }, m, who.phone ? undefined : who.visit ?? who.id, false, tipo)
    if (!p) { setErr('Perdió su lugar y el horario se llenó. Cambiale el horario en Personas y después cobrale.'); return }
    shut(); notify(`${who.name}: mes pago hasta el ${fmtDay(p.until).toLowerCase()}${p.nuevo && p.code ? `. Su código: ${fmtCode(p.code)}` : ''}`, () => { gym.voidPay(p.id); notify('Cobro anulado') })
  }
  return <Sheet open={!!who} onClose={shut} title={who ? `Cobrar a ${first(who.name)}` : 'Cobrar'}>{who && <div className="nx nx-sheet nx-panel">
    <p className="nx-total"><span>Un mes de gimnasio</span><b>{price}</b></p>
    <QueMes g={g} value={tipo} onChange={(x) => { setOtro(x); setErr('') }} />
    {cambia && <p className="nx-sub">Cambia de plan: deja su horario de ahora y elige de nuevo.</p>}
    {!who.phone && <label className="nx-f"><span>WhatsApp</span><input type="tel" inputMode="tel" value={phone} onChange={(e) => { setPhone(typedPhone(e)); setErr('') }} maxLength={24} autoComplete="off" placeholder="Para saber de quién es el mes" /></label>}
    {err && <p className="nx-err" role="alert">{err}</p>}
    <PayButtons onPay={pay} verb={`Cobrar ${price} con`} /></div>}</Sheet>
}

/** Qué mes paga: musculación o con la profe. */
export function QueMes({ g, value, onChange }: { g: Gym; value: Tipo; onChange: (t: Tipo) => void }) {
  const l = tipos(g)
  return l.length < 2 ? null : <div className="gh-cuando"><span>¿Qué mes paga?</span><div className="nx-chips gh-plan" role="group" aria-label="Qué mes paga">{l.map((x) => <button key={`${x.profe}${x.hasta}`} type="button" aria-pressed={mismoTipo(x, value)} onClick={() => onChange(x)}>{tipoText(g, x)}<small>{money(precioTipo(g, x))}</small></button>)}</div></div>
}

const msgCodigo = (p: Pass) => `Hola ${first(p.name)}, tu mes de gimnasio en Nexo 46 ya está pago. Tu código es ${fmtCode(p.code!)}. Entrá a la página, en Gimnasio, ponelo y elegí tus días y tu horario.`

/** Recién cobrado: el código que se lleva la persona para elegir sus días. */
function Codigo({ p, onClose }: { p: Pass | null; onClose: () => void }) {
  return <Sheet open={!!p} onClose={onClose} title={p ? `El código de ${first(p.name)}` : 'Código'}>{p?.code && <div className="nx nx-sheet nx-panel">
    <p className="gh-codigo">{fmtCode(p.code)}</p>
    <p className="nx-sub">Con este código entra a Gimnasio en la página y elige sus días y su horario. El mes empieza a correr con su primer día.</p>
    <a className="nx-btn is-main is-wide" target="_blank" rel="noreferrer" href={waLink(p.phone, msgCodigo(p))}><MessageCircle size={18} aria-hidden /> Mandárselo por WhatsApp</a>
    <button type="button" className="nx-btn is-wide" onClick={onClose}>Listo</button></div>}</Sheet>
}

function Personas({ g, dar }: { g: Gym; dar: () => void }) {
  const t = today(), [q, setQ] = useState(''), [pay, setPay] = useState<Person | null>(null), [mov, setMov] = useState<Person | null>(null)
  const [days, setDays] = useState<number[]>([]), [slot, setSlot] = useState(''), [err, setErr] = useState(''), [cod, setCod] = useState<Pass | null>(null), [todos, setTodos] = useState(false)
  const digits = q.replace(/\D/g, ''), all = people(g), list = all.filter((p) => !q.trim() || plain(p.name).includes(plain(q.trim())) || (digits.length >= 3 && p.phone.replace(/\D/g, '').includes(digits)))
  const falta = list.filter((p) => !p.held && faltaElegir(g, p.phone)), urge = list.filter((p) => porCobrar(p, t)), lost = list.filter((p) => !p.held && !falta.includes(p)), ok = list.filter((p) => p.held && !porCobrar(p, t))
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
    const tag = falta.includes(p) ? 'Mes pago' : !p.pass ? (p.held ? 'Falta el mes' : 'No vino a pagar') : late ? `Venció el ${fmtDay(until!).toLowerCase()}` : until === t ? 'Vence hoy' : `Pago hasta el ${fmtDay(until!).toLowerCase()}`
    const elige = falta.includes(p), due = !elige && (porCobrar(p, t) || !p.held)
    return <li key={p.key}><span><strong>{p.name}</strong><small>{p.plan ? planText(p.plan) : `Sin horario. ${tipoText(g, tipoDe(g, p.phone))}`}</small><small>{fmtPhone(p.phone)}{p.held && p.plan && (late || !p.pass) ? `, se le guarda hasta el ${fmtDay(heldUntil(g, p.plan)).toLowerCase()}` : ''}</small></span>
      <span className={`nx-tag${late || !p.pass ? ' is-bad' : porCobrar(p, t) ? '' : ' is-ok'}`}>{tag}</span>
      <div className="nx-acts">
        {due && <button type="button" className="nx-btn is-main" onClick={() => setPay(p)}>Cobrar</button>}
        <button type="button" className="nx-btn" onClick={() => { when((p.plan?.days ?? []).filter((d) => seDa(g, d, p.plan!.slot)), p.plan?.slot ?? ''); setMov(p) }}>{p.plan ? 'Horario' : 'Dar horario'}</button>
        {elige && p.pass?.code && <button type="button" className="nx-btn" onClick={() => setCod(p.pass!)}>Código {fmtCode(p.pass.code)}</button>}
        {due && normPhone(p.phone) && <a className="nx-btn" target="_blank" rel="noreferrer" href={waLink(p.phone, `Hola ${first(p.name)}, ${p.pass ? `tu mes de gimnasio en Nexo 46 ${late ? 'venció' : 'vence'} el ${fmtDay(until!).toLowerCase()}` : 'te falta pagar el mes de gimnasio en Nexo 46'}. Son ${money(precioTipo(g, tipoDe(g, p.phone)))} y lo podés pagar en la recepción. ¡Te esperamos!`)}><MessageCircle size={18} aria-hidden /> Recordar</a>}
      </div></li>
  }
  const box = (title: string, note: string, l: Person[]) => l.length > 0 && <section className="nx-box"><h2>{title}</h2>{note && <p className="nx-sub">{note}</p>}<ul className="nx-list">{l.map(row)}</ul></section>
  return <>
    <div className="nx-box-h"><p className="nx-lead"><b>{all.filter((p) => p.held).length}</b> con lugar guardado.</p><button type="button" className="nx-btn is-main gh-cobrar" onClick={dar}><Plus size={18} aria-hidden /> Cobrar un mes</button></div>
    <label className="nx-search"><Search size={20} aria-hidden /><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar persona" aria-label="Buscar persona" autoComplete="off" /></label>
    {box('Pagaron y falta que elijan', 'Con su código entran a la página y eligen días y horario. También se los podés dar vos.', falta)}
    {box('Para cobrar', `Vencen en estos días o ya vencieron. El lugar se guarda ${GRACE} días después de vencido.`, urge)}
    {ok.length > 0 && (q.trim() ? box('Al día', '', ok) : <section className="nx-box"><button type="button" className="nx-rowb pg-aldia" aria-expanded={todos} onClick={() => setTodos(!todos)}><h2>Al día</h2><span>{plural(ok.length, 'socio', 'socios')}</span><ChevronDown size={20} aria-hidden /></button>{todos && <ul className="nx-list">{ok.map(row)}</ul>}</section>)}
    {box('Sin lugar guardado', 'Pasaron los días para pagar y su lugar quedó libre.', lost)}
    {!list.length && <p className="nx-empty">{q ? `No hay nadie con “${q}”.` : 'Todavía no hay nadie anotado.'}</p>}
    <CobrarMes g={g} who={pay} tipo={pay ? tipoDe(g, pay.phone) : {}} onClose={() => setPay(null)} />
    <Sheet open={!!mov} onClose={() => setMov(null)} title={mov ? `Horario de ${first(mov.name)}` : 'Horario'}>{mov && <div className="nx nx-sheet nx-panel">
      <Cuando g={g} tipo={tipoDe(g, mov.phone)} days={days} slot={slot} onChange={when} except={mov.plan?.id} />
      {err && <p className="nx-err" role="alert">{err}</p>}
      <button type="button" className="nx-cta" onClick={save}><Dentro icono={Check} flecha={false}>Guardar horario</Dentro></button>
      {mov.plan && <Sure className="nx-btn is-quiet is-wide" yes="¿Dar de baja y liberar su lugar? Sí" onYes={() => { const o = gym.leave(mov.plan!.id); setMov(null); if (o) notify(`${mov.name} dejó su lugar`, () => { if (!gym.putPlan(o)) notify('No se pudo: ese lugar ya no está libre') }) }}>Dar de baja</Sure>}
    </div>}</Sheet>
    <Codigo p={cod} onClose={() => setCod(null)} />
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
export function AjustesGym() {
  const g = useGym()
  const s = g.settings
  return <div className="nx-cols"><div>
    <section className="nx-box"><h2>Musculación</h2>
      <Num label="Personas por turno" value={s.capacity} min={1} max={60} onSave={(capacity) => gym.settings({ capacity })} />
      <Price key={`m${s.priceMonth}`} label="Precio por mes" value={s.priceMonth} onSave={(priceMonth) => gym.settings({ priceMonth })} /></section>
    <section className="nx-box"><h2>Días que abre</h2><div className="nx-chips">{WEEK_ORDER.map((d) => <button key={d} type="button" aria-pressed={s.days.includes(d)} onClick={() => { if (s.days.length === 1 && s.days.includes(d)) { notify('Tiene que abrir al menos un día'); return } const off = s.days.includes(d); gym.settings({ days: off ? s.days.filter((x) => x !== d) : [...s.days, d] }); const n = off ? heldPlans(g).filter((p) => p.days.includes(d)).length : 0; if (n) notify(`Hay ${plural(n, 'persona', 'personas')} con ese día en su horario: avisales`, () => gym.settings({ days: s.days })) }}>{WEEKDAYS[d]}</button>)}</div></section>
    <p className="nx-sub">Los horarios y precios de la profe están en Gimnasio, Profe.</p>
  </div></div>
}

/** Un feriado o un arreglo: el gimnasio no abre esos turnos. Queda acá, y no en Ajustes, porque se usa en el día. */
function CerrarTurnos({ g }: { g: Gym }) {
  const t = today(), [date, setDate] = useState(t), [slots, setSlots] = useState<string[]>([]), [reason, setReason] = useState('')
  const todos = todosSlots(g).filter((s) => SLOTS.includes(s) || seDa(g, fromIso(date).getDay(), s)), entero = todos.every((s) => slots.includes(s))
  const hit = slots.reduce((n, x) => n + takenAt(g, date, x), 0), next = g.closures.filter((c) => c.date >= t).sort((a, b) => a.date.localeCompare(b.date))
  return (
    <form className="pg-cierra" onSubmit={(e) => { e.preventDefault(); if (!slots.length || !date || date < t) return; gym.close(date, slots, reason.trim(), entero); setSlots([]); setReason(''); notify(hit ? `Turnos cerrados. Avisale a ${plural(hit, 'persona anotada', 'personas anotadas')}` : 'Turnos cerrados') }}>
      <label className="nx-f"><span>Día</span><input type="date" value={date} min={t} onChange={(e) => { if (e.target.value) { setDate(e.target.value); setSlots([]) } }} /></label>
      <div className="nx-chips"><button type="button" aria-pressed={entero} onClick={() => setSlots(entero ? [] : todos)}>Todo el día</button>{todos.map((x) => <button key={x} type="button" aria-pressed={slots.includes(x)} onClick={() => setSlots(slots.includes(x) ? slots.filter((y) => y !== x) : [...slots, x])}>{slotText(x)}{conProfe(x)}</button>)}</div>
      <label className="nx-f"><span>Motivo (lo ve la gente)</span><input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={40} placeholder="Ej: Feriado" autoComplete="off" /></label>
      {hit > 0 && <p className="nx-err">Hay {plural(hit, 'persona anotada', 'personas anotadas')} en esos turnos. No se borran: vas a tener que avisarles.</p>}
      <button type="submit" className="nx-btn is-wide" disabled={!slots.length || date < t}>Cerrar esos turnos</button>
      {next.length > 0 && <ul className="nx-list is-tight">{next.map((c) => <li key={c.id}><span><strong>{dayLabel(c.date)}{c.reason ? `, ${c.reason}` : ''}</strong><small>{c.todo || SLOTS.every((s) => c.slots.includes(s)) && c.slots.length === SLOTS.length ? 'Todo el día' : c.slots.map((s) => slotText(s) + conProfe(s)).join(', ')}</small></span><button type="button" className="nx-btn is-quiet" onClick={() => { gym.reopen(c.id); notify('Turnos abiertos de nuevo') }}>Abrir</button></li>)}</ul>}
    </form>
  )
}

/* ── La profe: sus horarios, lugares y precios (Lucas, 2/1/27) ── */
const HORAS = Array.from({ length: 35 }, (_, i) => `${String(6 + Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`)
const mas1h = (h: string) => `${String(Math.min(23, +h.slice(0, 2) + 1)).padStart(2, '0')}${h.slice(2)}`
function Profes({ g }: { g: Gym }) {
  const [edita, setEdita] = useState<Turno | null>(null)
  const nuevo = (p: Profe): Turno => { const l = g.turnos.filter((t) => t.profe === p.id).sort((a, b) => a.to.localeCompare(b.to)), u = l[l.length - 1], from = u && u.to < '22:00' ? u.to : '08:00'; return { id: uid(), profe: p.id, from, to: mas1h(from), days: u?.days ?? [1, 2, 3, 4, 5], cap: u?.cap ?? 10 } }
  return <>{g.profes.map((p) => { const l = g.turnos.filter((t) => t.profe === p.id).sort((a, b) => turnoKey(a).localeCompare(turnoKey(b))); return (
    <div key={p.id} className="nx-cols"><div>
      <section className="nx-box"><div className="nx-box-h"><div><h2>Horarios de {p.name}</h2><p className="nx-sub">Lo que cambies acá se ve en la página en el momento.</p></div>
        <button type="button" className="nx-btn is-main gh-cobrar" onClick={() => setEdita(nuevo(p))}><Plus size={18} aria-hidden /> Agregar horario</button></div>
        {l.length ? <ul className="nx-list gh-turnos">{l.map((t) => { const n = enTurno(g, t).length; return <li key={t.id}><span><strong>{slotText(turnoKey(t))}</strong><small>{daysText(t.days)}</small></span><span className="nx-tag">{plural(t.cap, 'lugar', 'lugares')}{n ? `, ${plural(n, 'alumno', 'alumnos')}` : ''}</span><div className="nx-acts"><button type="button" className="nx-btn" aria-label={`Modificar el horario de ${slotText(turnoKey(t))}`} onClick={() => setEdita(t)}>Modificar</button></div></li> })}</ul>
          : <p className="nx-empty">No tiene horarios: en la página solo aparece musculación.</p>}</section>
    </div><div>
      <section className="nx-box"><h2>Precios por mes</h2>
        <Price key={`a${p.precio3}`} label="Hasta 3 veces por semana" value={p.precio3} onSave={(precio3) => gym.profe(p.id, { precio3 })} />
        <Price key={`b${p.precio}`} label="Todos sus días" value={p.precio} onSave={(precio) => gym.profe(p.id, { precio })} /></section>
      <NombreProfe key={p.name} p={p} />
    </div></div>) })}
    <Sheet open={!!edita} onClose={() => setEdita(null)} title={edita && g.turnos.some((t) => t.id === edita.id) ? 'Modificar horario' : 'Agregar horario'}>{edita && <EditaTurno key={edita.id} g={g} t={edita} onClose={() => setEdita(null)} />}</Sheet></>
}
function NombreProfe({ p }: { p: Profe }) {
  const [v, setV] = useState(p.name), n = v.trim().replace(/\s+/g, ' ')
  return <section className="nx-box"><h2>Profe</h2><form className="nx-pricef" onSubmit={(e) => { e.preventDefault(); if (n.length > 1 && n !== p.name) { gym.profe(p.id, { name: n }); notify('Nombre guardado') } }}>
    <label className="nx-f"><span>Nombre y apellido</span><input value={v} onChange={(e) => setV(e.target.value)} maxLength={30} autoComplete="off" /></label><button type="submit" className="nx-btn is-main" disabled={n.length < 2 || n === p.name}>Guardar</button></form></section>
}
function EditaTurno({ g, t, onClose }: { g: Gym; t: Turno; onClose: () => void }) {
  const old = g.turnos.find((x) => x.id === t.id), [x, setX] = useState(t), [err, setErr] = useState('')
  const pon = (y: Partial<Turno>) => { setX({ ...x, ...y }); setErr('') }
  const van = old ? enTurno(g, old) : [], hora = !!old && turnoKey(old) !== turnoKey(x), sinDia = van.filter((p) => p.days.some((d) => !x.days.includes(d)))
  const lleno = old ? Math.max(0, ...old.days.map((d) => van.filter((p) => p.days.includes(d)).length)) : 0
  const guarda = (e: React.FormEvent) => {
    e.preventDefault()
    const mal = gym.turno({ ...x, days: [...x.days].sort() }); if (mal) { setErr(mal); return }
    onClose(); notify(old ? `Horario guardado${van.length && (hora || sinDia.length) ? '. Avisales a los alumnos' : ''}` : `Se agregó el horario de ${slotText(turnoKey(x))}`, () => { if (old ? gym.turno(old) : !gym.sacarTurno(x.id)) notify('No se pudo deshacer: ese horario ya tiene cambios') })
  }
  const opciones = (v: string) => [...new Set([...HORAS, v])].sort().map((h) => <option key={h}>{h}</option>)
  return <form className="nx nx-sheet nx-panel" onSubmit={guarda} noValidate>
    <div className="nx-row2"><label className="nx-f"><span>Empieza</span><select value={x.from} onChange={(e) => { const from = e.target.value, dura = HORAS.indexOf(x.to) - HORAS.indexOf(x.from); pon({ from, to: HORAS[HORAS.indexOf(from) + Math.max(1, dura)] ?? HORAS[HORAS.length - 1] }) }}>{opciones(x.from)}</select></label>
      <label className="nx-f"><span>Termina</span><select value={x.to} onChange={(e) => pon({ to: e.target.value })}>{opciones(x.to)}</select></label></div>
    <div className="gh-cuando"><span>Días</span><div className="nx-chips" role="group" aria-label="Días">{WEEK_ORDER.map((d) => <button key={d} type="button" aria-pressed={x.days.includes(d)} disabled={!g.settings.days.includes(d)} onClick={() => pon({ days: x.days.includes(d) ? x.days.filter((y) => y !== d) : [...x.days, d] })}>{WEEKDAYS[d]}</button>)}</div></div>
    <Num label="Lugares" value={x.cap} min={1} max={60} onSave={(cap) => pon({ cap })} />
    {van.length > 0 && (hora || sinDia.length > 0) && <p className="nx-err">{hora ? `${plural(van.length, 'alumno pasa', 'alumnos pasan')} al horario nuevo. Avisales.` : `${plural(sinDia.length, 'alumno viene', 'alumnos vienen')} alguno de los días que sacaste. Cambiales el horario en Socios.`}</p>}
    {lleno > x.cap && <p className="nx-err">Ya hay {lleno} alumnos en un mismo día. Siguen anotados, pero no entra nadie más.</p>}
    {err && <p className="nx-err" role="alert">{err}</p>}
    <button type="submit" className="nx-cta"><Dentro icono={Check} flecha={false}>Guardar horario</Dentro></button>
    {old && (van.length ? <p className="nx-sub">Para sacarlo, antes cambiales el horario a {plural(van.length, 'alumno', 'alumnos')} en Socios.</p>
      : <Sure className="nx-btn is-quiet is-wide" yes="¿Sacar este horario? Sí" onYes={() => { const o = gym.sacarTurno(t.id); if (!o) { setErr('Alguien se acaba de anotar en ese horario.'); return } onClose(); notify(`Se sacó el horario de ${slotText(turnoKey(o))}`, () => { const mal = gym.turno(o); if (mal) notify(mal) }) }}>Sacar este horario</Sure>)}
  </form>
}
