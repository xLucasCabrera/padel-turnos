import { StrictMode, useCallback, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { Compra, Disponibles, Reservado } from '../../servidor/acuerdo'
import logo from '../assets/logo-dark.webp'
import { api, Aviso, Campo, Cargando, decir, diaLargo, Dias, ErrorApi, horaDe, hoyClub, nuevaLlave, plata, useAccion } from './comun'

const GUARDADA = 'nexo46-compra'
const recordar = (l: string) => { try { localStorage.setItem(GUARDADA, l) } catch { /* modo privado: queda el link */ } }
const recordada = () => { try { return localStorage.getItem(GUARDADA) } catch { return null } }
const irA = (l: string | null) => { history.pushState(null, '', l ? `/turno/?c=${l}` : '/turno/'); window.dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0) }
const Tope = ({ prueba }: { prueba?: boolean }) => <header className="tope"><a href="/" aria-label="Nexo 46, inicio"><img src={logo} alt="Nexo 46" width="104" height="46" /></a>{prueba && <span className="prueba">Pagos de prueba</span>}</header>

function Reservar() {
  const [dia, setDia] = useState(hoyClub), [d, setD] = useState<Disponibles | null>(null), [falla, setFalla] = useState('')
  const [eleg, setEleg] = useState<{ cancha: string; hora: string } | null>(null)
  const [nombre, setNombre] = useState(''), [tel, setTel] = useState('')
  const { yendo, error, setError, hacer } = useAccion()
  const llave = useRef(nuevaLlave()), datos = useRef<HTMLFormElement>(null), pedidoN = useRef(0)

  const cargar = useCallback(async (que: string) => {
    const n = ++pedidoN.current; setFalla('')
    try { const r = await api<Disponibles>('turnos?dia=' + que); if (n === pedidoN.current) setD(r) } catch (e) { if (n === pedidoN.current) setFalla(decir(e)) }
  }, [])
  useEffect(() => { setD((x) => (x?.dia === dia ? x : null)); cargar(dia) }, [dia])
  useEffect(() => { // al volver a la pantalla, lo libre puede haber cambiado
    const v = () => { if (document.visibilityState === 'visible') cargar(dia) }
    document.addEventListener('visibilitychange', v); return () => document.removeEventListener('visibilitychange', v)
  }, [dia])
  const elegir = (cancha: string, hora: string) => {
    setEleg({ cancha, hora }); setError(''); llave.current = nuevaLlave()
    requestAnimationFrame(() => datos.current?.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }))
  }
  const pagar = () => hacer(async () => {
    if (!d || !eleg) return
    const l = llave.current; recordar(l) // antes de pedir: si se corta la conexión, la compra se puede recuperar
    try {
      const r = await api<Reservado>('turnos', { ...eleg, dia, titular: nombre, telefono: tel, importe: d.precio, llave: l })
      if (!r.url) return irA(l)
      history.replaceState(null, '', `/turno/?c=${l}`) // "atrás" desde Mercado Pago vuelve a la compra, no a un formulario vacío
      location.href = r.url
      await new Promise((ok) => setTimeout(ok, 8000)) // el botón queda quieto mientras cambia de página
    } catch (e) {
      if (e instanceof ErrorApi && ['ocupado', 'vencida', 'ya_empezo'].includes(e.codigo)) { setEleg(null); llave.current = nuevaLlave() }
      if (e instanceof ErrorApi && ['ocupado', 'vencida', 'ya_empezo', 'cambio_el_precio'].includes(e.codigo)) cargar(dia)
      if (e instanceof ErrorApi && e.codigo === 'sin_cuenta_de_cobro') return irA(l)
      throw e
    }
  })

  const cancha = d?.canchas.find((c) => c.id === eleg?.cancha), vieja = recordada()
  const hay = d?.horarios.some((h) => h.libres.length)
  return (
    <main className="pagina">
      <Tope prueba={d?.prueba} />
      <h1>Reservá tu cancha</h1>
      {vieja && <a className="gris" href={`/turno/?c=${vieja}`}>Ver mi última reserva</a>}
      <Dias desde={d?.hoy ?? hoyClub()} hasta={d?.hasta ?? hoyClub()} valor={dia} elegir={(x) => { setDia(x); setEleg(null) }} />
      {falla ? <><Aviso>{falla}</Aviso><button className="boton liso" onClick={() => cargar(dia)}>Probar de nuevo</button></> : !d ? <Cargando que="Buscando horarios" /> : (
        <section aria-label={`Horarios del ${diaLargo(dia)}`} className="grilla" style={{ '--n': d.canchas.length } as React.CSSProperties}>
          <span />{d.canchas.map((c) => <span key={c.id} className="cab"><b>{c.nombre}</b><br />{c.tipo}</span>)}
          {d.horarios.map((h) => [
            <span key={h.hora} className="hora">{h.hora}</span>,
            ...d.canchas.map((c) => {
              const libre = h.libres.includes(c.id), sel = eleg?.cancha === c.id && eleg.hora === h.hora
              return <button key={h.hora + c.id} className="casilla" disabled={!libre || yendo} aria-pressed={sel} aria-label={`${h.hora}, ${c.nombre}, ${libre ? 'libre' : 'no disponible'}`} onClick={() => elegir(c.id, h.hora)}>{sel ? 'Elegido' : libre ? 'Libre' : '—'}</button>
            }),
          ])}
        </section>
      )}
      {d && !hay && !falla && <p className="gris">No quedan horarios este día. Probá con otro.</p>}
      {!eleg && <Aviso>{error}</Aviso>}
      {d && eleg && cancha && (
        <form ref={datos} className="tarjeta lima" onSubmit={(e) => { e.preventDefault(); pagar() }}>
          <div><h2>{diaLargo(dia)}, {eleg.hora}</h2><p className="gris">{cancha.nombre} · {d.minutos === 90 ? '1 h 30' : `${d.minutos} min`}</p></div>
          <Campo rotulo="Tu nombre" value={nombre} onChange={(e) => setNombre(e.target.value)} autoComplete="name" required minLength={2} maxLength={60} disabled={yendo} />
          <Campo rotulo="Tu celular" ayuda="Con código de área, sin 0 ni 15." value={tel} onChange={(e) => setTel(e.target.value)} type="tel" autoComplete="tel" required maxLength={25} disabled={yendo} />
          <p>Es un solo pago por el turno entero. Queda registrado cuando se aprueba, y tenés {d.reserva} minutos para pagar.</p>
          <Aviso>{error}</Aviso>
          <button className="boton" disabled={yendo}>{yendo ? 'Guardando el horario…' : `Pagar ${plata(d.precio)}`}</button>
          <p className="gris">Si no podés venir, la plata no se devuelve. Si cancela el club, sí.</p>
        </form>
      )}
    </main>
  )
}

function useReloj(activo: boolean) {
  const [t, setT] = useState(Date.now)
  useEffect(() => { if (!activo) return; const i = setInterval(() => setT(Date.now()), 1000); return () => clearInterval(i) }, [activo])
  return t
}
const DEVOLUCION = { pedida: 'La devolución espera la aprobación del club.', aprobada: 'Estamos devolviendo tu plata.', fallida: 'La devolución se demoró. El club ya está avisado.', hecha: 'Tu plata ya fue devuelta por el mismo medio con el que pagaste.' }

function MiCompra({ llave }: { llave: string }) {
  const [c, setC] = useState<Compra | null>(null), [falla, setFalla] = useState(''), [perdida, setPerdida] = useState(false)
  const { yendo, error, hacer } = useAccion()
  const ver = useCallback(async () => {
    try { setC(await api<Compra>('compra/ver', { llave, consultar: true })); setFalla('') } catch (e) {
      if (e instanceof ErrorApi && e.codigo === 'no_existe') setPerdida(true)
      else if (!(e instanceof ErrorApi && e.codigo === 'demasiados_intentos')) setFalla(decir(e))
    }
  }, [llave])
  const espera = !c || c.estado === 'pagando' || c.estado === 'verificando' || (!!c.devolucion && c.devolucion === 'aprobada')
  const ahora = useReloj(c?.estado === 'pagando' || c?.estado === 'por_aceptar')
  useEffect(() => { ver(); recordar(llave) }, [ver])
  useEffect(() => {
    if (!espera || perdida) return
    const i = setInterval(() => { if (document.visibilityState === 'visible') ver() }, 5000)
    const v = () => { if (document.visibilityState === 'visible') ver() }
    document.addEventListener('visibilitychange', v); addEventListener('pageshow', v)
    return () => { clearInterval(i); document.removeEventListener('visibilitychange', v); removeEventListener('pageshow', v) }
  }, [espera, perdida, ver])

  const otro = <button className="boton liso" onClick={() => irA(null)}>Elegir otro horario</button>
  if (perdida) return <main className="pagina"><Tope /><h1>No encontramos esa compra</h1><p>Revisá que el link esté completo. Si pagaste y no la encontrás, escribile al club.</p>{otro}</main>
  if (!c) return <main className="pagina"><Tope />{falla ? <><Aviso>{falla}</Aviso><button className="boton liso" onClick={ver}>Probar de nuevo</button></> : <Cargando que="Buscando tu turno" />}</main>

  const resta = Math.max(0, Math.floor((new Date(c.vence_at).getTime() - ahora) / 1000)), minutos = `${Math.floor(resta / 60)}:${String(resta % 60).padStart(2, '0')}`
  const seguir = () => hacer(async () => {
    const { url } = await api<{ url: string | null }>('compra/pagar', { llave })
    if (!url) throw new ErrorApi('mp_no_responde')
    location.href = url; await new Promise((ok) => setTimeout(ok, 8000))
  })
  const responder = (acepta: boolean) => hacer(async () => setC(await api<Compra>('compra/aceptar', { llave, acepta })))
  const resumen = <div>
    <div className="dato"><span>Cancha</span><span>{c.cancha}</span></div>
    <div className="dato"><span>Horario</span><span>{c.hora} a {c.hasta}</span></div>
    <div className="dato"><span>A nombre de</span><span>{c.titular}</span></div>
    <div className="dato"><span>Importe</span><span>{plata(c.importe)}</span></div>
    <div className="dato"><span>Código</span><span>{c.codigo}</span></div>
  </div>

  let titulo: string, tono = '', cuerpo: React.ReactNode
  if (c.estado === 'confirmada') {
    titulo = 'Turno confirmado'; tono = 'lima'
    cuerpo = <>{resumen}<p>Mostrá este código en el club si te lo piden. Guardá esta página para volver a verlo.</p></>
  } else if (c.estado === 'pagando' && resta > 0) {
    titulo = 'Falta el pago'; tono = 'ambar'
    cuerpo = <><p role="timer">El horario es tuyo por <b>{minutos}</b>.</p>{resumen}<p className="gris">¿Ya pagaste? Esperá en esta página: se confirma sola en unos segundos.</p>
      <button className="boton" disabled={yendo} onClick={seguir}>{yendo ? 'Un momento…' : `Pagar ${plata(c.importe)}`}</button>
      <button className="boton liso" disabled={yendo} onClick={() => hacer(async () => { const x = await api<Compra>('compra/soltar', { llave }); setC(x); if (x.estado === 'liberada') irA(null) })}>Dejar este horario y elegir otro</button></>
  } else if (c.estado === 'pagando' || c.estado === 'verificando') {
    titulo = 'Estamos verificando tu pago'; tono = 'ambar'
    cuerpo = <><Cargando que="Consultando a Mercado Pago" />{resumen}<p>No vuelvas a pagar. Mientras tanto nadie más puede tomar este horario, y si demora lo revisa el club.</p></>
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
    cuerpo = <><p>{c.devolucion ? DEVOLUCION[c.devolucion] : `Pasaron los minutos para pagar el turno de las ${c.hora} y no se cobró nada.`}</p>{otro}</>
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
  const leer = () => new URLSearchParams(location.search).get('c')
  const [c, setC] = useState(leer)
  useEffect(() => { const f = () => setC(leer()); addEventListener('popstate', f); return () => removeEventListener('popstate', f) }, [])
  return c ? <MiCompra key={c} llave={c} /> : <Reservar />
}
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
