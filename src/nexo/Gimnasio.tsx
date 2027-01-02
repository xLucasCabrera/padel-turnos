import { useEffect, useRef, useState } from 'react'
import { Pasos } from './Pasos'
import { ArrowRight, CalendarPlus } from 'lucide-react'
import cabeza from '../assets/gym-cabeza.webp'
import tarde from '../assets/gym-tarde.webp'
import noche from '../assets/gym-noche.webp'
import { WEEKDAYS, WEEKDAYS_LONG, WEEK_ORDER, addDays, fmtCode, fmtDay, fromIso, iso, money } from '../store'
import { Sheet, buzz } from '../ui'
import { Barra } from '../views/horario'
import '../views/clases.css'
import { GRACE, ISSUE, VECES, cap1, capDe, conProfe, diasDe, precioTipo, profeDe, profesCon, seDa, slotEnd, slotsDe, tipoDe, tipos, type Tipo, closedFor, daysText, firstDate, gym, heldUntil, holds, lastPass, myMes, myPlans, rememberMes, rememberPlan, roomFor, slotStart, slotText, useGym, weekLeft, type Gym, type Pass, type Plan } from './gym'
import { today, useNow } from './persist'
import { Notes, Sure, dayLabel, notify } from './bits'
import { Cierre } from './Cierre'
import { Corte } from './Boton'
import { GymMes, seRenueva, type Entrada } from './GymMes'
import './gimnasio.css'

/** El horario como evento que se repite todas las semanas en el calendario del celular. */
function calendar(p: Plan) {
  const z = (d: Date) => d.toISOString().replace(/[-:]|\.\d{3}/g, '')
  const a = slotStart(p.first, p.slot), b = slotStart(p.first, slotEnd(p.slot))
  // En hora local, sin zona: así el día de la semana no se corre
  const l = (d: Date) => `${iso(d).replace(/-/g, '')}T${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}00`
  const by = p.days.map((d) => ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'][d]).join(',')
  const url = URL.createObjectURL(new Blob([['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Nexo 46//Gimnasio//ES', 'BEGIN:VEVENT', `UID:${p.id}@nexo46`, `DTSTAMP:${z(new Date())}`, `DTSTART:${l(a)}`, `DTEND:${l(b)}`, `RRULE:FREQ=WEEKLY;BYDAY=${by}`, `SUMMARY:Gimnasio${conProfe(p.slot)} en Nexo 46`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n')], { type: 'text/calendar' }))
  const e = document.createElement('a'); e.href = url; e.download = 'gimnasio-nexo46.ics'; e.click(); setTimeout(() => URL.revokeObjectURL(url), 2000)
}
const dia = (d: string) => `${WEEKDAYS_LONG[fromIso(d).getDay()]} ${fromIso(d).getDate()}/${fromIso(d).getMonth() + 1}`


/** Los días en corto, para el tamaño gigante: "Lunes", "Mar y Jue", "Lun Mié Vie", "Lunes a viernes", "Todos los días". */
function cortos(days: number[]) {
  const l = WEEK_ORDER.filter((d) => days.includes(d)), largo = cap1(daysText(l))
  return l.length === 1 || !/,| y /.test(largo) ? largo : l.map((d) => WEEKDAYS[d]).join(l.length === 2 ? ' y ' : ' ')
}
/** Después de guardar o cambiar, se ve el lugar ya guardado. */
const verMio = () => window.setTimeout(() => document.querySelector('.gy-mio')?.scrollIntoView({ block: 'center' }), 60)
const suave = () => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth')

/** El lugar que ya tiene esta persona, con lo que falta pagar y cómo cambiarlo. */
function Mio({ g, p, t, onEdit, onPagar }: { g: Gym; p: Plan; t: string; onEdit: () => void; onPagar: () => void }) {
  const pass = lastPass(g, p.phone), held = holds(g, p, t), paid = !!pass && pass.until >= t
  const shut = Array.from({ length: 7 }, (_, i) => iso(addDays(fromIso(t), i))).find((d) => p.days.includes(fromIso(d).getDay()) && seDa(g, fromIso(d).getDay(), p.slot) && closedFor(g, d, p.slot))
  const leave = () => { const old = gym.leave(p.id); if (old) notify('Listo, liberaste tu lugar', () => { if (!gym.putPlan(old)) notify('No se pudo: ese lugar ya no está libre') }) }
  return (
    <li className={held ? '' : 'is-out'}>
      <strong><span>{cortos(p.days)}</span> <em>{slotText(p.slot)}</em></strong>
      {conProfe(p.slot) && <p className="gy-con">Con la profe {profeDe(g, p.slot)?.name}</p>}
      <p>{!held ? 'El mes se venció y tu lugar quedó libre. Pagá uno nuevo: si tu horario sigue con lugar, lo recuperás.' : paid ? `${p.name}, mes pago hasta el ${dia(pass.until)}.` : `${p.name}, tu mes ${pass ? `se venció el ${dia(pass.until)}` : 'está sin pagar'}. Te guardamos el lugar hasta el ${dia(heldUntil(g, p))}.`}{held && pass?.code ? ` Tu código es ${fmtCode(pass.code)}.` : ''}</p>
      {held && shut && <p className="gy-cierra">El {dia(shut)} no abrimos en tu horario: {closedFor(g, shut, p.slot)}</p>}
      <div className="gy-acciones">
        {seRenueva(pass, t) && <button type="button" onClick={onPagar}>{held && pass ? 'Renovar el mes' : 'Pagar el mes'}</button>}
        {held && <button type="button" onClick={onEdit}>Cambiar horario</button>}
        {!paid && <Sure className="gy-dejar" yes={held ? '¿Dejar el lugar? Sí' : '¿Sacarlo? Sí'} onYes={leave}>{held ? 'Dejar mi lugar' : 'Sacar'}</Sure>}
      </div>
    </li>
  )
}

/** Días y horario en grande, sobre papel claro. Igual en la pantalla y en la hoja. */
const Elegido = ({ days, slot }: { days: number[]; slot: string | null }) => {
  const d = cortos(days)
  return (
    <p className={`gy-elegido${d.length > 15 ? ' is-largo' : ''}`}>
      <b key={d} className={d ? '' : 'falta'}>{d || 'Tus días'}</b>
      <em key={slot} className={slot ? '' : 'falta'}>{slot ? slotText(slot) : 'y tu horario'}</em>
    </p>
  )
}

export default function Gimnasio() {
  const g = useGym(), now = useNow(), t = today(now)
  const [days, setDays] = useState<number[]>([])
  const [slot, setSlot] = useState<string | null>(null)
  const [ficha, setFicha] = useState(false)
  const [edit, setEdit] = useState<Plan | null>(null)
  const [done, setDone] = useState<Plan | null>(null)
  const okAt = useRef(0) // doble toque en Registrar: el segundo no cae en Listo
  const [err, setErr] = useState('')
  const [entra, setEntra] = useState<Entrada | null>(null), [quien, setQuien] = useState<{ name: string; phone: string } | undefined>()
  const [, otra] = useState(0) // recordar el mes en este celular no cambia el gimnasio: se vuelve a dibujar
  const caja = useRef<HTMLElement>(null)
  const mine = myPlans(g), profes = profesCon(g), mes = myMes(g) // pagó y le falta elegir
  /* Musculación o con la profe. Con el mes pago, o cambiando el horario, queda lo que se pagó */
  const [modo, setModo] = useState(''), fijo = edit ? tipoDe(g, edit.phone) : mes ? tipoDe(g, mes.phone) : null
  const con = fijo ? fijo.profe ?? '' : profes.some((p) => p.id === modo) ? modo : '', profe = profes.find((p) => p.id === con)
  const dias = diasDe(g, { profe: con || undefined }), horarios = slotsDe(g, { profe: con || undefined }), open = days.filter((d) => dias.includes(d))
  const tipo: Tipo = fijo ?? (con ? { profe: con, ...(open.length > VECES ? {} : { hasta: VECES }) } : {})
  const precio = money(precioTipo(g, tipo)), tope = fijo?.hasta
  const same = !!edit && edit.slot === slot && open.length === edit.days.length && open.every((d) => edit.days.includes(d))
  const hay = !!slot && open.length > 0 && roomFor(g, open, slot, edit?.id) > 0
  const first = hay ? firstDate(g, open, slot, now) : null
  // En el celular, la franja recién elegida no queda debajo de la barra Continuar
  useEffect(() => {
    if (!hay) return
    const id = window.setTimeout(() => document.querySelector('.gy-luz[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest', behavior: suave() }), 320)
    return () => clearTimeout(id)
  }, [hay, slot])

  const irA = (q: string) => window.setTimeout(() => document.querySelector(q)?.scrollIntoView({ behavior: suave(), block: 'start' }), 60)
  const pagar = (p?: Plan) => { setQuien(p && { name: p.name, phone: p.phone }); setEntra('pagar') }
  const listo = (p: Pass, plan?: Plan) => {
    setEntra(null)
    if (plan) { rememberPlan(plan.id); otra((n) => n + 1); limpiar(); notify(entra === 'codigo' ? `Hola ${p.name.split(' ')[0]}, este es tu lugar` : `Listo, tu mes está pago hasta el ${dia(p.until)}`); verMio(); return }
    rememberMes(p.phone); otra((n) => n + 1)
    // Si ya había marcado sus días mirando los cupos, solo le queda confirmarlos
    if (hay && first && !edit) { setDone(null); setErr(''); window.setTimeout(() => setFicha(true), 450) } else irA('.gy-listo')
  }
  const seguir = () => { setDone(null); setErr(''); if (edit || mes) setFicha(true); else pagar() }
  const limpiar = () => { setDays([]); setSlot(null); setEdit(null) }
  const elegir = (m: string) => { if (m === con) return; setModo(m); setSlot(null); setDays(days.filter((d) => diasDe(g, { profe: m || undefined }).includes(d))) }
  const change = (p: Plan) => { setEdit(p); setDays(p.days); setSlot(p.slot); caja.current?.scrollIntoView({ behavior: suave(), block: 'start' }) }
  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!slot || done || !ficha) return
    if (edit) {
      const bad = gym.move(edit.id, open, slot); if (bad) { setErr(ISSUE[bad]); return }
      setFicha(false); limpiar(); notify('Listo, cambiaste tu horario', () => { if (!gym.putPlan(edit)) notify('No se pudo: tu lugar anterior ya no está libre') }); buzz(12); verMio(); return
    }
    if (!mes) return
    const r = gym.join({ days: open, slot, name: mes.name, phone: mes.phone, by: 'web' })
    if ('issue' in r) { setErr(ISSUE[r.issue]); return }
    rememberPlan(r.plan.id); okAt.current = Date.now(); setDone(r.plan); setErr(''); buzz([12, 40, 12])
  }
  const close = () => { setFicha(false); if (done) { limpiar(); verMio() } }

  return (
    <div className="nx el gy">
      <header className="view-head el-cabeza">
        <img src={cabeza} alt="" width={1280} height={960} decoding="async" />
        <div className="el-ancho">
          <h1>Gimnasio</h1>
          <p className="gy-que"><b>Tu lugar, todo el mes.</b> Musculación por tu cuenta{profes.length > 0 && <> o entrenamiento con {profes.length === 1 ? 'la profe ' : ''}{profes.map((p) => p.name).join(' o ')}</>}. Pagás el mes, elegís tus días y venís siempre a la misma hora.</p>
          {!mes && !mine.length && <div className="gy-entrar">
            <button type="button" className="nx-ir" onClick={() => pagar()}><Corte>Pagar el mes</Corte></button>
            <button type="button" className="gy-tengo" onClick={() => setEntra('codigo')}>Tengo un código del local</button>
          </div>}
        </div>
      </header>

      {mine.length > 0 && <section className="gy-mio" aria-label="Tu lugar"><h2>Tu lugar</h2><ul>{mine.map((p) => <Mio key={p.id} g={g} p={p} t={t} onEdit={() => change(p)} onPagar={() => pagar(p)} />)}</ul>
        {!mes && <p className="gy-otra"><span>¿Es para otra persona?</span> <button type="button" onClick={() => pagar()}>Pagar un mes</button> <button type="button" onClick={() => setEntra('codigo')}>Tengo un código</button></p>}</section>}

      {mes && <section className="gy-mio gy-listo" role="status"><h2>Mes pago</h2><strong><span>Elegí tus días</span></strong>
        <p>{mes.name}, ya tenés tu mes de gimnasio. {mes.nuevo ? 'Empieza a correr con tu primer día.' : `Va hasta el ${dia(mes.until)}.`}{mes.code && <> Tu código es <b>{fmtCode(mes.code)}</b>: con eso entrás desde cualquier celular.</>}</p></section>}

      <Pasos pasos={[
        ['Pagás el mes', 'Acá o en el local, donde te dan un código.'],
        ['Elegís días y horario', 'Quedan registrados en el momento.'],
        ['Es tuyo todo el mes', `Al vencer tenés ${GRACE} días para renovar y no perder el lugar.`],
      ]} />

      <section className="el-semana gy-semana" ref={caja} aria-label="Elegí tus días y tu horario">
        {edit && <p className="gy-edit"><span>Estás cambiando tu horario.</span><button type="button" onClick={limpiar}>Dejarlo como estaba</button></p>}
        {profes.length > 0 && !fijo && <div className="gy-modos" role="group" aria-label="Cómo querés entrenar">
          {[{ id: '', name: 'Musculación' }, ...profes.map((p) => ({ id: p.id, name: `Con ${p.name.split(' ')[0]}` }))].map((m) => <button key={m.id} type="button" aria-pressed={con === m.id} onClick={() => elegir(m.id)}>{m.name}</button>)}</div>}
        <div className="gy-plan">{fijo && <strong>{profe ? `Con ${profe.name}` : 'Musculación'}</strong>}
          <p>{profe ? `Entrenamiento personalizado con ${profe.name}, en grupos chicos.` : `Por tu cuenta, en turnos de dos horas. Hasta ${g.settings.capacity} personas por turno.`}</p>
          {!fijo && <ul>{tipos(g).filter((x) => (x.profe ?? '') === con).map((x) => <li key={x.hasta ?? 0} className={profe && open.length > 0 && x.hasta === tipo.hasta ? 'is-on' : ''}><b>{money(precioTipo(g, x))}</b><span>{x.profe ? x.hasta ? `por mes, ${x.hasta} veces por semana` : `por mes, ${/ a /.test(daysText(dias)) ? 'de ' : ''}${daysText(dias)}` : `por mes, los días que quieras${dias.length < 7 ? `, ${/ a /.test(daysText(dias)) ? 'de ' : ''}${daysText(dias)}` : ''}`}</span></li>)}</ul>}
          {tope && <p>Tu mes es de {tope} veces por semana.</p>}</div>
        <h2 className="gy-pide">¿Qué días venís?</h2>
        <div className="el-dias" role="group" aria-label="Días de la semana, podés elegir varios">
          {WEEK_ORDER.map((d) => {
            const on = open.includes(d), no = !dias.includes(d), lleno = !no && !on && !!slot && weekLeft(g, d, slot, edit?.id) < 1
            return <button key={d} type="button" className="el-dia" aria-pressed={on} disabled={no || lleno || (!on && !!tope && open.length >= tope)} aria-label={`${WEEKDAYS_LONG[d]}${no ? (con ? ', no se da' : ', no abre') : lleno ? `, completo de ${slotText(slot!)}` : ''}`}
              onClick={() => setDays(on ? open.filter((x) => x !== d) : [...open, d])}><b>{WEEKDAYS[d]}</b>{lleno && <span>lleno</span>}</button>
          })}
        </div>
        <p className="gy-dice" aria-live="polite">{!open.length ? 'Lo que queda en cada horario, según el día. Tocá tus días y ves los lugares para vos.'
          : same ? <>Este es el que ya tenés. Cambiá los días o el horario.</>
          : hay && first ? <><b>{cap1(daysText(open))}, de {slotText(slot!)}{conProfe(slot!)}.</b> {edit ? 'Vale desde' : 'Empezás'} {first === t ? 'hoy' : `el ${dia(first)}`}.{profe && !fijo ? ` Son ${precio} por mes.` : ''}</>
          : hay ? 'Ese horario no tiene fechas abiertas por ahora. Elegí otro.'
          : <>Lugares libres para venir <b>{open.length === 7 || daysText(open).includes(' a ') ? '' : 'los '}{open.length > 3 && daysText(open).includes(' a ') ? `de ${daysText(open)}` : daysText(open)}</b>.</>}</p>
        {/* Cada horario es una franja: lo iluminado son los lugares libres (elegido por Lucas, 30/12) */}
        <div className="gy-luces" role="group" aria-label="Horarios">
          <img src={noche} alt="" width={1100} height={670} decoding="async" />
          {horarios.map((s, k) => {
            const quedan = open.length ? [roomFor(g, open, s, edit?.id)] : dias.filter((d) => seDa(g, d, s)).map((d) => weekLeft(g, d, s, edit?.id))
            const left = Math.max(0, ...quedan), hasta = !open.length && Math.min(...quedan) !== left, on = left > 0 && slot === s
            const llenos = open.filter((d) => weekLeft(g, d, s, edit?.id) < 1)
            const cara = <><b>{slotText(s)}</b><span>{left < 1 ? <small>{llenos.length === 1 && open.length > 1 ? `${WEEKDAYS_LONG[llenos[0]]} ${seDa(g, llenos[0], s) ? 'lleno' : 'no se da'}` : 'completo'}</small>
              : <><em>{left}</em><small>{left === 1 ? 'lugar' : 'lugares'}</small></>}</span></>
            return (
              <button type="button" key={s} className="gy-luz" disabled={left < 1} aria-pressed={on} style={{ '--i': k, '--f': Math.min(1, left / capDe(g, s)) } as React.CSSProperties}
                aria-label={`De ${slotText(s)}, ${left < 1 ? `completo${llenos.length && open.length > 1 ? ` ${llenos.length === 1 ? 'el' : 'los'} ${daysText(llenos)}` : ''}` : `${hasta ? 'hasta ' : ''}${left} ${left === 1 ? 'lugar libre' : 'lugares libres'}`}`}
                onClick={() => setSlot(slot === s ? null : s)}>
                <span className="gy-cara">{cara}</span>{left > 0 && <span className="gy-cara es-luz" aria-hidden>{cara}</span>}{on && <i aria-hidden />}
              </button>
            )
          })}
        </div>
      </section>

      <Barra ready={hay && !!first && !same && !ficha && !entra} title={hay ? `${cortos(open)}, ${slotText(slot!).replace(/ /g, '\u00a0')}` : ''} detalle={hay && !edit && !mes ? `Primero se paga el mes, ${precio}` : hay ? (n => n === 1 ? 'Queda 1 lugar' : `Quedan ${n} lugares`)(roomFor(g, open, slot!, edit?.id)) : ''} onGo={seguir} />

      <GymMes modo={entra} otra={mine.length > 0} quien={quien} tipo={quien ? tipoDe(g, quien.phone) : tipo} elegido={hay && !quien ? `${cortos(open)}, ${slotText(slot!)}${conProfe(slot!)}` : undefined} setModo={(m) => { setQuien(undefined); setEntra(m) }} onClose={() => setEntra(null)} onListo={listo} />

      <Sheet open={ficha} onClose={close} title={done ? 'Tus días están registrados' : edit ? 'Cambiar mi horario' : 'Registrar mis días'} className="clh gy-ficha" footer={!done
        ? <button type="submit" form="gy-anotar" className="clh-ir"><b>{edit ? 'Cambiar horario' : 'Registrar'}</b><i aria-hidden><ArrowRight size={28} /></i></button>
        : <div onClickCapture={(e) => { if (Date.now() - okAt.current < 450) { e.preventDefault(); e.stopPropagation() } }}>
            <button type="button" className="clh-ir" onClick={() => calendar(done)}><b>A mi calendario</b><i aria-hidden><CalendarPlus size={28} /></i></button>
            <button type="button" className="clh-otro" onClick={close}><span>Listo</span></button>
          </div>}>
        <div className="gy-tarjeta" role={done ? 'status' : undefined}>
          <img src={tarde} alt="" />
          <Elegido days={done?.days ?? open} slot={done?.slot ?? slot} />
          <p>{conProfe(done?.slot ?? slot ?? '') && <>Con {profeDe(g, done?.slot ?? slot!)?.name}. </>}{done ? <>{done.name}, te esperamos {dayLabel(done.first) === fmtDay(done.first) ? `el ${dia(done.first)}` : dayLabel(done.first).toLowerCase()}.</> : first ? <>{edit ? 'Vale desde' : 'Empezás'} {first === t ? 'hoy' : `el ${dia(first)}`}.</> : null}</p>
        </div>
        {!done && (
          <form id="gy-anotar" onSubmit={submit} noValidate>
            {(err || !hay) && <p className="gy-err" role="alert">{err || ISSUE.full}</p>}
            <p className="gy-pago">{edit ? 'Tu lugar de antes queda libre para otra persona.' : `A nombre de ${mes?.name ?? ''}, con el mes pago. El lugar es tuyo todas las semanas.`}</p>
          </form>
        )}
        {done && <p className="gy-pago">Tu mes está pago{(p => p ? ` hasta el ${dia(p.until)}` : '')(lastPass(g, done.phone))}. Si algún día no podés venir, avisá en la recepción.</p>}
      </Sheet>
      <Cierre en="gimnasio" />
      <Notes />
    </div>
  )
}
