import './dar.css'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, ChevronLeft, ChevronRight, Copy, MessageCircle, Plus } from 'lucide-react'
import { COURTS, TIMES, WEEKDAYS, WEEKDAYS_LONG, WEEK_ORDER, aNombre, actions, addDays, addMinutes, firstTurnOf, fmtCode, fmtDay, freeLane, fromIso, iso, money, monthOf, normPhone, planFixed, priceOn, slotAt, slotDate, stateNow, type FixedBooking, type Payment } from '../store'
import { MoneyInput, buzz, waLink } from '../ui'
import { fmtPhone, phoneIssue, typedPhone } from '../views/Join'
import { joinUrl } from '../views/Pay'
import { Dentro } from '../nexo/Boton'
import { ISSUE, SLOTS, faltaElegir, firstDate, gym, gymNow, heldPlans, lastPass, planText, slotText, weekLeft, type Gym } from '../nexo/gym'
import { METHODS, today, type Method } from '../nexo/persist'
import { Tabs, first, plural } from '../nexo/bits'
import { plain } from '../nexo/bar'
import { huecoEn, type Estado, type Persona } from './datos'
import { link } from './Hoy'
import type { Ir, Ruta } from './ruta'

/* El mostrador: darle un turno a alguien que está en el club (Lucas, 30/12). A la izquierda se toca el lugar libre; a la derecha,
 * la persona y cómo paga. Al cobrar sale el código, igual que si lo hubiera hecho por la web. */
type Listo = { code: string; nombre: string; tel: string; que: string; lineas: string[]; msg: string; ver: Ruta }
const largo = (d: string) => `${WEEKDAYS_LONG[fromIso(d).getDay()]} ${fromIso(d).getDate()}/${fromIso(d).getMonth() + 1}`
const May = (t: string) => t[0].toUpperCase() + t.slice(1)
const y = (l: string[]) => (l.length > 1 ? `${l.slice(0, -1).join(', ')} y ${l.at(-1)}` : l[0] ?? '')
const cancha = (id: string) => COURTS.find((c) => c.id === id)!.name

export function Dar({ s, g, todas, now, r, ir }: { s: Estado; g: Gym; todas: Persona[]; now: Date; r: Required<Ruta>; ir: Ir }) {
  const que = r.sub as 'cancha' | 'fijo' | 'gimnasio', t = today(now)
  const [listo, setListo] = useState<Listo | null>(null), [err, setErr] = useState(''), [copio, setCopio] = useState('')
  const [nombre, setNombre] = useState(''), [tel, setTel] = useState(''), [paga, setPaga] = useState<Method | ''>('')
  // Lo elegido en cada solapa. De la Agenda se llega con el hueco ya tocado: fecha|cancha|hora
  const [qd, qc, qh] = r.q.split('|'), deAgenda = /^\d{4}-\d\d-\d\d$/.test(qd) && COURTS.some((c) => c.id === qc) && TIMES.includes(qh)
  const [uno, setUno] = useState(deAgenda ? { date: qd, court: qc, time: qh } : null)
  const [dia, setDia] = useState(deAgenda ? qd : t), [propio, setPropio] = useState<number | '' | null>(null)
  const [veces, setVeces] = useState<Record<number, string>>({})
  const [gd, setGd] = useState<number[]>([]), [gh, setGh] = useState('')
  const forma = useRef<HTMLFormElement>(null), titulo = useRef<HTMLHeadingElement>(null), ocupado = useRef(false)
  /* Un doble clic en Cobrar no puede caer en "Dar otro turno" y llevarse el código */
  const desdeCod = useRef(0)
  useEffect(() => { setErr('') }, [que, uno, veces, gd, gh, nombre, tel, paga])
  useEffect(() => { if (paga && que !== 'gimnasio' && paga !== 'efectivo' && paga !== 'mercadopago') setPaga('') }, [que, paga])
  useEffect(() => { if (listo) { titulo.current?.focus({ preventScroll: true }); titulo.current?.scrollIntoView({ block: 'nearest' }) } }, [listo])

  /* ── Cancha, una vez ── */
  const lun = fromIso(dia), corre = Math.floor((lun.getTime() - fromIso(t).getTime()) / 864e5 / 7), dias = Array.from({ length: 7 }, (_, i) => iso(addDays(fromIso(t), Math.max(0, corre) * 7 + i)))
  const libre = (st: Estado, x: { date: string; court: string; time: string }) => slotDate(x.date, x.time) > new Date() && !slotAt(st, x.court, x.date, x.time)
  const unoOk = uno && libre(s, uno) ? uno : null
  const precioUno = propio ?? priceOn(s.settings, unoOk?.date ?? dia)
  /* ── Cancha, todas las semanas ── */
  const fd = WEEK_ORDER.filter((d) => veces[d]), horas = Object.fromEntries(fd.map((d) => [d, veces[d]]))
  const borrador = (p: NonNullable<ReturnType<typeof planFixed>>): FixedBooking => { const { startAt, ...lane } = p; return { id: '', code: '', ...lane, weekdays: fd, time: veces[fd[0]], times: horas, group: '', players: [], createdAt: startAt ?? new Date().toISOString(), bookedAt: new Date().toISOString() } }
  const plan = fd.length ? planFixed(s, horas) : null, primera = plan ? firstTurnOf(borrador(plan), s.settings) : null
  const igual = fd.every((d) => veces[d] === veces[fd[0]]), fijoTxt = !fd.length ? '' : igual ? `${y(fd.map((d) => WEEKDAYS_LONG[d]))} a las ${veces[fd[0]]}` : y(fd.map((d) => `${WEEKDAYS_LONG[d]} a las ${veces[d]}`))
  const fechas = plan ? monthOf(borrador(plan)).slice(0, 4) : []
  /* ── Gimnasio ── */
  const numero = normPhone(tel), socioPlan = numero ? heldPlans(g).find((p) => normPhone(p.phone) === numero) : undefined, pago = numero ? lastPass(g, numero) : undefined
  const caso = que !== 'gimnasio' ? '' : socioPlan ? 'renueva' : numero && faltaElegir(g, numero) ? 'elige' : 'nuevo'
  const gOk = gd.length > 0 && !!gh, desde = gOk ? firstDate(g, gd, gh) : ''
  const tocaGim = (d: number, h: string) => {
    if (h === gh && gd.includes(d)) { const n = gd.filter((x) => x !== d); setGd(n); if (!n.length) setGh(''); return }
    // Otra hora: se llevan los días que ya estaban, si ahí también entran
    const n = WEEK_ORDER.filter((x) => x === d || gd.includes(x)); setGd(n.every((x) => weekLeft(g, x, h) > 0) ? n : [d]); setGh(h)
  }

  const precio = que === 'cancha' ? precioUno : que === 'fijo' ? (primera ? priceOn(s.settings, primera.date) : s.settings.pricePerSlot) : g.settings.priceMonth
  const conocidos = useMemo(() => { const q = plain(nombre.trim()); return q.length < 2 ? [] : todas.filter((p) => plain(p.nombre).includes(q) && !(p.nombre === nombre && (!p.tel || normPhone(p.tel) === normPhone(tel)))).slice(0, 4) }, [todas, nombre, tel])

  const falla = (m: string, campo?: string) => { setErr(m); if (campo) forma.current?.querySelector<HTMLElement>(`[name="${campo}"]`)?.focus() }
  const guardar = (e: React.FormEvent) => {
    e.preventDefault()
    if (listo || ocupado.current) return
    const n = nombre.trim().replace(/\s+/g, ' '), st = stateNow(), falta = que === 'gimnasio' ? !numero : !!tel.trim() && !numero
    if (que === 'cancha' && !unoOk) return falla(uno ? 'Ese horario se ocupó. Tocá otro libre.' : 'Tocá un horario libre en la tabla.')
    if (que === 'fijo' && !fd.length) return falla('Tocá el día y la hora en la tabla.')
    if (que === 'fijo' && (!plan || !primera)) return falla('Esa combinación de días no entra en el sorteo de canchas. Cambiá un horario.')
    if (n.length < 2) return falla('Falta el nombre.', 'nombre')
    if (falta) return falla(tel.trim() ? phoneIssue(tel) || 'Revisá el número.' : 'Falta el WhatsApp: con eso el mes queda a su nombre.', 'tel')
    if (que === 'cancha' && !precioUno) return falla('Falta el precio.')
    if (caso === 'elige' && !gOk) return falla('Ya tiene el mes pago. Tocá sus días en la tabla.')
    if (caso !== 'elige' && !paga) return falla('Elegí cómo paga.')
    const quien = { name: n, phone: numero ?? '' }
    ocupado.current = true
    try {
      if (que === 'cancha') {
        const x = unoOk!
        if (!libre(st, x)) return falla('Ese horario se acaba de ocupar. No se cobró nada. Tocá otro.')
        const v = Number(precioUno), z = actions.addSingle({ courtId: x.court, date: x.date, time: x.time, ...quien, price: v, payment: { paidAt: new Date().toISOString(), method: paga as Payment['method'], amount: v, name: n } })
        fin({ code: z.code!, nombre: n, tel: quien.phone, que: `${May(largo(x.date))}, ${x.time}`, lineas: [`${cancha(x.court)}, hasta las ${addMinutes(x.time, 90)}`, `Pagó ${money(v)}`], ver: { sec: 'agenda', q: `${x.date}|${z.id}` },
          msg: `Hola ${first(n)}, tu turno en Nexo 46 ya está pago: ${largo(x.date)} a las ${x.time}, ${cancha(x.court)}. Tu código es ${fmtCode(z.code!)}.` })
      } else if (que === 'fijo') {
        const p = planFixed(st, horas), f = p ? firstTurnOf(borrador(p), st.settings) : null
        if (!p || !f || f.date !== primera!.date || fd.some((d) => !freeLane(st, d, veces[d]))) return falla('Ese horario se acaba de ocupar. No se cobró nada. Tocá otro.')
        const { startAt, ...lane } = p, propias = Object.fromEntries(fd.filter((d) => veces[d] !== veces[fd[0]]).map((d) => [d, veces[d]]))
        const b = actions.addBooking({ ...lane, weekdays: fd, time: veces[fd[0]], ...(Object.keys(propias).length ? { times: propias } : {}), ...aNombre(quien) }, startAt, { method: paga as Payment['method'] })
        if (!b) return falla('Ese horario está cerrado en las próximas semanas. No se cobró nada.')
        const m = monthOf(b)
        fin({ code: b.code, nombre: n, tel: quien.phone, que: May(fijoTxt), lineas: [`Todas las semanas desde el ${largo(f.date)}`, `Pagó la primera fecha, ${money(priceOn(st.settings, f.date))}`, ...(m[1] ? [`La próxima, ${largo(m[1].date)}, se paga hasta ${st.settings.deadlineHours} h antes`] : [])], ver: { sec: 'agenda', sub: 'fijos', q: n },
          msg: `Hola ${first(n)}, tu turno fijo en Nexo 46 ya está: ${fijoTxt}, todas las semanas. Empezás el ${largo(f.date)} en la ${m[0]?.court ?? 'cancha que toque'}, y esa fecha ya está paga. La cancha va cambiando. Tu código es ${fmtCode(b.code)}: con eso ves tus fechas y pagás las que siguen, acá: ${joinUrl(b)}` })
      } else {
        if (caso !== 'renueva' && gOk && gd.some((d) => weekLeft(g, d, gh) < 1)) return falla(ISSUE.full)
        const p = caso === 'elige' ? pago! : gym.payMonth(quien, paga as Method, undefined, true)
        if (!p?.code) return falla('No se pudo cobrar. Revisá los datos.')
        let horario = socioPlan ? planText(socioPlan) : ''
        if (caso !== 'renueva' && gOk) {
          const j = gym.join({ ...quien, days: gd, slot: gh, by: 'club' })
          if ('issue' in j) { if (caso !== 'elige') gym.voidPay(p.id); return falla(`${ISSUE[j.issue]} No se cobró nada.`) }
          horario = planText(j.plan)
        }
        const hasta = lastPass(gymNow(), quien.phone)?.until ?? p.until
        fin({ code: p.code, nombre: n, tel: quien.phone, que: horario || 'Elige sus días con el código', ver: { sec: 'gimnasio', sub: 'socios' },
          lineas: [...(caso === 'elige' ? [] : [`Pagó el mes, ${money(p.pay.amount)}`]), horario ? `Va hasta el ${largo(hasta)}` : 'El mes empieza a correr con su primer día'],
          msg: horario ? `Hola ${first(n)}, tu mes de gimnasio en Nexo 46 ya está pago. Tu horario: ${horario.toLowerCase()}, hasta el ${largo(hasta)}. Tu código es ${fmtCode(p.code)}: con eso ves tu lugar en la página, en Gimnasio.`
            : `Hola ${first(n)}, tu mes de gimnasio en Nexo 46 ya está pago. Tu código es ${fmtCode(p.code)}. Entrá a la página, en Gimnasio, ponelo y elegí tus días y tu horario.` })
      }
    } finally { ocupado.current = false }
  }
  const fin = (x: Listo) => { desdeCod.current = Date.now(); setListo(x); setErr(''); buzz([12, 60, 18]) }
  const otro = () => { setListo(null); setNombre(''); setTel(''); setPaga(''); setUno(null); setVeces({}); setGd([]); setGh(''); setPropio(null); setCopio(''); if (r.q) ir({ sec: 'dar', sub: que }, true) }
  const copiar = async () => { try { await navigator.clipboard.writeText(fmtCode(listo!.code)); setCopio('Copiado') } catch { setCopio('No se pudo copiar') } }

  const elegido = que === 'cancha' ? (unoOk ? { a: `${May(largo(unoOk.date))}, ${unoOk.time}`, b: `${cancha(unoOk.court)}, hasta las ${addMinutes(unoOk.time, 90)}` } : null)
    : que === 'fijo' ? (fd.length ? { a: May(fijoTxt), b: !plan ? 'Esa combinación no entra en el sorteo. Cambiá un horario.' : `Empieza el ${primera ? largo(primera.date) : ''}. La cancha se sortea.` } : null)
    : caso === 'renueva' ? { a: planText(socioPlan!), b: `Ya tiene su lugar${pago ? `, pago hasta el ${largo(pago.until)}` : ''}. Le sumás un mes y sigue igual.` }
    : gOk ? { a: planText({ days: gd, slot: gh }), b: desde ? `Empieza ${desde === t ? 'hoy' : `el ${largo(desde)}`}` : '' } : null
  const medios = que === 'gimnasio' ? METHODS : METHODS.filter((m) => m.id === 'efectivo' || m.id === 'mercadopago')

  return <>
    <header className="pn-cab"><h1>Dar un turno</h1><p>Para quien está en el club o llama por teléfono</p></header>
    <Tabs items={[{ id: 'cancha', label: 'Cancha, una vez' }, { id: 'fijo', label: 'Cancha, todas las semanas' }, { id: 'gimnasio', label: 'Gimnasio' }]} value={que} onChange={(sub) => { if (listo) otro(); ir({ sec: 'dar', sub }, true) }} />
    <div className={`dt${listo ? ' is-listo' : ''}`}>
      <section className="dt-tabla" aria-label="Horarios" {...(listo ? { inert: '' } : {}) as object}>
        {que === 'cancha' && <>
          <div className="pn-dias dt-dias">
            <button type="button" className="pn-ico" disabled={corre < 1} onClick={() => setDia(iso(addDays(fromIso(dias[0]), -7)))} aria-label="Siete días antes"><ChevronLeft size={20} /></button>
            <div role="group" aria-label="Día">{dias.map((d) => <button key={d} type="button" aria-pressed={d === dia} className={d === t ? 'is-hoy' : ''} onClick={() => setDia(d)} aria-label={largo(d)}><small>{d === t ? 'Hoy' : WEEKDAYS[fromIso(d).getDay()]}</small><b>{fromIso(d).getDate()}</b></button>)}</div>
            <button type="button" className="pn-ico" onClick={() => setDia(iso(addDays(fromIso(dias[0]), 7)))} aria-label="Siete días después"><ChevronRight size={20} /></button>
          </div>
          <table className="pn-agenda dt-g"><thead><tr><th><span className="nx-sr">Horario</span></th>{COURTS.map((k) => <th key={k.id} scope="col">{k.name}</th>)}</tr></thead>
            <tbody>{TIMES.filter((h) => slotDate(dia, h) > now).map((h) => <tr key={h}><th scope="row">{h}</th>{COURTS.map((k) => { const x = huecoEn(s, k.id, dia, h, now), on = !!unoOk && unoOk.date === dia && unoOk.court === k.id && unoOk.time === h; return (
              <td key={k.id}>{x.tipo === 'libre' ? <button type="button" className="dt-si" aria-pressed={on} aria-label={`${k.name}, ${h}, libre`} onClick={() => setUno(on ? null : { date: dia, court: k.id, time: h })}>{on ? <Check size={20} aria-hidden /> : 'Libre'}</button> : <span className="dt-no">{x.quien || x.sub || 'Cerrada'}</span>}</td>) })}</tr>)}</tbody></table>
          {!TIMES.some((h) => slotDate(dia, h) > now) && <p className="nx-empty">Hoy ya no quedan horarios. Elegí otro día.</p>}
        </>}
        {que === 'fijo' && <>
          <p className="dt-ayuda">Tocá la hora en cada día que juega. La cancha se sortea y va cambiando.</p>
          <table className="dt-g dt-sem"><thead><tr><th><span className="nx-sr">Horario</span></th>{WEEK_ORDER.map((d) => <th key={d} scope="col">{WEEKDAYS[d]}</th>)}</tr></thead>
            <tbody>{TIMES.map((h) => <tr key={h}><th scope="row">{h}</th>{WEEK_ORDER.map((d) => { const on = veces[d] === h, si = on || !!freeLane(s, d, h); return (
              <td key={d}>{si ? <button type="button" className="dt-si" aria-pressed={on} aria-label={`${WEEKDAYS_LONG[d]} a las ${h}`} onClick={() => setVeces(({ [d]: _, ...o }) => (on ? o : { ...o, [d]: h }))}>{on ? <Check size={20} aria-hidden /> : <><span>Libre</span><i aria-hidden /></>}</button> : <span className="dt-no" aria-label="Completo"><i aria-hidden>Completo</i></span>}</td>) })}</tr>)}</tbody></table>
        </>}
        {que === 'gimnasio' && <>
          <p className="dt-ayuda">{caso === 'renueva' ? 'Esta persona ya tiene su lugar. Para cambiarle el horario, andá a Gimnasio, Socios.' : 'Lugares libres en cada turno. Tocá los días que viene, o dejalo sin marcar y los elige con su código.'}</p>
          <table className="dt-g dt-sem"><thead><tr><th><span className="nx-sr">Horario</span></th>{WEEK_ORDER.map((d) => <th key={d} scope="col">{WEEKDAYS[d]}</th>)}</tr></thead>
            <tbody>{SLOTS.map((h) => <tr key={h}><th scope="row">{slotText(h)}</th>{WEEK_ORDER.map((d) => { const abre = g.settings.days.includes(d), n = abre ? weekLeft(g, d, h) : 0, on = caso !== 'renueva' && gh === h && gd.includes(d); return (
              <td key={d}>{n > 0 ? <button type="button" className="dt-si" disabled={caso === 'renueva'} aria-pressed={on} aria-label={`${WEEKDAYS_LONG[d]} de ${slotText(h)}, ${plural(n, 'lugar', 'lugares')}`} onClick={() => tocaGim(d, h)}>{on ? <Check size={20} aria-hidden /> : <b>{n}</b>}</button> : <span className="dt-no" aria-label={abre ? 'Completo' : 'No abre'}><i aria-hidden>{abre ? 'Completo' : 'Cerrado'}</i></span>}</td>) })}</tr>)}</tbody></table>
        </>}
      </section>

      {listo ? <section className="dt-lado dt-cod" aria-labelledby="dt-cod" onClickCapture={(e) => { if (Date.now() - desdeCod.current < 600) { e.preventDefault(); e.stopPropagation() } }}>
        <h2 id="dt-cod" ref={titulo} tabIndex={-1}>El código de {first(listo.nombre)}</h2>
        <p className="dt-codigo">{fmtCode(listo.code)}</p>
        <h3>{listo.que}</h3>
        <ul>{listo.lineas.map((l) => <li key={l}>{l}</li>)}</ul>
        {listo.tel ? <a className="nx-btn is-main is-wide" target="_blank" rel="noreferrer" href={waLink(listo.tel, listo.msg)}><MessageCircle size={18} aria-hidden /> Mandárselo por WhatsApp</a> : <p className="dt-nota">Sin WhatsApp: dictale el código o anotáselo en un papel.</p>}
        <div className="dt-dos"><button type="button" className="nx-btn" onClick={copiar}><Copy size={18} aria-hidden /> <span aria-live="polite">{copio || 'Copiar código'}</span></button><a className="nx-btn" {...link(ir, listo.ver)}>Ver dónde quedó</a></div>
        <button type="button" className="nx-cta" onClick={otro}><Dentro icono={Plus} flecha={false}>Dar otro turno</Dentro></button>
      </section> : <form className="dt-lado" ref={forma} onSubmit={guardar} noValidate>
        <div className={`dt-elegido${elegido ? ' on' : ''}`} aria-live="polite"><strong>{elegido?.a ?? (que === 'gimnasio' ? 'Elige después' : 'Tocá un horario libre')}</strong><small>{elegido?.b ?? (que === 'gimnasio' ? 'Se lleva el código y marca sus días en la página' : que === 'fijo' ? 'Uno o varios días por semana' : 'Una hora y media de juego')}</small>
          {que === 'fijo' && fechas.length > 0 && <ol>{fechas.map((f) => <li key={f.date}><b>{fmtDay(f.date).replace(/^\S+ /, '')}</b>{f.court}</li>)}</ol>}</div>
        <label className="nx-f"><span>Nombre y apellido</span><input name="nombre" value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={30} autoComplete="off" autoCapitalize="words" spellCheck={false} /></label>
        {conocidos.length > 0 && <div className="nx-chips" role="group" aria-label="Ya están cargados">{conocidos.map((p) => <button key={p.key} type="button" onClick={() => { setNombre(p.nombre); setTel(p.tel ? fmtPhone(p.tel) : '') }}>{p.nombre}{p.tel && <small> {p.tel.replace(/\D/g, '').slice(-4)}</small>}</button>)}</div>}
        <label className="nx-f"><span>WhatsApp{que === 'gimnasio' ? '' : ' (opcional)'}</span><input name="tel" type="tel" inputMode="tel" value={tel} onChange={(e) => setTel(typedPhone(e))} maxLength={24} autoComplete="off" placeholder="Con código de área" /></label>
        {que === 'cancha' && <label className="nx-f"><span>Precio</span><MoneyInput value={precioUno} onChange={setPropio} /></label>}
        {caso === 'elige' ? <p className="dt-nota">Ya tiene el mes pago. Le guardás el horario sin cobrarle de nuevo.</p>
          : <div className="gh-cuando"><span id="dt-paga">¿Cómo paga?</span><div className="nx-chips" role="group" aria-labelledby="dt-paga">{medios.map((m) => <button key={m.id} type="button" aria-pressed={paga === m.id} onClick={() => setPaga(m.id)}>{m.name}</button>)}</div></div>}
        {err && <p className="nx-err" role="alert">{err}</p>}
        <button type="submit" className="nx-cta"><Dentro icono={Check} flecha={false}>{caso === 'elige' ? 'Guardar horario' : `Cobrar ${money(Number(precio) || 0)}`}</Dentro></button>
        <p className="dt-nota">{que === 'fijo' ? 'Paga la primera fecha. Al cobrar sale su código.' : caso === 'renueva' || caso === 'elige' ? 'Conserva su mismo código.' : 'Al cobrar sale su código.'}</p>
      </form>}
    </div>
  </>
}
