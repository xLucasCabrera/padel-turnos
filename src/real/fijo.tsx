// Turno fijo real: reservarlo (NuevoFijo), volver a él (EnCursoFijo, Entrar) y su página con todas las fechas (MiFijo).
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { Compra, Disponibles, DisponiblesFijo, Fijo, FijoReservado, PedidoFijo, ReglasFijo } from '../../servidor/acuerdo'
import { Pasos } from '../nexo/Pasos'
import { Barra, Resumen, Semana, useSinTapar } from '../views/horario'
import { api, Aviso, Campo, Cargando, corto, decir, DIAS, Dias, diaLargo, ErrorApi, fechaCorta, frase, hoyClub, irA, mayus, momento, nuevaLlave, plata, SIN_DEVOLUCION, sumarDias, Tope, useAccion, Ventana } from './comun'

const GUARDADO = 'nexo46-fijo'
export const recordadoFijo = () => { try { return localStorage.getItem(GUARDADO) } catch { return null } }
const recordar = (l: string | null) => { try { if (l) localStorage.setItem(GUARDADO, l); else localStorage.removeItem(GUARDADO) } catch { /* modo privado: queda el link */ } }
const ORDEN = [1, 2, 3, 4, 5, 6, 0] // la semana empieza el lunes
const diaDe = (fecha: string) => new Date(fecha + 'T12:00Z').getUTCDay()

/** Las reglas del turno fijo, con los números que tenga cargados el club. Se leen antes de pagar y quedan en la página. */
export const Reglas = ({ r, varios }: { r: ReglasFijo; varios: boolean }) => <ul className="reglas">
  <li>Cada fecha se paga entera, de a una, hasta <b>{r.horas} horas antes</b>. Si no se paga a tiempo, se libera solo esa.</li>
  <li>Avisando {r.horas} horas antes podés pasar una fecha paga a otro día.</li>
  <li>{SIN_DEVOLUCION}</li>
  <li>Con {r.max_faltas} faltas en el mismo mes podés perder {varios ? 'ese día' : 'el turno fijo'}. Es falta no venir{r.impaga_es_falta && ' y también dejar una fecha sin pagar'}.</li>
  <li>{r.renueva ? 'Sigue solo, semana a semana, hasta que lo dejes.' : 'Dura un mes: después lo volvés a reservar.'}</li>
</ul>

/** El turno fijo de este celular: el primer pago a medias, o la próxima fecha que falta pagar. */
export function EnCursoFijo({ llave }: { llave: string }) {
  const [f, setF] = useState<Fijo | null>(null)
  useEffect(() => {
    const ver = () => { if (document.visibilityState === 'visible') api<Fijo>('fijo/ver', { llave }).then((x) => { setF(x); if (x.estado === 'liberado' && recordadoFijo() === llave) recordar(null) }, (e) => { if (e instanceof ErrorApi && e.codigo === 'no_existe' && recordadoFijo() === llave) recordar(null) }) }
    ver(); document.addEventListener('visibilitychange', ver); return () => document.removeEventListener('visibilitychange', ver)
  }, [llave])
  if (!f || !['pagando', 'activo'].includes(f.estado)) return null
  const debe = f.fechas.find((x) => x.estado === 'agendada')
  return <aside className="en-curso" aria-label="Tu turno fijo">
    <p><b>{f.estado === 'pagando' ? 'Falta el primer pago' : 'Ya tenés turno fijo'}</b>{frase(f.dias.filter((d) => !d.baja))}. {f.estado === 'activo' && debe && `La próxima que falta pagar es el ${corto(debe.dia).toLowerCase()}, hasta el ${momento(debe.pagar_hasta!)}.`}</p>
    <a className="boton" href={`/turno/?f=${llave}`}>{f.estado === 'pagando' ? 'Seguir con el pago' : 'Ver mis fechas'}</a>
  </aside>
}

/** Volver desde otro celular. */
function Entrar({ cerrar }: { cerrar: () => void }) {
  const { yendo, error, setError, hacer } = useAccion(), [codigo, setCodigo] = useState(''), [telefono, setTelefono] = useState('')
  return <Ventana titulo="Entrá a tu turno fijo" cerrar={cerrar}><form className="ventana" style={{ padding: 0 }} onSubmit={(e) => { e.preventDefault(); hacer(async () => {
    const llave = nuevaLlave()
    try { await api<Fijo>('fijo/entrar', { codigo, telefono, llave }) } catch (x) { if (x instanceof ErrorApi && x.codigo === 'no_existe') { setError('No encontramos un turno fijo con ese código y ese celular.'); return } throw x }
    recordar(llave); irA({ f: llave })
  }) }}>
    <Campo rotulo="Código" ayuda="Son seis letras y números. Está en la página de tu turno." required minLength={6} maxLength={6} autoCapitalize="characters" autoComplete="off" value={codigo} onChange={(e) => setCodigo(e.target.value.toUpperCase())} />
    <Campo rotulo="Tu celular" ayuda="El mismo con el que lo reservaste." type="tel" autoComplete="tel" required maxLength={25} value={telefono} onChange={(e) => setTelefono(e.target.value)} />
    <Aviso>{error}</Aviso><button className="boton" disabled={yendo}>{yendo ? 'Buscando…' : 'Entrar'}</button>
  </form></Ventana>
}

/* Reservar un turno fijo: el diseño aprobado por Lucas, con los horarios del servidor. */
export function NuevoFijo({ enPrueba }: { enPrueba: (v: boolean) => void }) {
  const [d, setD] = useState<DisponiblesFijo | null>(null), [falla, setFalla] = useState(''), [choque, setChoque] = useState('')
  const [dia, setDia] = useState<number | null>(null), [horas, setHoras] = useState<Record<number, string>>({})
  const [abierto, setAbierto] = useState(false), [entra, setEntra] = useState(false), [nombre, setNombre] = useState(''), [tel, setTel] = useState('')
  const { yendo, error, setError, hacer } = useAccion(), llave = useRef(nuevaLlave()), arriba = useRef<HTMLDivElement>(null)
  const cargar = useCallback(async () => {
    setFalla('')
    try { const r = await api<DisponiblesFijo>('fijos'); setD(r); enPrueba(r.prueba) } catch (e) { setFalla(decir(e)) }
  }, [])
  useEffect(() => {
    cargar(); const v = () => { if (document.visibilityState === 'visible') cargar() }
    document.addEventListener('visibilitychange', v); return () => document.removeEventListener('visibilitychange', v)
  }, [cargar])

  const de = (w: number, h?: string) => d?.dias.find((x) => x.dia === w)?.horas.find((x) => x.hora === h)?.fechas ?? []
  const lleno = (w: number) => !d?.dias.find((x) => x.dia === w)?.horas.some((x) => x.fechas.length)
  const w = dia ?? ORDEN.find((x) => !lleno(x)) ?? 1, hora = de(w, horas[w]).length ? horas[w] : undefined
  const elegidos = ORDEN.filter((x) => de(x, horas[x]).length).map((x) => ({ dia: x, hora: horas[x] })), ok = elegidos.length > 0
  const fechas = elegidos.flatMap((e) => de(e.dia, e.hora).map((f) => ({ ...f, hora: e.hora }))).sort((a, b) => (a.dia + a.hora < b.dia + b.hora ? -1 : 1)), primera = fechas[0]
  const cuantas = Math.max(0, ...(d?.dias.flatMap((x) => x.horas.map((h) => h.fechas.length)) ?? [])), saltea = elegidos.some((e) => de(e.dia, e.hora).length < cuantas)
  const tarde = (f: string) => !!d && f >= sumarDias(d.hoy, 8) // la primera fecha no es la de esta semana
  useSinTapar(hora)
  const tocar = (h: string) => { setChoque(''); setError(''); llave.current = nuevaLlave(); setHoras(({ [w]: antes, ...x }) => (antes === h && hora ? x : { ...x, [w]: h })) }

  const pagar = () => hacer(async () => {
    const l = llave.current, antes = recordadoFijo(); recordar(l) // antes de pedir: si se corta la conexión, se puede recuperar
    try {
      const r = await api<FijoReservado>('fijos', { dias: elegidos, fechas: fechas.map((x) => x.dia), importe: primera.precio, titular: nombre, telefono: tel, llave: l } satisfies PedidoFijo)
      if (!r.url) return irA({ f: l, d: r.fijo.primera })
      history.replaceState(null, '', `/turno/?f=${l}`) // "atrás" desde Mercado Pago vuelve a su turno, no a un formulario vacío
      location.href = r.url
      await new Promise((listo) => setTimeout(listo, 8000)) // el botón queda quieto mientras cambia de página
    } catch (e) {
      const c = e instanceof ErrorApi ? e.codigo : ''
      if (c === 'sin_cuenta_de_cobro') return irA({ f: l })
      if (c && !['sin_red', 'interno', 'vencida'].includes(c)) recordar(antes) // no se llegó a guardar
      if (['ocupado', 'cambio_la_fecha', 'cambio_el_precio', 'horario_invalido'].includes(c)) {
        const x = (e as ErrorApi).datos.dia as number | undefined
        if (c === 'ocupado' && x !== undefined) setHoras(({ [x]: _, ...queda }) => queda)
        setChoque(c === 'ocupado' && x !== undefined ? `Alguien tomó recién el ${DIAS[x]} a las ${horas[x]}. No se te cobró nada. Elegí otro horario.` : decir(e))
        setAbierto(false); llave.current = nuevaLlave(); cargar(); requestAnimationFrame(() => arriba.current?.scrollIntoView({ block: 'start' }))
      }
      throw e
    }
  })

  const pasos = <Pasos pasos={[
    ['Elegís días y horario', `Pagás la primera fecha${d ? `, ${plata(d.precio)}` : ''}, en un solo pago.`],
    ['Queda a tu nombre', 'El horario es tuyo todas las semanas.'],
    ['Las demás fechas, de a una', `Con tu código, hasta ${d?.horas ?? 24} h antes. Si no se paga, se libera solo esa.`],
  ]} />
  if (!d) return <>{pasos}<div className="el-espera">{falla ? <div className="el-aviso" role="alert">{falla} <button type="button" className="otra" onClick={cargar}>Probar de nuevo</button></div> : <Cargando que="Buscando horarios" />}</div></>
  const lista = (ok ? fechas : []).slice(0, 4).map((f) => ({ fecha: fechaCorta(f.dia), dia: mayus(DIAS[diaDe(f.dia)]), cancha: 'A sortear' }))
  return <>
    {pasos}
    <div ref={arriba}>
      <Semana label="Días de la semana" dia={String(w)} onDia={(x) => setDia(+x)} value={hora} onHora={tocar}
        dias={ORDEN.map((x) => ({ id: String(x), title: mayus(DIAS[x]).slice(0, 3), label: DIAS[x], full: lleno(x), time: de(x, horas[x]).length ? horas[x] : undefined }))}
        horas={d.dias.find((x) => x.dia === w)!.horas.map((h) => { const desde = h.fechas.length && tarde(h.fechas[0].dia) ? fechaCorta(h.fechas[0].dia) : ''
          return { t: h.hora, taken: !h.fechas.length, note: desde && `desde ${desde}`, label: `${DIAS[w]}, ${h.hora}, ${!h.fechas.length ? 'ocupado' : desde ? `libre desde el ${desde}` : 'libre'}` } })}
        aviso={(choque || falla) && <p className="el-aviso" role="alert">{choque || falla}</p>}
        resumen={<Resumen title="Tu turno, todas las semanas" fechas={lista}
          turnos={ORDEN.filter((x) => x === w || de(x, horas[x]).length).map((x) => ({ dia: mayus(DIAS[x]), hora: de(x, horas[x]).length ? horas[x] : undefined }))}
          nota={!ok ? 'Tocá un horario y las próximas fechas quedan a tu nombre' : `Las próximas fechas que quedan a tu nombre${fechas.length > 4 ? `: estas y ${fechas.length - 4} más` : ''}.${saltea ? ' Alguna semana ya no tiene cancha y se saltea.' : ''}`} />} />
    </div>
    <p className="el-grupo">¿Ya tenés turno fijo? <button type="button" className="enlace" onClick={() => setEntra(true)}>Entrá con tu código</button></p>
    <Barra ready={ok} title={frase(elegidos)} detalle={ok ? `${plata(primera.precio)} cada fecha` : ''} onGo={() => setAbierto(true)} />
    {entra && createPortal(<Entrar cerrar={() => setEntra(false)} />, document.body)}
    {abierto && ok && createPortal(<Ventana titulo="Reservá tu turno fijo" cerrar={() => { if (!yendo) setAbierto(false) }}>
      <form className="ventana" style={{ padding: 0 }} onSubmit={(e) => { e.preventDefault(); pagar() }}>
        <p><b>{frase(elegidos)}, todas las semanas</b><br /><span className="gris">Ahora pagás la primera fecha: {diaLargo(primera.dia)}, {primera.hora}.</span></p>
        <p className="gris">También quedan a tu nombre: {fechas.slice(1).map((f) => fechaCorta(f.dia)).join(', ')}. La cancha de cada una se sortea al reservar.</p>
        <Campo rotulo="Tu nombre" value={nombre} onChange={(e) => setNombre(e.target.value)} autoComplete="name" required minLength={2} maxLength={60} disabled={yendo} />
        <Campo rotulo="Tu celular" ayuda="Con código de área, sin 0 ni 15." value={tel} onChange={(e) => setTel(e.target.value)} type="tel" autoComplete="tel" required maxLength={25} disabled={yendo} />
        <Reglas r={d} varios={elegidos.length > 1} />
        <Aviso>{error}</Aviso>
        <button className="boton" disabled={yendo}>{yendo ? 'Guardando tus fechas…' : `Pagar ${plata(primera.precio)}`}</button>
        <p className="gris">Tenés {d.reserva} minutos para completar el pago.</p>
      </form>
    </Ventana>, document.body)}
  </>
}

/* ───────────── La página del turno fijo ───────────── */
type Fecha = Fijo['fechas'][number]
/** Qué pasa con esa fecha, en una línea. La usa también el Panel. */
export const situacion = (x: Fecha): [string, string] => x.estado === 'confirmada' ? (x.falta ? ['No vinieron: cuenta como falta', 'mal'] : ['Pagada', 'bien'])
  : x.estado === 'agendada' ? [`Falta pagar. Hasta el ${momento(x.pagar_hasta!)}`, 'pend'] : x.estado === 'pagando' ? ['Falta terminar el pago', 'pend']
  : x.estado === 'verificando' || x.estado === 'a_resolver' ? ['Verificando el pago: no pagues de nuevo', 'pend'] : x.estado === 'por_aceptar' ? ['El pago llegó tarde: falta decidir si la querés', 'pend']
  : x.estado === 'cancelada' ? ['Cancelada', 'mal'] : x.falta ? ['Se liberó: no se pagó a tiempo', 'mal'] : ['Se liberó', 'gris']

function Cambiar({ x, llave, horas, cerrar }: { x: Fecha; llave: string; horas: number; cerrar: (c?: Compra) => void }) {
  const hoy = hoyClub(), { yendo, error, setError, hacer } = useAccion(), [dia, setDia] = useState(x.dia > sumarDias(hoy, 14) ? hoy : x.dia), [hora, setHora] = useState('')
  const [d, setD] = useState<Disponibles | null>(null), [falla, setFalla] = useState(''), [vez, setVez] = useState(0)
  useEffect(() => {
    let vale = true; setD(null); setFalla(''); setHora('')
    api<Disponibles>('turnos?dia=' + dia).then((r) => { if (vale) setD(r) }, (e) => { if (vale) setFalla(decir(e)) })
    return () => { vale = false }
  }, [dia, vez])
  const libres = d?.horarios.filter((h) => h.libres.length && !(dia === x.dia && h.hora === x.hora)) ?? []
  return <Ventana titulo="Cambiar la fecha" cerrar={() => cerrar()}><form className="ventana" style={{ padding: 0 }} onSubmit={(e) => { e.preventDefault(); if (hora) hacer(async () => {
    try { cerrar(await api<Compra>('fijo/cambiar', { llave, fecha: x.id, dia, hora })) } catch (k) { if (k instanceof ErrorApi && k.codigo === 'ocupado') setVez((n) => n + 1); throw k }
  }) }}>
    <p>Ahora es el <b>{diaLargo(x.dia)} a las {x.hora}</b>. Cambia solo esta fecha: no pagás de nuevo y no cuenta como falta. La cancha se sortea.</p>
    <Dias desde={hoy} hasta={sumarDias(hoy, 14)} valor={dia} elegir={(k) => { setDia(k); setError('') }} />
    <h3>{mayus(diaLargo(dia))}</h3>
    {falla ? <div className="barra"><Aviso>{falla}</Aviso><button type="button" className="boton liso chico" onClick={() => setVez((n) => n + 1)}>Probar de nuevo</button></div> : !d ? <Cargando que="Buscando horarios" />
      : !libres.length ? <p className="gris">No quedan horarios libres este día.</p> : <div className="horas">{libres.map((h) => <button type="button" key={h.hora} className="boton liso chico" aria-pressed={hora === h.hora} onClick={() => { setHora(h.hora); setError('') }}>{h.hora}</button>)}</div>}
    <p className="gris">Si después querés volver a cambiarla, también es con {horas} horas de aviso.</p>
    <Aviso>{error}</Aviso><button className="boton" disabled={yendo || !hora}>{yendo ? 'Cambiando…' : hora ? `Pasar al ${corto(dia).toLowerCase()}, ${hora}` : 'Elegí un horario'}</button>
  </form></Ventana>
}

export function MiFijo({ llave, fecha, pago }: { llave: string; fecha: string | null; pago: (fecha: string, primera: boolean) => ReactNode }) {
  const [f, setF] = useState<Fijo | null>(null), [falla, setFalla] = useState(''), [perdido, setPerdido] = useState(false), [yendoA, setYendoA] = useState('')
  const [cambia, setCambia] = useState<Fecha | null>(null), [deja, setDeja] = useState(false), [listo, setListo] = useState(''), { yendo, error, hacer } = useAccion()
  const ver = useCallback(async () => {
    try { const x = await api<Fijo>('fijo/ver', { llave }); setF(x); setFalla(''); if (x.estado !== 'liberado') recordar(llave) }
    catch (e) { if (e instanceof ErrorApi && e.codigo === 'no_existe') setPerdido(true); else setFalla(decir(e)) }
  }, [llave])
  useEffect(() => {
    ver(); const v = () => { if (document.visibilityState === 'visible') ver() }
    document.addEventListener('visibilitychange', v); addEventListener('pageshow', v)
    return () => { document.removeEventListener('visibilitychange', v); removeEventListener('pageshow', v) }
  }, [ver])
  const nuevo = <button className="boton liso" onClick={() => irA(null)}>Elegir otro horario</button>
  if (perdido) return <main className="pagina"><Tope /><h1>No encontramos ese turno fijo</h1><p>Revisá que el link esté completo, o entrá con tu código y tu celular.</p>{nuevo}</main>
  if (!f) return <main className="pagina"><Tope />{falla ? <><Aviso>{falla}</Aviso><button className="boton liso" onClick={ver}>Probar de nuevo</button></> : <Cargando que="Buscando tus fechas" />}</main>
  const abierta = fecha && f.fechas.some((x) => x.id === fecha) ? fecha : f.estado === 'pagando' ? f.primera : ''
  if (abierta) return <>{pago(abierta, f.primera === abierta)}</>
  if (f.estado === 'liberado') return <main className="pagina"><Tope /><h1>No se completó el primer pago</h1><p>Las fechas se soltaron y no se te cobró nada. Si llegaste a pagar, te devolvemos la plata.</p>{nuevo}</main>

  const pagar = (x: Fecha) => { setYendoA(x.id); setListo(''); hacer(async () => {
    try {
      const { url } = await api<{ url: string | null }>('compra/pagar', { llave, fecha: x.id })
      if (!url) return irA({ f: llave, d: x.id })
      location.href = url; await new Promise((ok) => setTimeout(ok, 8000))
    } catch (e) { ver(); throw e }
  }) }
  const dias = f.dias.filter((d) => !d.baja), sigue = f.estado === 'activo', faltas = dias.filter((d) => d.faltas)
  return <main className="pagina"><Tope />
    <h1>{sigue ? 'Tu turno fijo' : 'Este turno fijo terminó'}</h1>
    <section className={`tarjeta ${sigue ? 'lima' : 'roja'}`}>
      <h2>{frase(sigue ? dias : f.dias)}</h2>
      {!sigue && <p>Motivo: {f.baja_motivo}. Las fechas que ya pagaste siguen siendo tuyas.</p>}
      {sigue && f.dias.filter((d) => d.baja).map((d) => <p key={d.dia} className="mal">Los {DIAS[d.dia]}{[0, 6].includes(d.dia) ? 's' : ''} ya no son tuyos: {d.baja}.</p>)}
      <div><div className="dato"><span>A nombre de</span><span>{f.titular}</span></div><div className="dato"><span>Código</span><span>{f.codigo}</span></div></div>
      <p className="gris">Con este código y tu celular entrás desde cualquier aparato.</p>
      {faltas.map((d) => <p key={d.dia} className="mal">Este mes: {d.faltas} {d.faltas === 1 ? 'falta' : 'faltas'} de los {DIAS[d.dia]}{[0, 6].includes(d.dia) ? 's' : ''}. Con {f.max_faltas} podés perder {dias.length > 1 ? 'ese día' : 'el turno'}.</p>)}
    </section>
    <section aria-label="Tus fechas"><h2>Tus fechas</h2>
      <p role="status" className="bien">{listo}</p><Aviso>{error || falla}</Aviso>
      <ul className="fechas">{f.fechas.map((x) => { const [que, tono] = situacion(x), paga = ['agendada', 'pagando'].includes(x.estado), mira = ['verificando', 'a_resolver', 'por_aceptar'].includes(x.estado)
        return <li key={x.id}><div><b>{corto(x.dia)}/{+x.dia.slice(5, 7)}, {x.hora}</b><span>{x.estado !== 'liberada' && x.cancha}</span><small className={tono}>{que}</small></div>
          {paga && <button className="boton chico" disabled={yendo} onClick={() => pagar(x)}>{yendo && yendoA === x.id ? 'Un momento…' : `Pagar ${plata(x.importe)}`}</button>}
          {mira && <button className="boton liso chico" onClick={() => irA({ f: llave, d: x.id })}>Ver</button>}
          {x.se_puede_cambiar && <button className="boton liso chico" aria-label={`Cambiar el ${diaLargo(x.dia)}`} onClick={() => { setListo(''); setCambia(x) }}>Cambiar</button>}</li> })}</ul>
    </section>
    {sigue ? <section className="tarjeta"><h3>Cómo funciona</h3><Reglas r={f} varios={dias.length > 1} /><button className="boton liso rojo" onClick={() => setDeja(true)}>Dejar el turno fijo</button></section> : nuevo}
    {cambia && <Cambiar x={cambia} llave={llave} horas={f.horas} cerrar={(c) => { setCambia(null); if (c) { setListo(`Listo: quedó para el ${diaLargo(c.dia)} a las ${c.hora}, en la ${c.cancha}.`); ver() } }} />}
    {deja && <Ventana titulo="Dejar el turno fijo" cerrar={() => setDeja(false)}>
      <p>Las fechas sin pagar se sueltan y otra persona puede tomar tu horario. Las que ya pagaste siguen siendo tuyas, y no se devuelven.</p><Aviso>{error}</Aviso>
      <button className="boton" disabled={yendo} onClick={() => hacer(async () => { setF(await api<Fijo>('fijo/dejar', { llave })); setDeja(false) })}>{yendo ? 'Un momento…' : 'Sí, dejar el turno fijo'}</button><button className="boton liso" onClick={() => setDeja(false)}>Seguir con mi turno</button>
    </Ventana>}
  </main>
}
