import {
  ymOf, CLASSES, CLASS_MIN, COURTS, TIMES, actions, addDays, addMinutes, allOccurrencesInWeek, blockAt, blockHits, blockText, cashOut, fechaResuelta, classAt, classById, classKey, classPriceOn, courtOn, creditsOf, debtsOf, fmtDay, fromIso,
  goneBookings, iso, missingParts, money, monthName, normPhone, oweOn, owedOf, paymentGroups, scheduleText, slotDate, slotLive, startOfWeek, stateNow, timeOn, titular, trackPays, turnLimit, turnStatus, voidPays,
  type Block, type ClassSlot, type Debt, type FixedBooking, type Owed, type PayRef, type Single,
} from '../store'
import { CAJA_CERRADA, YA_CONTADO, cajaCerrada } from '../undo'
import { joinUrl } from '../views/Pay'
import { bar, live, openCaja, sum, waiting, type Bar } from '../nexo/bar'
import { conProfe, precioTipo, slotStart, tipoDe, tipoVisita, gym, gymDebts, heldUntil, people, phoneKey, planText, slotText, type Gym, type Person as Socio } from '../nexo/gym'
import { makeStore, today, type Base, type Method } from '../nexo/persist'
import type { Ruta } from './ruta'

export type Estado = ReturnType<typeof stateNow>
export const LUGARES = ['Canchas', 'Gimnasio', 'Confitería']
/** Los textos guardados de antes decían "suelto": en el panel siempre es turno único. */
export const sueltoNo = (t: string) => t.replaceAll(' · ', ', ').replace('Turno suelto', 'Turno único').replace('turno suelto', 'turno único')
export const primero = (n: string) => n.trim().split(/\s+/)[0]
const cancha = (id: string) => COURTS.find((c) => c.id === id)?.name ?? ''
const horaDe = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
const dia = (d: string) => { const t = today(); return d === t ? 'hoy' : d === iso(addDays(fromIso(t), 1)) ? 'mañana' : d === iso(addDays(fromIso(t), -1)) ? 'ayer' : `el ${fmtDay(d).toLowerCase()}` }

/* ───────── Lo propio del panel: quién atiende y los cierres de mes ───────── */
export type Club = Base & {
  yo: string
  /** Tareas dejadas para después: hasta cuándo no se muestran. */
  luego: Record<string, string>
  /** Cuándo se abrió el WhatsApp de cada tarea. No la cierra: se cierra cuando está resuelta. */
  avisos: Record<string, string>
  explica: Record<string, { texto: string; quien: string; at: string }>
  meses: Record<string, { at: string; quien: string; total: number }>
}
/** Los nombres son de ejemplo hasta saber quiénes lo van a usar. */
export const EQUIPO = ['Dueña', 'Recepción', 'Barra']
const store = makeStore<Club>('nexo46-panel-v1', () => ({ day: today(), yo: EQUIPO[0], luego: {}, avisos: {}, explica: {}, meses: {} }),
  (c) => [c.luego, c.avisos, c.explica, c.meses].every((x) => x && typeof x === 'object') && typeof c.yo === 'string')
export const useClub = store.use
const stateClub = () => store.fresh()
const sin = <T,>(r: Record<string, T>, k: string) => { const { [k]: _, ...rest } = r; return rest }
export const club = {
  soy(yo: string) { store.set({ ...store.fresh(), yo }) },
  luego(k: string, hasta: string) { const c = store.fresh(); store.set({ ...c, luego: hasta ? { ...c.luego, [k]: hasta } : sin(c.luego, k) }) },
  aviso(k: string) { const c = store.fresh(); store.set({ ...c, avisos: { ...c.avisos, [k]: new Date().toISOString() } }) },
  explica(k: string, texto: string) { const c = store.fresh(); store.set({ ...c, explica: texto ? { ...c.explica, [k]: { texto, quien: c.yo, at: new Date().toISOString() } } : sin(c.explica, k) }) },
  mes(ym: string, total: number | null) { const c = store.fresh(); store.set({ ...c, meses: total === null ? sin(c.meses, ym) : { ...c.meses, [ym]: { at: new Date().toISOString(), quien: c.yo, total } } }) },
  reset: store.reset,
}

/* ───────── Cobrar: cada cosa que alguien debe, con cómo se paga y cómo se deshace ───────── */
export type Item = { k: string; que: string; monto: number; medios: Method[]; /** Cobra y devuelve cómo deshacerlo, o por qué no se pudo. */ hacer: (m: Method) => (() => string | void) | string }
export type Cobro = { nombre: string; items: Item[] }
const DOS: Method[] = ['efectivo', 'mercadopago'], TODOS: Method[] = ['efectivo', 'mercadopago', 'tarjeta', 'transferencia']
const enCancha = (run: (m: 'efectivo' | 'mercadopago') => void) => (m: Method) => {
  if (m === 'efectivo' && cajaCerrada()) return CAJA_CERRADA
  const refs = trackPays(() => run(m === 'efectivo' ? 'efectivo' : 'mercadopago'))
  return refs.length ? () => (m === 'efectivo' && cajaCerrada() ? YA_CONTADO : void voidPays(refs)) : 'Eso ya estaba cobrado.'
}
const itemsDe = (s: Estado, d: Debt): Item[] => {
  if (d.kind === 'suelto') return [{ k: d.id, que: `Turno único del ${fmtDay(d.dates[0]).toLowerCase()}`, monto: d.amount, medios: DOS, hacer: enCancha((m) => actions.paySingle(d.singleId!, m)) }]
  if (d.kind === 'clase') {
    // La lista de anotados puede cambiar con la hoja abierta: se busca a la persona de nuevo al cobrar
    const [, , i] = d.id.split('|'), at = s.signups[d.classKey!]?.[+i]?.at
    return [{ k: d.id, que: `${d.group} del ${fmtDay(d.dates[0]).toLowerCase()}`, monto: d.amount, medios: DOS, hacer: enCancha((m) => { const n = (stateNow().signups[d.classKey!] ?? []).findIndex((p) => p.at === at && p.name === d.name); if (n >= 0) actions.payClass(d.classKey!, n, m) }) }]
  }
  const b = s.bookings.find((x) => x.id === d.bookingId)!
  return d.dates.map((f) => ({ k: `${d.id}|${f}`, que: `${d.group}, ${fmtDay(f).toLowerCase()} ${timeOn(b, f)}`, monto: oweOn(s, b, f), medios: DOS, hacer: enCancha((m) => actions.payTurn(d.bookingId!, f, m, d.name)) }))
}
const mesDe = (g: Gym, who: { phone: string; slot?: string }) => precioTipo(g, who.slot ? tipoVisita(g, { phone: who.phone, slot: who.slot }) : tipoDe(g, who.phone))
const itemMes = (g: Gym, who: { name: string; phone: string; visit?: string; slot?: string }): Item => ({
  k: `mes|${phoneKey(who.phone) || who.visit}`, que: 'Un mes de gimnasio', monto: mesDe(g, who), medios: TODOS,
  hacer: (m) => {
    if (m === 'efectivo' && cajaCerrada()) return CAJA_CERRADA
    if (!phoneKey(who.phone)) return 'Falta su WhatsApp. Cobrale desde Gimnasio, Turnos.'
    const p = gym.payMonth(who, m); return p ? () => (m === 'efectivo' && cajaCerrada() ? YA_CONTADO : void gym.voidPay(p.id)) : 'Perdió su lugar y el horario se llenó. Dale otro horario en Gimnasio, Socios.'
  },
})

/* ───────── La lista de tareas: una sola para todo el club ───────── */
export type Tarea = {
  k: string; lugar: 0 | 1 | 2
  /** 0 no espera, 1 es para hoy, 2 es para estos días */
  nivel: 0 | 1 | 2; orden: number
  que: string; det: string; monto?: number
  nombre?: string; tel?: string; msg?: string
  hacer?: { texto: string; run: () => (() => void) | void }
  cobrar?: Cobro; devolver?: Owed; explicar?: true
  ver?: Ruta; verTexto?: string
  busca?: string
}
/** Hay que cobrarle el mes: vence en 3 días o menos, venció con el lugar guardado o recién se anotó. */
const mesPorCobrar = (p: Socio, t: string) => p.held && (!p.pass || p.pass.until <= iso(addDays(fromIso(t), 3)))
export const difs = (s: Estado, b: Bar) => [
  ...s.closes.filter((c) => c.counted !== c.expected).map((c) => ({ k: `cc|${c.date}|${c.closedAt}`, lugar: 0 as const, fecha: c.date, d: c.counted - c.expected, nota: s.cash?.[c.date]?.note })),
  ...b.cajas.filter((c) => c.closed && c.counted !== c.expected).map((c) => ({ k: `cb|${c.id}|${c.closed}`, lugar: 2 as const, fecha: iso(new Date(c.at)), d: (c.counted ?? 0) - (c.expected ?? 0), nota: c.note })),
]
export function tareasDe(s: Estado, g: Gym, b: Bar, c: Club, now: Date): Tarea[] {
  const t = today(now), out: Tarea[] = [], ms = (d: Date | string) => +new Date(d)
  // Confitería: pedidos ya pagados que esperan
  for (const o of waiting(b)) {
    const nuevo = o.state === 'nuevo', donde = o.mesa ? `mesa ${o.mesa}` : 'retira en la barra', min = Math.max(0, Math.floor((+now - ms(o.at)) / 60000))
    out.push({ k: `p|${o.id}`, lugar: 2, nivel: 0, orden: ms(o.at), que: `${nuevo ? 'Preparar' : 'Entregar'} el pedido de ${o.name}, ${donde}`, det: `${o.lines.map((l) => `${l.qty} ${l.name}`).join(', ')}. Pagó hace ${min < 60 ? `${min} min` : `${Math.floor(min / 60)} h`}`,
      hacer: { texto: nuevo ? 'Está listo' : 'Entregado', run: () => { const a = o.state as 'nuevo' | 'listo'; return bar.orderState(o.id, nuevo ? 'listo' : 'entregado') ? () => { bar.orderState(o.id, a) } : undefined } }, ver: { sec: 'confiteria', sub: 'pedidos' }, busca: `pedido ${o.num}` })
  }
  const caja = openCaja(b)
  if (caja && iso(new Date(caja.at)) !== t) out.push({ k: `caja|${caja.id}`, lugar: 2, nivel: 0, orden: ms(caja.at), que: 'Cerrar la caja de la barra', det: `Quedó abierta desde ${dia(iso(new Date(caja.at)))}. Cerrala y abrí la de hoy.`, ver: { sec: 'confiteria', sub: 'caja' }, verTexto: 'Ir a la caja' })
  for (const x of b.tabs) {
    const h = (+now - ms(x.at)) / 3600_000, tot = sum(x.lines)
    out.push({ k: `t|${x.id}`, lugar: 2, nivel: h > 3 ? 1 : 2, orden: ms(x.at), que: `Cobrar la cuenta de ${x.name}`, det: x.lines.map((l) => `${l.qty} ${l.name}`).join(', '), monto: tot, ver: { sec: 'confiteria', sub: 'cuentas' },
      cobrar: { nombre: x.name, items: [{ k: x.id, que: x.lines.map((l) => `${l.qty} ${l.name}`).join(', '), monto: tot, medios: TODOS, hacer: (m) => {
        const v = bar.sell(x.lines, [{ method: m, amount: tot }], x.name, x.id, x.lines)
        return typeof v === 'object' ? () => { if (bar.voidSale(v.id)) bar.putTab(x) } : v === 'caja' ? 'La caja de la barra está cerrada. Abrila y cobrá de nuevo.' : 'Esa cuenta cambió en otra pantalla. Miralá de nuevo.'
      } }] } })
  }
  // Canchas: lo vencido, una tarea por persona
  const deudas = new Map<string, Debt[]>()
  for (const d of debtsOf(s, now)) { const k = normPhone(d.phone) ?? `${d.name}|${d.phone}`; deudas.set(k, [...(deudas.get(k) ?? []), d]) }
  for (const [k, l] of deudas) {
    const items = l.flatMap((d) => itemsDe(s, d)), tot = items.reduce((n, x) => n + x.monto, 0), que = items.map((x) => x.que).join('; '), f = l.flatMap((d) => d.dates).sort()[0]
    out.push({ k: `d|${k}`, lugar: 0, nivel: 1, orden: ms(fromIso(f)), que: `Cobrarle a ${l[0].name}`, det: que, monto: tot, nombre: l[0].name, tel: l[0].phone, cobrar: { nombre: l[0].name, items },
      msg: `Hola ${primero(l[0].name)}, te escribimos de Nexo 46. Quedó pendiente: ${que}. Total: ${money(tot)}. ¡Gracias!`, ver: { sec: 'personas', q: claveDe(l[0].name, l[0].phone) }, busca: l.map((d) => d.group).join(' ') })
  }
  // Canchas: fechas de turnos fijos que vencen en 24 horas
  const cw = startOfWeek(now)
  for (const x of s.bookings) for (const d of [...allOccurrencesInWeek(x, cw), ...allOccurrencesInWeek(x, addDays(cw, 7))]) {
    if (turnStatus(s, x, d, now) !== 'open' || !missingParts(s.payments, x, d).length) continue
    const lim = turnLimit(x, d, s.settings), falta = +lim - +now; if (falta > 24 * 3600_000) continue
    const tit = titular(x), owe = oweOn(s, x, d), hasta = `${dia(iso(lim))} a las ${horaDe(lim)}`
    out.push({ k: `v|${x.id}|${d}`, lugar: 0, nivel: falta < 3 * 3600_000 ? 0 : 1, orden: +lim, que: `Avisarle a ${tit.name}: su turno vence ${hasta}`, det: `Turno fijo, ${dia(d)} ${timeOn(x, d)} en la ${cancha(courtOn(x, d))}. ${s.settings.policy === 'release' ? 'Si no lo paga, la cancha se libera.' : 'Si no lo paga, queda debiendo.'}`, monto: owe, nombre: tit.name, tel: tit.phone,
      msg: `Hola ${primero(tit.name)}, el turno del ${fmtDay(d)} a las ${timeOn(x, d)} está sin pagar (${money(owe)}). Se paga hasta ${hasta}. Pagá acá: ${joinUrl(x)}`,
      cobrar: { nombre: tit.name, items: [{ k: `${x.id}|${d}`, que: `Turno fijo, ${fmtDay(d).toLowerCase()} ${timeOn(x, d)}`, monto: owe, medios: DOS, hacer: enCancha((m) => actions.payTurn(x.id, d, m, tit.name)) }] }, ver: { sec: 'agenda', q: `${d}|${x.id}` }, busca: x.group })
  }
  for (const x of s.singles) if (x.espera && !x.payment && !blockAt(s.blocks, x.courtId, x.date, x.time))
    out.push({ k: `e|${x.id}`, lugar: 0, nivel: 0, orden: ms(x.espera), que: `${x.name} tiene que pagar antes de las ${horaDe(new Date(x.espera))}`, det: `Se le mandó el link. ${fmtDay(x.date)} ${x.time}, ${cancha(x.courtId)}. Si no paga, se libera sola`, monto: x.price, nombre: x.name, tel: x.phone,
      cobrar: { nombre: x.name, items: [{ k: x.id, que: `Turno único, ${fmtDay(x.date).toLowerCase()} ${x.time}`, monto: x.price, medios: DOS, hacer: enCancha((m) => actions.paySingle(x.id, m)) }] }, ver: { sec: 'agenda', q: `${x.date}|${x.id}` } })
  for (const x of s.singles) if (x.date === t && !x.payment && !x.espera && !blockAt(s.blocks, x.courtId, x.date, x.time) && slotDate(x.date, x.time) > now)
    out.push({ k: `s|${x.id}`, lugar: 0, nivel: 1, orden: +slotDate(x.date, x.time), que: `Cobrarle a ${x.name} cuando llegue`, det: `Turno único de hoy a las ${x.time}, ${cancha(x.courtId)}`, monto: x.price, nombre: x.name, tel: x.phone,
      msg: `Hola ${primero(x.name)}, te esperamos hoy a las ${x.time} en la ${cancha(x.courtId)}. El turno sale ${money(x.price)}. ¡Gracias!`, cobrar: { nombre: x.name, items: [{ k: x.id, que: `Turno único de hoy a las ${x.time}`, monto: x.price, medios: DOS, hacer: enCancha((m) => actions.paySingle(x.id, m)) }] }, ver: { sec: 'agenda', q: `${t}|${x.id}` } })
  for (const k of CLASSES) {
    if (k.weekday !== now.getDay() || blockAt(s.blocks, k.courtId, t, k.time) || slotDate(t, k.time) < now) continue
    const n = (s.signups[classKey(k.id, t)] ?? []).filter((p) => !p.payment).length
    if (n) out.push({ k: `c|${k.id}|${t}`, lugar: 0, nivel: 1, orden: +slotDate(t, k.time), que: `Cobrar la clase de las ${k.time}`, det: `${n} ${n === 1 ? 'anotado' : 'anotados'} sin pagar, con ${k.coach} en la ${cancha(k.courtId)}`, monto: n * classPriceOn(s.settings, t), ver: { sec: 'agenda', q: `${t}|${k.id}` }, verTexto: 'Ver anotados' })
  }
  for (const o of owedOf(s)) out.push({ k: `o|${o.id}`, lugar: 0, nivel: 1, orden: ms(fromIso(o.date)), que: `Resolver lo que pagó ${o.name}`, det: `${sueltoNo(o.what)}. ${o.why}`, monto: o.amount, nombre: o.name, tel: o.phone, devolver: o,
    msg: `Hola ${primero(o.name)}, te escribimos de Nexo 46. Tenés ${money(o.amount)} pagados de una fecha que no se juega (${o.what}). ${o.id.startsWith('c|') ? '¿Preferís que te lo devolvamos o dejarlo a favor?' : 'Decinos qué día y horario te queda bien y lo pasamos.'}`, ver: { sec: 'plata', sub: 'devolver' } })
  for (const bl of s.blocks) {
    if (bl.date < t || (bl.date === t && slotDate(t, bl.times[bl.times.length - 1]) < now)) continue
    const faltan = [...blockHits(s, bl).map((h) => h.key), ...(bl.pasados ?? []).map((h) => `${h.key}|${h.a}`)].filter((k) => !s.told?.[`${bl.id}|${k}`])
    if (faltan.length) out.push({ k: `b|${bl.id}`, lugar: 0, nivel: bl.date === t ? 0 : 1, orden: ms(fromIso(bl.date)), que: `Avisar a ${faltan.length} ${faltan.length === 1 ? 'persona' : 'personas'} que la cancha está cerrada`, det: blockText(bl).replaceAll(' · ', ', '), ver: { sec: 'agenda', q: `${bl.date}|${bl.id}` }, verTexto: 'Ver a quiénes' })
  }
  // Gimnasio
  const ya = new Set<string>()
  for (const d of gymDebts(g)) {
    ya.add(d.key)
    out.push({ k: `g|${d.key}`, lugar: 1, nivel: 1, orden: ms(slotStart(d.date, d.slot)), que: `Cobrarle el mes a ${d.name}`, det: `Vino ${dia(d.date)} de ${slotText(d.slot)}${conProfe(d.slot)} y no lo tiene pago`, monto: mesDe(g, d), nombre: d.name, tel: d.phone,
      cobrar: { nombre: d.name, items: [itemMes(g, { name: d.name, phone: d.phone, visit: d.visit, slot: d.slot })] }, msg: `Hola ${primero(d.name)}, te falta pagar el mes de gimnasio en Nexo 46: ${money(mesDe(g, d))}. Lo podés pagar en la recepción. ¡Gracias!`, ver: { sec: 'personas', q: claveDe(d.name, d.phone) } })
  }
  for (const p of people(g)) {
    if (!mesPorCobrar(p, t) || ya.has(p.key) || !p.plan) continue
    const u = p.pass?.until, vencido = !u || u < t
    out.push({ k: `g|${p.key}`, lugar: 1, nivel: vencido || u === t ? 1 : 2, orden: ms(fromIso(u ?? p.plan.first)), que: `Cobrarle el mes a ${p.name}`, monto: mesDe(g, { phone: p.phone }), nombre: p.name, tel: p.phone,
      det: !u ? `Se anotó y todavía no pagó. Su lugar se guarda hasta ${dia(heldUntil(g, p.plan))}` : u < t ? `Venció ${dia(u)}. Su lugar se guarda hasta ${dia(heldUntil(g, p.plan))}` : `Vence ${dia(u)}. ${planText(p.plan)}`,
      cobrar: { nombre: p.name, items: [itemMes(g, p)] }, msg: `Hola ${primero(p.name)}, ${u ? `tu mes de gimnasio en Nexo 46 ${u < t ? 'venció' : 'vence'} ${dia(u)}` : 'te falta pagar el mes de gimnasio en Nexo 46'}. Son ${money(mesDe(g, { phone: p.phone }))}. ¡Gracias!`, ver: { sec: 'personas', q: claveDe(p.name, p.phone) } })
  }
  // Las cajas que no dieron justo, hasta que alguien las explica
  for (const x of difs(s, b)) if (x.fecha >= iso(addDays(now, -40)) && !c.explica[x.k])
    out.push({ k: x.k, lugar: x.lugar, nivel: 1, orden: ms(fromIso(x.fecha)), que: `Explicar la caja de ${x.lugar ? 'la barra' : 'recepción'} ${dia(x.fecha).replace(/^el /, 'del ').replace(/^(ayer|hoy)$/, 'de $1')}`, det: `${x.d > 0 ? 'Sobraron' : 'Faltaron'} ${money(Math.abs(x.d))}${x.nota ? `. Nota: ${x.nota}` : ''}`, monto: Math.abs(x.d), explicar: true, ver: x.lugar ? { sec: 'confiteria', sub: 'caja' } : { sec: 'plata', sub: 'cajas' } })
  return out.sort((x, y) => x.nivel - y.nivel || x.orden - y.orden)
}
export const pospuesta = (c: Club, x: Tarea, now: Date) => !!c.luego[x.k] && +new Date(c.luego[x.k]) > +now

/* ───────── La agenda: qué hay en cada hueco ───────── */
export type Hueco = {
  tipo: 'fijo' | 'suelto' | 'clase' | 'cerrada' | 'libre'
  /** pago, falta (todavía no venció), debe (ya venció), quieto (liberado, no vinieron) */
  est: 'pago' | 'falta' | 'debe' | 'quieto' | ''
  quien: string; sub: string
  b?: FixedBooking; s?: Single; k?: ClassSlot; bl?: Block
}
export function huecoEn(s: Estado, courtId: string, date: string, time: string, now: Date): Hueco {
  const bl = blockAt(s.blocks, courtId, date, time)
  if (bl) return { tipo: 'cerrada', est: 'quieto', quien: 'Cerrada', sub: bl.reason, bl }
  const ws = startOfWeek(fromIso(date))
  const x = s.singles.find((y) => y.courtId === courtId && y.date === date && y.time === time)
  if (x) return { tipo: 'suelto', est: x.payment ? 'pago' : slotDate(date, time) <= now ? 'debe' : 'falta', quien: x.name, sub: x.payment ? 'Turno único' : x.espera ? `Espera el pago hasta las ${horaDe(new Date(x.espera))}` : slotDate(date, time) <= now ? 'Debe el turno' : 'Falta pagar', s: x }
  const k = classAt(courtId, date, time)
  if (k) { const l = s.signups[classKey(k.id, date)] ?? [], owe = l.filter((p) => !p.payment).length; return { tipo: 'clase', est: owe ? (slotDate(date, time) <= now ? 'debe' : 'falta') : 'pago', quien: `Clase con ${k.coach}`, sub: `${l.length} de ${k.capacity}${owe ? `, ${owe} sin pagar` : ''}`, k } }
  const b = s.bookings.find((y) => courtOn(y, date) === courtId && timeOn(y, date) === time && allOccurrencesInWeek(y, ws).includes(date))
  if (b) {
    const st = turnStatus(s, b, date, now)
    if (st === 'released') return { tipo: 'libre', est: 'quieto', quien: '', sub: `Liberada: ${b.group} no pagó` }
    if (s.absent?.[`${b.id}|${date}`]) return { tipo: 'fijo', est: 'quieto', quien: b.group, sub: 'No vino', b }
    const falta = missingParts(s.payments, b, date).length > 0
    return { tipo: 'fijo', est: !falta ? 'pago' : st === 'late' ? 'debe' : 'falta', quien: b.group, sub: !falta ? 'Turno fijo' : st === 'late' ? 'Debe el turno' : 'Falta pagar', b }
  }
  return { tipo: 'libre', est: '', quien: '', sub: '' }
}
/** Una línea por cancha: qué pasa ahora y qué sigue. */
export function lineaDe(s: Estado, courtId: string, now: Date) {
  const t = today(now), l = TIMES.map((h) => ({ h, x: huecoEn(s, courtId, t, h, now) }))
  const i = l.findIndex((y) => slotLive(t, y.h, 90, now)), ahora = i >= 0 ? l[i] : null
  const sigue = l.find((y) => slotDate(t, y.h) > now && y.x.tipo !== 'libre')
  return { l, ahora, hasta: ahora ? addMinutes(ahora.h, ahora.x.tipo === 'clase' ? CLASS_MIN : 90) : '', sigue }
}

/* ───────── Todos los cobros, de los tres lugares ───────── */
export type Pago = { k: string; at: string; lugar: 0 | 1 | 2; nombre: string; tel: string; que: string; medio: Method; monto: number; /** cuándo se juega o se usa */ uso: string; anular?: () => string }
export function pagosDe(s: Estado, g: Gym, b: Bar): Pago[] {
  const byId = new Map([...goneBookings(), ...s.bookings].map((x) => [x.id, x])), vivos = new Set(s.bookings.map((x) => x.id)), out: Pago[] = []
  const meses = stateClub().meses, cerrada = (at: string) => { const d = iso(new Date(at)); return !!meses[ymOf(d)] || s.closes.some((c) => c.date === d) }
  const devuelto = (id: string) => !!s.resolved?.[id]
  /* Anular vuelve a dejarlo sin pagar. Solo el efectivo, y mientras esa caja siga abierta: lo online se devuelve en Mercado Pago. */
  const anula = (at: string, medio: string, refs: PayRef[]) => (medio === 'efectivo' && !cerrada(at) ? () => { const n = voidPays(refs); return n ? `Se anuló el cobro de ${money(n)}` : 'Ese cobro ya no estaba' } : undefined)
  for (const p of paymentGroups(s.payments, s.settings)) {
    const x = byId.get(p.bookingId), nombre = p.p.name || x?.group || 'Sin nombre'
    out.push({ k: p.id, at: p.p.paidAt, lugar: 0, nombre, tel: x?.players.find((y) => y.name === nombre)?.phone ?? '', que: x ? `Turno fijo, ${p.month ? `cuota de ${monthName(p.month)}` : fmtDay(p.dates[0]).toLowerCase()}` : 'Turno fijo', medio: p.p.method, monto: p.amount, uso: p.dates[0],
      anular: vivos.has(p.bookingId) && !p.dates.some((d) => fechaResuelta(s, p.bookingId, d)) ? anula(p.p.paidAt, p.p.method, p.keys.map((key) => ({ kind: 'turno', key }))) : undefined })
  }
  for (const x of [...s.singles, ...(s.gone ?? [])]) if (x.payment) out.push({ k: x.id, at: x.payment.paidAt, lugar: 0, nombre: x.name, tel: x.phone, que: `Turno único, ${fmtDay(x.date).toLowerCase()} ${x.time}`, medio: x.payment.method, monto: x.payment.amount ?? x.price, uso: x.date, anular: s.singles.includes(x) && !devuelto(`b|${x.id}`) ? anula(x.payment.paidAt, x.payment.method, [{ kind: 'suelto', id: x.id }]) : undefined })
  for (const [key, l] of Object.entries(s.signups)) { const [id, d] = key.split('|'), k = classById(id), baja = key.endsWith('|baja')
    l.forEach((p, i) => { if (p.payment) out.push({ k: `${key}|${i}`, at: p.payment.paidAt, lugar: 0, nombre: p.name, tel: p.phone, que: `Clase${k ? ` de ${k.level.toLowerCase()}` : ''}, ${fmtDay(d).toLowerCase()}`, medio: p.payment.method, monto: p.payment.amount ?? classPriceOn(s.settings, d), uso: d, anular: baja || devuelto(`c|${key}|${p.at}|${p.name}`) ? undefined : anula(p.payment.paidAt, p.payment.method, [{ kind: 'clase', key, at: `${p.at}|${p.name}` }]) }) }) }
  for (const p of g.passes) out.push({ k: p.id, at: p.pay.at, lugar: 1, nombre: p.name, tel: p.phone, que: `Mes de gimnasio${p.profe ? ` con ${primero(g.profes.find((x) => x.id === p.profe)?.name ?? 'la profe')}` : ''}, hasta el ${fmtDay(p.until).toLowerCase()}`, medio: p.pay.method, monto: p.pay.amount, uso: p.from, anular: p.pay.method === 'efectivo' && !cerrada(p.pay.at) ? () => { gym.voidPay(p.id); return `Se anuló el mes de ${p.name}` } : undefined })
  for (const v of b.sales) if (live(v)) v.pays.forEach((y, i) => out.push({ k: `${v.id}|${i}`, at: v.at, lugar: 2, nombre: v.who ?? `Venta ${v.num}`, tel: '', que: v.lines.map((l) => `${l.qty} ${l.name}`).join(', '), medio: y.method, monto: y.amount, uso: iso(new Date(v.at)),
    anular: i === 0 && !v.order && !meses[ymOf(iso(new Date(v.at)))] && bar.editable(b, v) ? () => (bar.voidSale(v.id) ? `Se anuló la venta ${v.num}` : 'La caja de esa venta ya se cerró') : undefined }))
  return out.sort((x, y) => y.at.localeCompare(x.at))
}
/** La caja de recepción de un día: canchas y gimnasio van al mismo cajón. */
export function recepcionDe(s: Estado, pagos: Pago[], date: string) {
  const dia = pagos.filter((p) => p.lugar !== 2 && iso(new Date(p.at)) === date), efe = (l: number) => dia.reduce((n, p) => n + (p.lugar === l && p.medio === 'efectivo' ? p.monto : 0), 0)
  const cierre = s.closes.find((c) => c.date === date), flow = cashOut(s, date), mov = (k: string) => (s.cash?.[date]?.moves ?? []).reduce((n, m) => n + (m.kind === k ? m.amount : 0), 0)
  // Las cajas cerradas antes de sumar el gimnasio quedan como se cerraron
  const canchas = efe(0), gymHoy = cierre && cierre.gym === undefined ? 0 : efe(1), entra = mov('ingreso'), gasto = mov('gasto'), retiro = mov('retiro')
  return { abre: flow.open, canchas, gym: gymHoy, entra, gasto, retiro, devuelto: flow.refunds, otros: dia.reduce((n, p) => n + (p.medio === 'efectivo' ? 0 : p.monto), 0), debe: flow.open + canchas + gymHoy + entra - gasto - retiro - flow.refunds, cierre }
}
/** Lo que salió entre dos fechas: devoluciones, gastos y retiros. */
export function salidas(s: Estado, b: Bar, desde: string, hasta: string) {
  const en = (d: string) => d >= desde && d <= hasta, out: { k: string; at: string; lugar: 0 | 2; tipo: 'Devolución' | 'Gasto' | 'Retiro'; que: string; monto: number }[] = []
  for (const [k, r] of Object.entries(s.resolved ?? {})) if (r.how === 'devuelto' && en(iso(new Date(r.at)))) out.push({ k, at: r.at, lugar: 0, tipo: 'Devolución', que: `${r.name}, ${sueltoNo(r.what)}`, monto: r.amount })
  for (const [d, c] of Object.entries(s.cash ?? {})) if (en(d)) for (const m of c.moves) if (m.kind !== 'ingreso') out.push({ k: m.id, at: m.at, lugar: 0, tipo: m.kind === 'gasto' ? 'Gasto' : 'Retiro', que: m.text || 'Sin detalle', monto: m.amount })
  for (const c of b.cajas) for (const m of c.moves) if (m.kind !== 'ingreso' && en(iso(new Date(m.at)))) out.push({ k: m.id, at: m.at, lugar: 2, tipo: m.kind === 'gasto' ? 'Gasto' : 'Retiro', que: m.text || 'Sin detalle', monto: m.amount })
  return out.sort((x, y) => y.at.localeCompare(x.at))
}

/* ───────── Personas: una ficha por persona, junte lo que junte ───────── */
export type Persona = {
  key: string; nombre: string; tel: string
  fijos: { b: FixedBooking }[]; sueltos: Single[]; clases: { k: string; date: string; que: string; pago: boolean }[]
  socio?: Socio; debe: Item[]; pagos: Pago[]; favor: Owed[]
}
/** La misma persona aunque su WhatsApp esté escrito distinto; sin teléfono, por el nombre. */
export const claveDe = (nombre: string, tel: string) => (tel && (normPhone(tel) ?? tel.replace(/\D/g, ''))) || nombre.trim().toLowerCase()
export function personasDe(s: Estado, g: Gym, b: Bar, now: Date, pagos = pagosDe(s, g, b)): Persona[] {
  const by = new Map<string, Persona>()
  const de = (nombre: string, tel: string) => { const key = claveDe(nombre, tel); let p = by.get(key); if (!p) by.set(key, (p = { key, nombre, tel, fijos: [], sueltos: [], clases: [], debe: [], pagos: [], favor: [] })); return p }
  for (const x of s.bookings) de(x.group, titular(x).phone).fijos.push({ b: x })
  for (const x of s.singles) de(x.name, x.phone).sueltos.push(x)
  for (const [key, l] of Object.entries(s.signups)) { if (key.endsWith('|baja')) continue; const [id, date] = key.split('|'), k = classById(id); for (const p of l) de(p.name, p.phone).clases.push({ k: id, date, que: k ? `Clase de ${k.level.toLowerCase()} con ${k.coach}` : 'Clase', pago: !!p.payment }) }
  for (const p of people(g)) de(p.name, p.phone).socio = p
  for (const d of debtsOf(s, now)) de(d.name, d.phone).debe.push(...itemsDe(s, d))
  const t = today(now), ya = new Set<string>()
  for (const d of gymDebts(g)) { ya.add(d.key); de(d.name, d.phone).debe.push(itemMes(g, { name: d.name, phone: d.phone, visit: d.visit, slot: d.slot })) }
  for (const p of people(g)) if (p.held && (!p.pass || p.pass.until < t) && !ya.has(p.key)) de(p.name, p.phone).debe.push(itemMes(g, p))
  for (const p of pagos) if (p.lugar !== 2) by.get(claveDe(p.nombre, p.tel))?.pagos.push(p)
  for (const o of creditsOf(s)) de(o.name, o.phone).favor.push(o)
  for (const p of by.values()) { p.sueltos.sort((x, y) => y.date.localeCompare(x.date)); p.clases.sort((x, y) => y.date.localeCompare(x.date)) }
  return [...by.values()].sort((x, y) => x.nombre.localeCompare(y.nombre, 'es'))
}
export const debeDe = (p: Persona) => p.debe.reduce((n, x) => n + x.monto, 0)
export { addMinutes, cancha, dia, horaDe, scheduleText }
