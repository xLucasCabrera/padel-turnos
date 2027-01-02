import { StrictMode, useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { createRoot } from 'react-dom/client'
import type { Compra, CompraVista, Disponibles, Reservado } from '../../servidor/acuerdo'
import { Pasos } from '../nexo/Pasos'
import { api, Aviso, Campo, Cargando, corto, decir, diaLargo, diaNum, diaSem, ErrorApi, horaDe, hoyClub, irA, mayus, momento, nuevaLlave, plata, SIN_DEVOLUCION, sumarDias, Tope, useAccion, Ventana } from './comun'
import { EnCursoFijo, MiFijo, NuevoFijo, recordadoFijo } from './fijo'
import { Barra, Cabeza, Canchas, Resumen, Semana, Semanas, useSinTapar } from '../views/horario'

const GUARDADA = 'nexo46-compra'
const recordar = (l: string | null) => { try { if (l) localStorage.setItem(GUARDADA, l); else localStorage.removeItem(GUARDADA) } catch { /* modo privado: queda el link */ } }
const recordada = () => { try { return localStorage.getItem(GUARDADA) } catch { return null } }
const masMinutos = (hora: string, n: number) => new Date(Date.parse(`2000-01-01T${hora}Z`) + n * 60e3).toISOString().slice(11, 16)

/** La reserva que quedó a medias en este celular. Va arriba de todo: si no, la persona ve su propio horario ocupado y no entiende por qué. */
function EnCurso({ llave }: { llave: string }) {
  const [c, setC] = useState<CompraVista | null>(null)
  useEffect(() => {
    const ver = () => { if (document.visibilityState === 'visible') api<CompraVista>('compra/ver', { llave, consultar: true }).then(setC, (e) => { if (e instanceof ErrorApi && e.codigo === 'no_existe' && recordada() === llave) recordar(null) }) } // si es otra falla, queda el link de abajo
    ver(); document.addEventListener('visibilitychange', ver); return () => document.removeEventListener('visibilitychange', ver)
  }, [llave])
  const ahora = useReloj(c?.estado === 'pagando')
  if (!c || !['pagando', 'verificando', 'por_aceptar', 'a_resolver'].includes(c.estado)) return null
  const falta = c.estado === 'pagando' && !c.procesando
  if (falta && new Date(c.vence_at).getTime() <= ahora) return null
  return (
    <aside className="en-curso" aria-label="Tu reserva sin terminar">
      <p><b>{corto(c.dia)} a las {c.hora}, {c.cancha.toLowerCase()}</b>{falta ? `Lo tenés guardado hasta las ${horaDe(c.vence_at)}. Falta el pago.` : c.estado === 'por_aceptar' ? 'Tu pago llegó tarde. Decinos si todavía querés el turno.' : 'Estamos verificando tu pago. No pagues de nuevo.'}</p>
      <a className="boton" href={`/turno/?c=${llave}`}>{falta ? 'Seguir con el pago' : 'Ver mi turno'}</a>
    </aside>
  )
}

/* Reservar: el diseño aprobado por Lucas (las piezas son las mismas de la demo, src/views/horario.tsx), con los horarios del servidor. */
function Elegir() {
  const [once, setOnce] = useState(false), [prueba, setPrueba] = useState(false), [vieja] = useState(recordada), [fijo] = useState(recordadoFijo) // los que había al abrir: mientras se reserva otro, no cambian
  return <main><div className="nx el">
    <div className="sobre"><Tope prueba={prueba} /></div>
    <Cabeza once={once} setOnce={setOnce} />
    {vieja && <EnCurso llave={vieja} />}
    {fijo && <EnCursoFijo llave={fijo} />}
    {once ? <Unico vieja={vieja} enPrueba={setPrueba} /> : <NuevoFijo enPrueba={setPrueba} />}
  </div></main>
}

function Unico({ vieja, enPrueba }: { vieja: string | null; enPrueba: (v: boolean) => void }) {
  const [hoy, setHoy] = useState(hoyClub), [sem, setSem] = useState(0), [abierta, setAbierta] = useState('')
  const [dias, setDias] = useState<Record<string, Disponibles>>({}), [falla, setFalla] = useState('') // lo que ya se consultó, por día
  const [cancha, setCancha] = useState(''), [eleg, setEleg] = useState<{ dia: string; hora: string } | null>(null), [abierto, setAbierto] = useState(false)
  const [nombre, setNombre] = useState(''), [tel, setTel] = useState('')
  const { yendo, error, setError, hacer } = useAccion()
  const llave = useRef(nuevaLlave()), pedidoN = useRef(0), arriba = useRef<HTMLDivElement>(null)

  const fechas = Array.from({ length: 7 }, (_, i) => sumarDias(hoy, sem * 7 + i)), dia = fechas.includes(abierta) ? abierta : fechas[0]
  const ultimo = useRef<Disponibles | null>(null), d = dias[dia] ?? ultimo.current, buscando = !dias[dia]
  if (dias[dia]) ultimo.current = dias[dia]
  const c = d?.canchas.find((x) => x.id === cancha) ?? d?.canchas[0]
  const libre = (que: string, hora: string, en = c?.id) => !!en && !!dias[que]?.horarios.find((h) => h.hora === hora)?.libres.includes(en)

  const cargar = useCallback(async (que: string) => {
    const n = ++pedidoN.current; setFalla('')
    try {
      const r = await api<Disponibles>('turnos?dia=' + que)
      setDias((x) => ({ ...x, [que]: r })); setHoy(r.hoy); enPrueba(r.prueba)
      // A última hora hoy ya no queda nada: se abre mañana, salvo que la persona haya elegido el día
      if (que === r.hoy && !r.horarios.some((h) => h.libres.length)) setAbierta((v) => v || sumarDias(r.hoy, 1))
    } catch (e) { if (n === pedidoN.current) setFalla(decir(e)) }
  }, [])
  useEffect(() => { cargar(dia) }, [dia])
  useEffect(() => { // al volver a la pantalla, lo libre puede haber cambiado
    const v = () => { if (document.visibilityState === 'visible') cargar(dia) }
    document.addEventListener('visibilitychange', v); return () => document.removeEventListener('visibilitychange', v)
  }, [dia])

  const ok = !!eleg && libre(eleg.dia, eleg.hora)
  const elegir = (e: { dia: string; hora: string } | null) => { setEleg(e); setError(''); llave.current = nuevaLlave() }
  const cambiarCancha = (id: string) => { setCancha(id); elegir(eleg && libre(eleg.dia, eleg.hora, id) ? eleg : null) }
  const pagar = () => hacer(async () => {
    if (!d || !eleg || !c) return
    const l = llave.current, antes = recordada(); recordar(l) // antes de pedir: si se corta la conexión, la compra se puede recuperar
    try {
      const r = await api<Reservado>('turnos', { ...eleg, cancha: c.id, titular: nombre, telefono: tel, importe: dias[eleg.dia].precio, llave: l })
      if (!r.url) return irA({ c: l })
      history.replaceState(null, '', `/turno/?c=${l}`) // "atrás" desde Mercado Pago vuelve a la compra, no a un formulario vacío
      location.href = r.url
      await new Promise((listo) => setTimeout(listo, 8000)) // el botón queda quieto mientras cambia de página
    } catch (e) {
      // Si no se llegó a guardar, el celular sigue recordando la reserva anterior
      if (e instanceof ErrorApi && !['sin_red', 'interno', 'vencida', 'sin_cuenta_de_cobro'].includes(e.codigo)) recordar(antes)
      if (e instanceof ErrorApi && ['ocupado', 'vencida', 'ya_empezo'].includes(e.codigo)) {
        setAbierto(false); setEleg(null); setAbierta(eleg.dia); llave.current = nuevaLlave()
        requestAnimationFrame(() => arriba.current?.scrollIntoView({ block: 'start' }))
      }
      if (e instanceof ErrorApi && ['ocupado', 'vencida', 'ya_empezo', 'cambio_el_precio'].includes(e.codigo)) cargar(eleg.dia)
      if (e instanceof ErrorApi && e.codigo === 'sin_cuenta_de_cobro') return irA({ c: l })
      throw e
    }
  })

  const pestañas = fechas.map((x) => ({
    id: x, sub: x === hoy ? 'Hoy' : mayus(diaSem(x)), title: diaNum(x), label: diaLargo(x), time: ok && eleg.dia === x ? eleg.hora : undefined,
    full: !!c && !!dias[x] && !dias[x].horarios.some((h) => h.libres.includes(c.id)),
  }))
  const horas = (d?.horarios ?? []).map((h) => {
    const si = buscando || libre(dia, h.hora)
    return { t: h.hora, taken: !si, label: `${diaLargo(dia)}, ${h.hora}, ${buscando ? 'buscando' : si ? 'libre' : 'no disponible'}` }
  })
  const elegida = ok && eleg.dia === dia ? eleg.hora : undefined, precio = d ? plata(d.precio) : ''
  useSinTapar(elegida)
  const nota = !c || !d ? '' : ok ? `${c.nombre}, de ${eleg.hora} a ${masMinutos(eleg.hora, d.minutos)}`
    : !buscando && !horas.some((h) => !h.taken) ? `${c.nombre}. No quedan horarios este día, probá con otro` : `${c.nombre}. Tocá un horario, jugás ${d.minutos === 90 ? 'una hora y media' : `${d.minutos} minutos`}`
  const aviso = falla ? <div className="el-aviso" role="alert">{falla} <button type="button" className="otra" onClick={() => cargar(dia)}>Probar de nuevo</button></div>
    : error && !abierto ? <p className="el-aviso" role="alert">{error}</p> : null

  return (
    <>
      <Pasos pasos={[
        ['Elegís y pagás', `${d ? `${precio} por la` : 'La'} cancha entera, en un solo pago.`],
        ['Queda a tu nombre', 'Se registra apenas se confirma el pago.'],
        ['Venís a jugar', 'Si cancelás o no venís, perdés el turno y no se devuelve la plata.'],
      ]} />
      {!d || !c ? <div className="el-espera">{aviso ?? <Cargando que="Buscando horarios" />}</div> : <>
        <Canchas list={d.canchas.map((x) => ({ id: x.id, name: x.nombre }))} value={c.id} onPick={cambiarCancha} />
        <Semanas value={sem} onPick={(n) => { setSem(n); setAbierta('') }} />
        <div ref={arriba} className={buscando ? 'buscando' : ''} aria-busy={buscando}>
          <Semana label="Fecha" dias={pestañas} dia={dia} onDia={setAbierta} horas={horas} value={elegida} aviso={aviso}
            resumen={<Resumen title="Tu turno, una sola vez" turnos={[ok ? { dia: corto(eleg.dia), hora: eleg.hora } : { dia: corto(dia) }]} nota={nota} />}
            onHora={(hora) => { if (!buscando) elegir(elegida === hora ? null : { dia, hora }) }} />
        </div>
        {vieja && <p className="el-grupo"><a href={`/turno/?c=${vieja}`}>Ver mi última reserva</a></p>}
        <Barra ready={ok} title={ok ? `${corto(eleg.dia)} a las ${eleg.hora}` : ''} detalle={`${precio} en un solo pago, ${c.nombre.toLowerCase()}`} onGo={() => setAbierto(true)} />
      </>}
      {abierto && ok && d && c && createPortal(<Ventana titulo="Reservá el turno" cerrar={() => { if (!yendo) setAbierto(false) }}>
        <form className="ventana" style={{ padding: 0 }} onSubmit={(e) => { e.preventDefault(); pagar() }}>
          <p><b>{corto(eleg.dia)}, {eleg.hora}</b><br /><span className="gris">{c.nombre}, {c.tipo.toLowerCase()}</span></p>
          <Campo rotulo="Tu nombre" value={nombre} onChange={(e) => setNombre(e.target.value)} autoComplete="name" required minLength={2} maxLength={60} disabled={yendo} />
          <Campo rotulo="Tu celular" ayuda="Con código de área, sin 0 ni 15." value={tel} onChange={(e) => setTel(e.target.value)} type="tel" autoComplete="tel" required maxLength={25} disabled={yendo} />
          <p>Es un solo pago por el turno entero. Queda registrado cuando se aprueba, y tenés {d.reserva} minutos para pagar.</p>
          <p>{SIN_DEVOLUCION}</p>
          <Aviso>{error}</Aviso>
          <button className="boton" disabled={yendo}>{yendo ? 'Guardando el horario…' : `Pagar ${precio}`}</button>
        </form>
      </Ventana>, document.body)}
    </>
  )
}

function useReloj(activo: boolean) {
  const [t, setT] = useState(Date.now)
  useEffect(() => { if (!activo) return; const i = setInterval(() => setT(Date.now()), 1000); return () => clearInterval(i) }, [activo])
  return t
}
const DEVOLUCION = { pedida: 'La devolución espera la aprobación del club.', aprobada: 'Estamos devolviendo tu plata.', fallida: 'La devolución se demoró. El club ya está avisado.', hecha: 'Tu plata ya fue devuelta por el mismo medio con el que pagaste.' }

/** Un pago, de principio a fin: un turno único, o una fecha de un turno fijo (`primera`: la que lo pone en marcha). */
function MiCompra({ llave, fecha, primera }: { llave: string; fecha?: string; primera?: boolean }) {
  const [c, setC] = useState<CompraVista | null>(null), [falla, setFalla] = useState(''), [perdida, setPerdida] = useState(false)
  const { yendo, error, hacer } = useAccion()
  const ver = useCallback(async () => {
    try { setC(await api<CompraVista>('compra/ver', { llave, fecha, consultar: true })); setFalla(''); if (!fecha) recordar(llave) } catch (e) {
      if (e instanceof ErrorApi && e.codigo === 'no_existe') setPerdida(true)
      else if (!(e instanceof ErrorApi && e.codigo === 'demasiados_intentos')) setFalla(decir(e))
    }
  }, [llave, fecha])
  const espera = !c || c.estado === 'pagando' || c.estado === 'verificando' || (!!c.devolucion && c.devolucion === 'aprobada')
  const demora = c?.estado === 'verificando'
  const ahora = useReloj(c?.estado === 'pagando' || c?.estado === 'por_aceptar')
  useEffect(() => { ver() }, [ver])
  useEffect(() => {
    if (!espera || perdida) return
    const i = setInterval(() => { if (document.visibilityState === 'visible') ver() }, demora ? 20_000 : 5000) // en revisión puede tardar horas
    const v = () => { if (document.visibilityState === 'visible') ver() }
    document.addEventListener('visibilitychange', v); addEventListener('pageshow', v)
    return () => { clearInterval(i); document.removeEventListener('visibilitychange', v); removeEventListener('pageshow', v) }
  }, [espera, demora, perdida, ver])

  const mio = () => irA({ f: llave }), otro = fecha && !primera ? <button className="boton liso" onClick={mio}>Ver mi turno fijo</button> : <button className="boton liso" onClick={() => irA(null)}>Elegir otro horario</button>
  if (perdida) return <main className="pagina"><Tope /><h1>No encontramos esa compra</h1><p>Revisá que el link esté completo. Si pagaste y no la encontrás, escribile al club.</p>{otro}</main>
  if (!c) return <main className="pagina"><Tope />{falla ? <><Aviso>{falla}</Aviso><button className="boton liso" onClick={ver}>Probar de nuevo</button></> : <Cargando que="Buscando tu turno" />}</main>

  const resta = Math.max(0, Math.floor((new Date(c.vence_at).getTime() - ahora) / 1000)), minutos = `${Math.floor(resta / 60)}:${String(resta % 60).padStart(2, '0')}`
  const seguir = () => hacer(async () => {
    const { url } = await api<{ url: string | null }>('compra/pagar', { llave, fecha })
    if (!url) throw new ErrorApi('mp_no_responde')
    location.href = url; await new Promise((ok) => setTimeout(ok, 8000))
  })
  const responder = (acepta: boolean) => hacer(async () => setC(await api<Compra>('compra/aceptar', { llave, fecha, acepta })))
  const resumen = <div>
    <div className="dato"><span>Cancha</span><span>{c.cancha}</span></div>
    <div className="dato"><span>Horario</span><span>{c.hora} a {c.hasta}</span></div>
    <div className="dato"><span>A nombre de</span><span>{c.titular}</span></div>
    <div className="dato"><span>Importe</span><span>{plata(c.importe)}</span></div>
    <div className="dato"><span>Código</span><span>{c.codigo}</span></div>
  </div>

  let titulo: string, tono = '', cuerpo: React.ReactNode
  if (c.estado === 'confirmada') {
    titulo = !fecha ? 'Turno confirmado' : primera ? 'El turno fijo es tuyo' : 'Fecha pagada'; tono = 'lima'
    cuerpo = fecha ? <>{resumen}{primera && <p>Las próximas fechas ya quedaron a tu nombre. Mirá cuándo se paga cada una.</p>}<button className="boton" onClick={mio}>Ver todas mis fechas</button></> : <>{resumen}<p>Mostrá este código en el club si te lo piden. Guardá esta página para volver a verlo.</p><p className="gris">{SIN_DEVOLUCION}</p></>
  } else if (c.estado === 'agendada') {
    titulo = 'Falta pagar esta fecha'; tono = 'ambar'
    cuerpo = <>{resumen}<p>El pago no se completó. La fecha sigue a tu nombre: tenés hasta el <b>{momento(c.pagar_hasta!)}</b> para pagarla.</p><p>{SIN_DEVOLUCION}</p>
      <button className="boton" disabled={yendo} onClick={seguir}>{yendo ? 'Un momento…' : `Pagar ${plata(c.importe)}`}</button>{otro}</>
  } else if (c.estado === 'pagando' && resta > 0 && !c.procesando) {
    titulo = 'Falta el pago'; tono = 'ambar'
    cuerpo = <><p role="timer">{fecha && !primera ? 'Tenés para pagar' : 'El horario es tuyo por'} <b>{minutos}</b>.</p>{resumen}{primera && <p>Al pagar esta fecha queda en marcha tu turno fijo. Si no se paga, se sueltan todas.</p>}<p>{SIN_DEVOLUCION}</p><p className="gris">¿Ya pagaste? Esperá en esta página: se confirma sola en unos segundos.</p>
      <button className="boton" disabled={yendo} onClick={seguir}>{yendo ? 'Un momento…' : `Pagar ${plata(c.importe)}`}</button>
      <button className="boton liso" disabled={yendo} onClick={() => hacer(async () => { const x = await api<Compra>('compra/soltar', { llave, fecha }); setC(x); if (x.estado === 'agendada') mio(); else if (x.estado === 'liberada') irA(null) })}>{fecha && !primera ? 'Ahora no, pagar más tarde' : 'Dejar este horario y elegir otro'}</button></>
  } else if (c.estado === 'pagando' || c.estado === 'verificando') {
    titulo = 'Estamos verificando tu pago'; tono = 'ambar'
    cuerpo = <><Cargando que="Consultando a Mercado Pago" />{resumen}<p><b>No vuelvas a pagar.</b> {c.procesando ? 'Mercado Pago está procesando tu pago y puede demorar unas horas.' : 'Todavía no tenemos la respuesta de Mercado Pago.'} Mientras tanto nadie más puede tomar este horario.</p><p className="gris">Guardá esta página: acá vas a ver si quedó confirmado.</p></>
  } else if (c.estado === 'a_resolver') {
    titulo = 'Recibimos tu pago y el club lo está revisando'; tono = 'ambar'
    cuerpo = <>{resumen}<p>No vuelvas a pagar. Si ya estás en el club, mostrá este código en recepción.</p></>
  } else if (c.estado === 'por_aceptar') {
    titulo = 'Tu pago llegó tarde, pero el horario sigue libre'; tono = 'ambar'
    cuerpo = <>{resumen}<p>¿Lo querés igual? Tenés hasta las {horaDe(c.aceptar_hasta!)} para decidir. Después te devolvemos la plata.</p>
      <button className="boton" disabled={yendo} onClick={() => responder(true)}>Sí, quiero el turno</button><button className="boton liso" disabled={yendo} onClick={() => responder(false)}>No, devolveme la plata</button></>
  } else if (c.estado === 'cancelada') {
    titulo = c.cancelo === 'club' ? 'El club canceló este turno' : 'Turno cancelado'; tono = 'roja'
    cuerpo = <>{resumen}{c.devolucion && <p>{DEVOLUCION[c.devolucion]}</p>}{otro}</>
  } else {
    titulo = 'Este horario se liberó'; tono = 'roja'
    cuerpo = <><p>{c.devolucion ? DEVOLUCION[c.devolucion] : `No se completó el pago del turno de las ${c.hora}. No se te cobró nada.`}</p>{otro}</>
  }
  return (
    <main className="pagina"><Tope />
      <div aria-live="polite"><h1>{titulo}</h1></div>
      <section className={`tarjeta ${tono}`}>
        <div><p className="gigante" style={tono === 'lima' ? undefined : { color: 'inherit' }}>{c.hora}</p><h2>{diaLargo(c.dia)}</h2></div>
        {cuerpo}<Aviso>{error || falla}</Aviso>
      </section>
    </main>
  )
}

function App() {
  const [q, setQ] = useState(location.search), p = new URLSearchParams(q), c = p.get('c'), f = p.get('f')
  useEffect(() => { const ir = () => setQ(location.search); addEventListener('popstate', ir); return () => removeEventListener('popstate', ir) }, [])
  return c ? <MiCompra key={c} llave={c} /> : f ? <MiFijo key={q} llave={f} fecha={p.get('d')} pago={(fecha, primera) => <MiCompra llave={f} fecha={fecha} primera={primera} />} /> : <Elegir />
}
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
