import { StrictMode, useCallback, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import qrcode from 'qrcode-generator'
import type { Agenda, Caja, Cerrada, Compra, CompraPanel, Disponibles, DisponiblesFijo, Fijo, FijoPanel, Medio, Miembro, PedidoCierre, PedidoFijo, PedidoMover, Pendiente, Rol, Sesion, Yo } from '../../servidor/acuerdo'
import logo from '../assets/logo-dark.webp'
import { situacion } from './fijo'
import { api, Aviso, Campo, Cargando, corto, decir, diaLargo, DIAS, Dias, ErrorApi, frase, horaDe, hoyClub, momento, nuevaLlave, plata, sumarDias, useAccion, Ventana } from './comun'

const MEDIO: Record<Medio, string> = { mercadopago: 'Mercado Pago', posnet: 'Posnet' }
const ESTADO: Record<Compra['estado'], string> = { agendada: 'Falta pagar', pagando: 'Está pagando', verificando: 'Verificando el pago', confirmada: 'Confirmado', por_aceptar: 'Tiene que aceptar', a_resolver: 'Hay que decidir', liberada: 'Liberado', cancelada: 'Cancelado' }
const ROL: Record<Rol, string> = { duena: 'Dueña', recepcion: 'Recepción', barra: 'Barra', profe: 'Profe' }
let alSalir = () => {}
/** Si la sesión se cerró, vuelve a la entrada en vez de mostrar un error en cada parte. */
const pedir = async <T,>(ruta: string, cuerpo: unknown = {}) => { try { return await api<T>('personal/' + ruta, cuerpo) } catch (e) { if (e instanceof ErrorApi && ['entrar_de_nuevo', 'sin_acceso'].includes(e.codigo)) alSalir(); throw e } }
const entero = (s: string) => (s.trim() === '' ? null : Number(s.replace(/[.\s$]/g, '').replace(',', '.')))

/* ───────────── Entrar ───────────── */
function Entrar({ sesion, listo }: { sesion: Sesion; listo: () => void }) {
  const { yendo, error, hacer } = useAccion(), [email, setEmail] = useState(''), [clave, setClave] = useState(''), [codigo, setCodigo] = useState('')
  const [alta, setAlta] = useState<{ uri: string; secreto: string } | null>(null), pedida = useRef(false)
  useEffect(() => { if (sesion.estado === 'alta' && !pedida.current) { pedida.current = true; hacer(async () => setAlta(await api('personal/alta', {}))) } }, [sesion.estado])
  const qr = (t: string) => { const q = qrcode(0, 'M'); q.addData(t); q.make(); return q.createSvgTag({ cellSize: 4, margin: 0, scalable: true }) }
  return (
    <main className="pagina entrada"><header className="tope"><img src={logo} alt="Nexo 46" width="104" height="46" /></header>
      {sesion.estado === 'fuera' || sesion.estado === 'dentro' ? (
        <form className="tarjeta" onSubmit={(e) => { e.preventDefault(); hacer(async () => { await api('personal/entrar', { email, clave }); listo() }) }}>
          <h1>Panel</h1>
          <Campo rotulo="Correo" type="email" autoComplete="username" autoCapitalize="none" required value={email} onChange={(e) => setEmail(e.target.value)} />
          <Campo rotulo="Contraseña" type="password" autoComplete="current-password" required value={clave} onChange={(e) => setClave(e.target.value)} />
          <Aviso>{error}</Aviso><button className="boton" disabled={yendo}>{yendo ? 'Entrando…' : 'Entrar'}</button>
        </form>
      ) : (
        <form className="tarjeta" onSubmit={(e) => { e.preventDefault(); hacer(async () => { await api('personal/codigo', { codigo }); listo() }) }}>
          <h2>{sesion.estado === 'alta' ? 'Activá el segundo control' : 'Escribí tu código'}</h2>
          {sesion.estado === 'alta' ? <><p>Escaneá este código con una app como Google Authenticator. Después, cada vez que entres te va a pedir seis números.</p>
            {alta ? <><div className="qr" role="img" aria-label="Código QR para la app de códigos" dangerouslySetInnerHTML={{ __html: qr(alta.uri) }} /><p className="gris">Si no podés escanear, cargá esta clave: <b>{alta.secreto}</b></p></> : !error && <Cargando />}</>
            : <p>Abrí la app de códigos en tu celular y copiá los seis números de Nexo 46.</p>}
          <Campo rotulo="Código de seis números" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={codigo} onChange={(e) => setCodigo(e.target.value)} />
          <Aviso>{error}</Aviso><button className="boton" disabled={yendo}>{yendo ? 'Revisando…' : 'Seguir'}</button>
        </form>
      )}
    </main>
  )
}

/** Trae algo del servidor, lo refresca solo y muestra si falló. */
function useDatos<T>(ruta: string, cuerpo: unknown, cada = 20_000) {
  const [d, setD] = useState<T | null>(null), [falla, setFalla] = useState(''), clave = ruta + JSON.stringify(cuerpo), actual = useRef(clave)
  actual.current = clave
  const traer = useCallback(async () => {
    try { const r = await pedir<T>(ruta, cuerpo); if (actual.current === clave) { setD(r); setFalla('') } } catch (e) { if (actual.current === clave) setFalla(decir(e)) }
  }, [clave])
  useEffect(() => { setD(null); setFalla(''); traer(); const i = setInterval(() => { if (document.visibilityState === 'visible') traer() }, cada); return () => clearInterval(i) }, [traer])
  return { d, traer, estado: falla ? <div className="barra"><Aviso>{falla}</Aviso><button className="boton liso chico" onClick={traer}>Probar de nuevo</button></div> : !d ? <Cargando /> : null }
}

/* ───────────── Agenda ───────────── */
function VerAgenda() {
  const [dia, setDia] = useState(hoyClub), { d, traer, estado } = useDatos<Agenda>('agenda', { dia })
  const [libre, setLibre] = useState<{ cancha: string; hora: string } | null>(null), [ver, setVer] = useState<CompraPanel | null>(null)
  const [cerrada, setCerrada] = useState<{ cancha: string; hora: string; motivo: string | null } | null>(null)
  const hoy = hoyClub(), ahora = horaDe(new Date().toISOString())
  return <>
    <Dias desde={hoy} hasta={sumarDias(hoy, 27)} valor={dia} elegir={setDia} />
    <div className="barra"><h2>{diaLargo(dia)}</h2><div><button className="boton liso chico" onClick={() => setDia(sumarDias(dia, -1))}>Día anterior</button>{dia !== hoy && <button className="boton liso chico" onClick={() => setDia(hoy)}>Hoy</button>}</div></div>
    {estado}
    {d && <section className="grilla" style={{ '--n': d.canchas.length } as React.CSSProperties} aria-label="Agenda">
      <span />{d.canchas.map((c) => <span key={c.id} className="cab"><b>{c.nombre}</b></span>)}
      {d.horarios.map((h) => [<span key={h} className="hora">{h}</span>, ...d.canchas.map((c) => {
        const o = d.ocupado.find((x) => x.cancha_id === c.id && x.hora === h), k = o?.compra
        if (k) return <button key={h + c.id} className={`casilla llena ${k.estado === 'confirmada' ? '' : 'espera'}`} onClick={() => setVer(k)}><span>{k.titular}</span><small>{k.fijo && 'Fijo · '}{k.falta === 'no_vino' ? 'No vinieron' : k.estado === 'confirmada' ? (k.medio ? MEDIO[k.medio] : 'Confirmado') : ESTADO[k.estado]}</small></button>
        if (o?.tipo === 'cierre' && dia >= hoy) return <button key={h + c.id} className="casilla llena cierre" onClick={() => setCerrada({ cancha: c.id, hora: h, motivo: o.motivo })}><span>Cerrada</span><small>{o.motivo}</small></button>
        if (o) return <div key={h + c.id} className="casilla llena cierre"><span>{o.tipo === 'clase' ? 'Clase' : 'Cerrada'}</span><small>{o.motivo}</small></div>
        const paso = dia < hoy || (dia === hoy && h <= ahora) || dia > sumarDias(hoy, 14)
        return <button key={h + c.id} className="casilla vacia" disabled={paso} aria-label={`${h}, ${c.nombre}, ${paso ? 'pasado' : 'libre: anotar'}`} onClick={() => setLibre({ cancha: c.id, hora: h })}>{paso ? '—' : 'Libre'}</button>
      })])}
    </section>}
    {libre && d && <Vender dia={dia} precio={d.precio} cancha={d.canchas.find((c) => c.id === libre.cancha)!} hora={libre.hora} cerrar={() => { setLibre(null); traer() }} />}
    {cerrada && d && <Reabrir dia={dia} {...cerrada} nombre={d.canchas.find((c) => c.id === cerrada.cancha)!.nombre} cerrar={() => { setCerrada(null); traer() }} />}
    {ver && <Ficha c={ver} cerrar={() => { setVer(null); traer() }} />}
  </>
}

/** Venta en recepción: primero se guarda el horario, después se pasa la tarjeta y se anota el cupón. */
function Vender({ dia, hora, cancha, precio, cerrar }: { dia: string; hora: string; cancha: { id: string; nombre: string }; precio: number; cerrar: () => void }) {
  const { yendo, error, hacer } = useAccion(), llave = useRef(nuevaLlave()), [falla, setFalla] = useState(false)
  const [titular, setTitular] = useState(''), [telefono, setTelefono] = useState(''), [c, setC] = useState<Compra | null>(null)
  if (falla) return <Ventana key="falla" titulo={`Cerrar la ${cancha.nombre}`} cerrar={cerrar}><CerrarCancha dia={dia} hora={hora} cancha={cancha} listo={cerrar} /></Ventana>
  return <Ventana titulo={c ? 'Cobrar con posnet' : 'Anotar un turno'} cerrar={cerrar}>
    <p className="gris">{diaLargo(dia)}, {hora} · {cancha.nombre}</p>
    {!c ? <form className="ventana" style={{ padding: 0 }} onSubmit={(e) => { e.preventDefault(); hacer(async () => setC(await pedir<Compra>('reservar', { dia, hora, cancha: cancha.id, titular, telefono, importe: precio, llave: llave.current }))) }}>
      <Campo rotulo="Nombre" required minLength={2} maxLength={60} value={titular} onChange={(e) => setTitular(e.target.value)} />
      <Campo rotulo="Celular" type="tel" ayuda="Con código de área, sin 0 ni 15." required value={telefono} onChange={(e) => setTelefono(e.target.value)} />
      <Aviso>{error}</Aviso><button className="boton" disabled={yendo}>{yendo ? 'Guardando…' : 'Guardar el horario y cobrar'}</button>
      <button type="button" className="boton liso" disabled={yendo} onClick={() => setFalla(true)}>Cerrar esta cancha</button>
    </form> : <Cupon c={c} listo={cerrar} />}
  </Ventana>
}
function Cupon({ c, listo }: { c: Compra; listo: () => void }) {
  const { yendo, error, hacer } = useAccion(), [v, setV] = useState({ terminal: '', lote: '', cupon: '', fecha: hoyClub() })
  const campo = (k: keyof typeof v) => ({ value: v[k], required: true, onChange: (e: React.ChangeEvent<HTMLInputElement>) => setV({ ...v, [k]: e.target.value }) })
  return <form className="ventana" style={{ padding: 0 }} onSubmit={(e) => { e.preventDefault(); hacer(async () => { await pedir('posnet', { compra: c.id, importe: c.importe, ...v }); listo() }) }}>
    <p>Cobrá <b>{plata(c.importe)}</b> en la terminal y anotá el cupón antes de las <b>{horaDe(c.vence_at)}</b>. Si la tarjeta no pasa, cerrá esta ventana: {c.fijo ? 'el cobro se cancela solo' : 'el horario se libera solo'}.</p>
    <div className="dos"><Campo rotulo="Terminal" {...campo('terminal')} /><Campo rotulo="Lote" inputMode="numeric" {...campo('lote')} /></div>
    <div className="dos"><Campo rotulo="Cupón" inputMode="numeric" {...campo('cupon')} /><Campo rotulo="Fecha del cupón" type="date" max={hoyClub()} {...campo('fecha')} /></div>
    <Aviso>{error}</Aviso><button className="boton" disabled={yendo}>{yendo ? 'Anotando…' : 'Anotar el pago'}</button>
  </form>
}

/** Abre WhatsApp con el mensaje escrito; lo manda la persona del club. Los de Argentina se guardan con 10 dígitos. */
const whatsapp = (tel: string, texto: string) => `https://wa.me/${tel.startsWith('+') ? tel.slice(1) : '549' + tel}?text=${encodeURIComponent(texto)}`
const cuando = (c: Compra) => `${diaLargo(c.dia).replace(',', '')} a las ${c.hora}`

const Siguen = ({ horas, cancha }: { horas: string[]; cancha: string }) => <p className="aviso">Ojo: la {cancha} todavía tiene turnos a las {horas.join(', ')}. Tocá cada uno en la agenda para pasarlo a otra cancha. Si alguno se cancela, ese horario vuelve a estar libre: cerralo también.</p>

/** Para que no la vendan la web ni recepción. Los turnos que ya están no se tocan. */
function CerrarCancha({ dia, hora, cancha, listo }: { dia: string; hora: string; cancha: { id: string; nombre: string }; listo: () => void }) {
  const { yendo, error, hacer } = useAccion(), [resto, setResto] = useState(true), [motivo, setMotivo] = useState(''), [r, setR] = useState<Cerrada | null>(null)
  if (r) return <><p>{r.cerrados.length ? `La ${cancha.nombre} quedó cerrada a las ${r.cerrados.join(', ')}.` : 'No se cerró ningún horario.'}</p>{!!r.con_turno.length && <Siguen horas={r.con_turno} cancha={cancha.nombre} />}<button className="boton" onClick={listo}>Listo</button></>
  return <form className="ventana" style={{ padding: 0 }} onSubmit={(e) => { e.preventDefault(); hacer(async () => setR(await pedir<Cerrada>('cerrar_cancha', { dia, hora, cancha: cancha.id, resto, motivo } satisfies PedidoCierre))) }}>
    <p>{diaLargo(dia)}. Mientras esté cerrada no se puede reservar.</p>
    <label className="campo"><span>¿Hasta cuándo?</span><select value={resto ? 'si' : 'no'} onChange={(e) => setResto(e.target.value === 'si')}><option value="si">Desde las {hora} hasta el fin del día</option><option value="no">Solo el turno de las {hora}</option></select></label>
    <Campo rotulo="Motivo" required minLength={3} maxLength={200} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
    <Aviso>{error}</Aviso><button className="boton" disabled={yendo}>{yendo ? 'Cerrando…' : `Cerrar la ${cancha.nombre}`}</button>
  </form>
}
function Reabrir({ dia, hora, cancha, nombre, motivo, cerrar }: { dia: string; hora: string; cancha: string; nombre: string; motivo: string | null; cerrar: () => void }) {
  const { yendo, error, hacer } = useAccion()
  const abrir = (resto: boolean) => hacer(async () => { await pedir('abrir_cancha', { dia, hora, cancha, resto }); cerrar() })
  return <Ventana titulo={`${nombre} cerrada`} cerrar={cerrar}><p>{diaLargo(dia)}, {hora}. Motivo: {motivo}.</p><Aviso>{error}</Aviso>
    <button className="boton" disabled={yendo} onClick={() => abrir(true)}>Abrir desde las {hora} en adelante</button><button className="boton liso" disabled={yendo} onClick={() => abrir(false)}>Abrir solo este horario</button></Ventana>
}

/** Falló la cancha: el mismo horario en otra que esté libre. Sirve también con el turno ya empezado. */
function OtraCancha({ c, listo }: { c: CompraPanel; listo: (nueva: Compra, aviso?: React.ReactNode) => void }) {
  const [cierra, setCierra] = useState(true)
  const { yendo, error, hacer } = useAccion(), { d, traer, estado } = useDatos<Agenda>('agenda', { dia: c.dia }), [cancha, setCancha] = useState(''), [motivo, setMotivo] = useState('')
  const libres = d?.canchas.filter((x) => !d.ocupado.some((o) => o.cancha_id === x.id && o.hora === c.hora)) ?? [], eleg = libres.find((x) => x.id === cancha)
  return <form className="ventana" style={{ padding: 0 }} onSubmit={(e) => { e.preventDefault(); if (eleg) hacer(async () => {
    try {
      const nueva = await pedir<Compra>('mover', { compra: c.id, dia: c.dia, hora: c.hora, cancha, motivo } satisfies PedidoMover)
      if (!cierra) return listo(nueva)
      // El turno ya cambió: si el cierre falla, se dice y se cierra desde la agenda
      await pedir<Cerrada>('cerrar_cancha', { cancha: c.cancha_id, dia: c.dia, hora: c.hora, resto: true, motivo } satisfies PedidoCierre).then(
        (r) => listo(nueva, r.con_turno.length ? <Siguen horas={r.con_turno} cancha={c.cancha} /> : <p>La {c.cancha} quedó cerrada hasta el fin del día.</p>),
        () => listo(nueva, <p className="aviso">No se pudo cerrar la {c.cancha}. Cerrala tocando un horario libre en la agenda.</p>))
    } catch (x) { if (x instanceof ErrorApi && x.codigo === 'ocupado') traer(); throw x }
  }) }}>
    <p>Mismo día y horario: {cuando(c)}. El pago queda como está.</p>
    {estado}
    {d && (libres.length ? <div className="libres"><div style={{ gridTemplateColumns: `repeat(${libres.length}, minmax(0, 1fr))` }}>{libres.map((x) =>
      <button type="button" key={x.id} className="boton liso chico" aria-pressed={cancha === x.id} onClick={() => setCancha(x.id)}>{x.nombre}</button>)}</div></div>
      : <p className="aviso">No hay otra cancha libre a esa hora. Volvé atrás y probá con Cambiar de día.</p>)}
    <Campo rotulo="Motivo" required minLength={3} maxLength={200} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
    <label className="tilde"><input type="checkbox" checked={cierra} onChange={(e) => setCierra(e.target.checked)} /><span>Cerrar la {c.cancha} hasta el fin del día, para que no se venda</span></label>
    <Aviso>{error}</Aviso><button className="boton" disabled={yendo || !eleg}>{yendo ? 'Cambiando…' : eleg ? `Pasar a la ${eleg.nombre}` : 'Elegí una cancha'}</button>
  </form>
}

/** Pasa el turno a otro día sin tocar el pago. Primero se habla con la persona; el horario viejo se suelta recién cuando el nuevo ya es suyo. */
function Mover({ c, listo }: { c: CompraPanel; listo: (nueva: Compra) => void }) {
  const hoy = hoyClub(), { yendo, error, setError, hacer } = useAccion(), [dia, setDia] = useState(c.dia), [motivo, setMotivo] = useState('')
  const [eleg, setEleg] = useState<{ cancha: string; hora: string } | null>(null), [d, setD] = useState<Disponibles | null>(null), [falla, setFalla] = useState(''), [vez, setVez] = useState(0)
  useEffect(() => {
    let vale = true; setD(null); setFalla(''); setEleg(null)
    api<Disponibles>('turnos?dia=' + dia).then((r) => { if (vale) setD(r) }, (e) => { if (vale) setFalla(decir(e)) })
    return () => { vale = false }
  }, [dia, vez])
  const horas = d?.horarios.filter((h) => h.libres.length) ?? [], cancha = d?.canchas.find((x) => x.id === eleg?.cancha)
  return <form className="ventana" style={{ padding: 0 }} onSubmit={(e) => { e.preventDefault(); if (eleg) hacer(async () => {
    try { listo(await pedir<Compra>('mover', { compra: c.id, dia, ...eleg, motivo } satisfies PedidoMover)) } catch (x) { if (x instanceof ErrorApi && x.codigo === 'ocupado') setVez((n) => n + 1); throw x }
  }) }}>
    <p>Acordalo antes con {c.titular}. El pago queda como está y el horario de ahora se libera.</p>
    <Dias desde={hoy} hasta={sumarDias(hoy, 14)} valor={dia} elegir={(x) => { setDia(x); setError('') }} />
    <h3>{diaLargo(dia)}</h3>
    {falla ? <div className="barra"><Aviso>{falla}</Aviso><button type="button" className="boton liso chico" onClick={() => setVez((n) => n + 1)}>Probar de nuevo</button></div> : !d ? <Cargando que="Buscando horarios" /> :
      !horas.length ? <p className="gris">No quedan horarios libres este día.</p> : <div className="libres">{horas.map((h) => <div key={h.hora}><b>{h.hora}</b>{d.canchas.filter((x) => h.libres.includes(x.id)).map((x) =>
        <button type="button" key={x.id} className="boton liso chico" aria-pressed={eleg?.hora === h.hora && eleg.cancha === x.id} aria-label={`${h.hora}, ${x.nombre}`} onClick={() => { setEleg({ cancha: x.id, hora: h.hora }); setError('') }}>{x.nombre}</button>)}</div>)}</div>}
    <Campo rotulo="Motivo" required minLength={3} maxLength={200} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
    <Aviso>{error}</Aviso><button className="boton" disabled={yendo || !eleg}>{yendo ? 'Cambiando…' : eleg ? `Pasar al ${diaLargo(dia)}, ${eleg.hora}, ${cancha?.nombre}` : 'Elegí un horario'}</button>
  </form>
}

function Ficha({ c, cerrar }: { c: CompraPanel; cerrar: () => void }) {
  const [mueve, setMueve] = useState<'' | 'cancha' | 'dia'>(''), [nueva, setNueva] = useState<Compra | null>(null), [extra, setExtra] = useState<React.ReactNode>(null), aTiempo = new Date(c.inicia_at) > new Date(), sigue = new Date(`${c.dia}T${c.hasta}:00-03:00`) > new Date()
  const { yendo, error, hacer } = useAccion(), [cancela, setCancela] = useState(false), [quien, setQuien] = useState('cliente'), [motivo, setMotivo] = useState('')
  if (nueva) return <Ventana titulo="Turno cambiado" cerrar={cerrar}>
    <p>Ahora es el <b>{cuando(nueva)}</b>, en la {nueva.cancha}. Avisale a {c.titular} para que le quede escrito.</p>
    {extra}
    <a className="boton" target="_blank" rel="noreferrer" href={whatsapp(c.telefono, `Hola ${c.titular}, te escribimos de Nexo 46. Tu turno quedó para el ${cuando(nueva)}, en la ${nueva.cancha}. No tenés que pagar nada más. ¡Te esperamos!`)}>Avisarle por WhatsApp</a>
    <button className="boton liso" onClick={cerrar}>Listo</button>
  </Ventana>
  if (mueve) return <Ventana key={mueve} titulo={mueve === 'cancha' ? 'Cambiar de cancha' : 'Cambiar de día'} cerrar={cerrar}>
    {mueve === 'cancha' ? <OtraCancha c={c} listo={(n, x) => { setNueva(n); setExtra(x) }} /> : <Mover c={c} listo={setNueva} />}
    <button className="boton liso" onClick={() => setMueve('')}>Volver</button></Ventana>
  return <Ventana titulo={c.titular} cerrar={cerrar}>
    <div>
      <div className="dato"><span>Estado</span><span>{ESTADO[c.estado]}</span></div>
      <div className="dato"><span>Turno</span><span>{diaLargo(c.dia)}, {c.hora} · {c.cancha}</span></div>
      <div className="dato"><span>Celular</span><span>{c.telefono}</span></div>
      <div className="dato"><span>Importe</span><span>{plata(c.importe)}{c.medio && ` · ${MEDIO[c.medio]}`}</span></div>
      <div className="dato"><span>Código</span><span>{c.codigo}</span></div>
    </div>
    {c.fijo && <div className="dato"><span>Turno fijo</span><span>{c.estado === 'agendada' ? `Se paga hasta el ${momento(c.pagar_hasta!)}` : c.falta === 'no_vino' ? 'No vinieron: cuenta como falta' : 'Sí'}</span></div>}
    {c.estado === 'agendada' && new Date(c.pagar_hasta!) > new Date() && <CobrarFecha compra={c.id} importe={c.importe} listo={cerrar} />}
    {c.fijo && c.estado === 'confirmada' && !aTiempo && <Falta c={c} listo={cerrar} />}
    {c.estado === 'pagando' && c.origen === 'recepcion' && <Cupon c={c} listo={cerrar} />}
    {c.estado === 'pagando' && c.origen === 'web' && <p>Se está pagando desde el celular. Vence a las {horaDe(c.vence_at)}.</p>}
    {['verificando', 'a_resolver', 'por_aceptar'].includes(c.estado) && <p>{c.estado === 'por_aceptar' ? 'El pago llegó tarde y la persona tiene que decir si lo quiere.' : 'Se resuelve desde Pendientes.'}</p>}
    {['confirmada', 'agendada'].includes(c.estado) && sigue && !cancela && <>
      <button className={`boton ${c.fijo ? 'liso' : ''}`} onClick={() => setMueve('cancha')}>Cambiar de cancha</button>
      {aTiempo && c.estado === 'confirmada' && <button className="boton liso" onClick={() => setMueve('dia')}>Cambiar de día</button>}
      <a className="boton liso" target="_blank" rel="noreferrer" href={whatsapp(c.telefono, `Hola ${c.titular}, te escribimos de Nexo 46 por tu turno del ${cuando(c)}.`)}>Escribirle por WhatsApp</a></>}
    {c.estado === 'confirmada' && (!cancela ? <button className="boton liso rojo" onClick={() => setCancela(true)}>Cancelar este turno</button> :
      <form className="ventana" style={{ padding: 0 }} onSubmit={(e) => { e.preventDefault(); hacer(async () => { await pedir('cancelar', { compra: c.id, quien, motivo }); cerrar() }) }}>
        <label className="campo"><span>¿Quién cancela?</span><select value={quien} onChange={(e) => setQuien(e.target.value)}><option value="cliente">La persona</option><option value="club">El club</option></select></label>
        <p>{quien === 'club' ? `Se devuelven ${plata(c.importe)}.` : 'No se devuelve la plata.'} El horario queda libre.</p>
        <Campo rotulo="Motivo" required minLength={3} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
        <Aviso>{error}</Aviso><button className="boton" disabled={yendo}>{yendo ? 'Cancelando…' : 'Confirmar la cancelación'}</button>
      </form>)}
  </Ventana>
}

/* ───────────── Turnos fijos ───────────── */
/** Cobrar en el local una fecha del turno fijo: se reserva el cobro 10 minutos, así no la paga también por la web. */
function CobrarFecha({ compra, importe, listo }: { compra: string; importe: number; listo: () => void }) {
  const { yendo, error, hacer } = useAccion(), [c, setC] = useState<Compra | null>(null)
  if (c) return <Cupon c={c} listo={listo} />
  return <><Aviso>{error}</Aviso><button className="boton" disabled={yendo} onClick={() => hacer(async () => setC(await pedir<Compra>('fijo_cobrar', { compra })))}>{yendo ? 'Un momento…' : `Cobrar ${plata(importe)} con posnet`}</button></>
}
function Falta({ c, listo }: { c: CompraPanel; listo: () => void }) {
  const { yendo, error, hacer } = useAccion(), falto = c.falta !== 'no_vino'
  return <><Aviso>{error}</Aviso><button className={`boton liso ${falto ? 'rojo' : ''}`} disabled={yendo} onClick={() => hacer(async () => { await pedir('fijo_falta', { compra: c.id, falto }); listo() })}>{falto ? 'No vinieron' : 'Sacar la falta'}</button></>
}

function AnotarFijo({ cerrar }: { cerrar: () => void }) {
  const { yendo, error, hacer } = useAccion(), llave = useRef(nuevaLlave()), [d, setD] = useState<DisponiblesFijo | null>(null), [falla, setFalla] = useState('')
  const [v, setV] = useState([{ dia: 1, hora: '' }]), [titular, setTitular] = useState(''), [telefono, setTelefono] = useState(''), [f, setF] = useState<Fijo | null>(null)
  const cargar = () => api<DisponiblesFijo>('fijos').then((x) => { setD(x); setFalla('') }, (e) => setFalla(decir(e)))
  useEffect(() => { cargar() }, [])
  const cambiar = (x: typeof v) => { setV(x); llave.current = nuevaLlave() }
  const de = (x: { dia: number; hora: string }) => d?.dias.find((y) => y.dia === x.dia)?.horas.find((h) => h.hora === x.hora)?.fechas ?? []
  const fechas = v.flatMap((x) => de(x).map((y) => ({ ...y, hora: x.hora }))).sort((a, b) => (a.dia + a.hora < b.dia + b.hora ? -1 : 1)), primera = fechas[0]
  if (f) return <Ventana titulo="Cobrar la primera fecha" cerrar={cerrar}>
    <p><b>{frase(f.dias)}</b>, a nombre de {f.titular}. Código para entrar desde su celular: <b>{f.codigo}</b></p>
    <p className="gris">Primera fecha: {diaLargo(f.fechas[0].dia)}. Las otras quedan anotadas y se pagan de a una.</p><Cupon c={f.fechas.find((x) => x.id === f.primera)!} listo={cerrar} /></Ventana>
  return <Ventana titulo="Anotar un turno fijo" cerrar={cerrar}><Aviso>{falla}</Aviso>{!d ? !falla && <Cargando /> : <form className="ventana" style={{ padding: 0 }} onSubmit={(e) => { e.preventDefault(); hacer(async () => {
    try { setF(await pedir<Fijo>('reservar_fijo', { dias: v, fechas: fechas.map((x) => x.dia), importe: primera.precio, titular, telefono, llave: llave.current } satisfies PedidoFijo)) } catch (x) { if (x instanceof ErrorApi) { llave.current = nuevaLlave(); cargar() } throw x }
  }) }}>
    {v.map((x, i) => <div key={i} className="dos">
      <label className="campo"><span>Día</span><select value={x.dia} onChange={(e) => cambiar(v.map((y, k) => (k === i ? { dia: +e.target.value, hora: '' } : y)))}>{[1, 2, 3, 4, 5, 6, 0].filter((n) => n === x.dia || !v.some((y) => y.dia === n)).map((n) => <option key={n} value={n}>{DIAS[n]}</option>)}</select></label>
      <label className="campo"><span>Horario</span><select required value={x.hora} onChange={(e) => cambiar(v.map((y, k) => (k === i ? { ...y, hora: e.target.value } : y)))}><option value="">Elegir</option>{d.dias.find((y) => y.dia === x.dia)!.horas.map((h) => <option key={h.hora} value={h.hora} disabled={!h.fechas.length}>{h.hora}{!h.fechas.length && ' (completo)'}</option>)}</select></label>
    </div>)}
    <div className="barra"><div>{v.length < 7 && <button type="button" className="boton liso chico" onClick={() => cambiar([...v, { dia: [1, 2, 3, 4, 5, 6, 0].find((n) => !v.some((y) => y.dia === n))!, hora: '' }])}>Sumar otro día</button>}
      {v.length > 1 && <button type="button" className="boton liso chico" onClick={() => cambiar(v.slice(0, -1))}>Sacar el último</button>}</div></div>
    <Campo rotulo="Nombre" required minLength={2} maxLength={60} value={titular} onChange={(e) => setTitular(e.target.value)} />
    <Campo rotulo="Celular" type="tel" ayuda="Con código de área, sin 0 ni 15." required value={telefono} onChange={(e) => setTelefono(e.target.value)} />
    {primera && <p className="gris">Se cobra ahora la del {diaLargo(primera.dia)}, {primera.hora}: {plata(primera.precio)}.</p>}
    <Aviso>{error}</Aviso><button className="boton" disabled={yendo || !primera || v.some((x) => !x.hora)}>{yendo ? 'Guardando…' : 'Guardar y cobrar la primera'}</button>
  </form>}</Ventana>
}

function FichaFijo({ f, traer, cerrar }: { f: FijoPanel; traer: () => Promise<void>; cerrar: () => void }) {
  const { yendo, error, hacer } = useAccion(), [cobra, setCobra] = useState(''), [baja, setBaja] = useState(false), [motivo, setMotivo] = useState(''), dias = f.dias.filter((d) => !d.baja)
  const debe = f.fechas.find((x) => x.estado === 'agendada')
  return <Ventana titulo={f.titular} cerrar={cerrar}>
    <div>
      <div className="dato"><span>Turno fijo</span><span>{frase(dias.length ? dias : f.dias)}</span></div>
      <div className="dato"><span>Celular</span><span>{f.telefono}</span></div>
      <div className="dato"><span>Código</span><span>{f.codigo}</span></div>
      <div className="dato"><span>Faltas este mes</span><span>{dias.map((d) => (dias.length > 1 ? `${DIAS[d.dia]}: ${d.faltas}` : d.faltas)).join(', ') || '—'}</span></div>
      {f.estado === 'baja' && <div className="dato"><span>Terminó</span><span>{f.baja_motivo}</span></div>}
    </div>
    <ul className="fechas">{f.fechas.map((x) => { const [que, tono] = situacion(x)
      return <li key={x.id}><div><b>{corto(x.dia)}/{+x.dia.slice(5, 7)}, {x.hora}</b><span>{x.estado !== 'liberada' && x.cancha}</span><small className={tono}>{que}</small></div>
        {x.estado === 'agendada' && cobra !== x.id && <button className="boton liso chico" onClick={() => setCobra(x.id)}>Cobrar</button>}
        {x.estado === 'agendada' && cobra === x.id && <div><CobrarFecha compra={x.id} importe={x.importe} listo={() => { setCobra(''); traer() }} /></div>}</li> })}</ul>
    <a className="boton liso" target="_blank" rel="noreferrer" href={whatsapp(f.telefono, `Hola ${f.titular}, te escribimos de Nexo 46 por tu turno fijo.${debe ? ` Falta pagar la fecha del ${cuando(debe)}: tenés hasta el ${momento(debe.pagar_hasta!)}. Entrá a ${location.origin}/turno/ con tu código ${f.codigo} y este celular.` : ''}`)}>{debe ? 'Recordarle el pago por WhatsApp' : 'Escribirle por WhatsApp'}</a>
    {f.estado === 'activo' && (!baja ? <button className="boton liso rojo" onClick={() => setBaja(true)}>Dar de baja el turno fijo</button> : <form className="ventana" style={{ padding: 0 }} onSubmit={(e) => { e.preventDefault(); hacer(async () => { await pedir('fijo_baja', { fijo: f.id, motivo }); await traer(); cerrar() }) }}>
      <p>Se sueltan las fechas sin pagar. Las pagadas se respetan.</p><Campo rotulo="Motivo" required minLength={3} maxLength={200} value={motivo} onChange={(e) => setMotivo(e.target.value)} /><Aviso>{error}</Aviso><button className="boton" disabled={yendo}>{yendo ? 'Un momento…' : 'Confirmar la baja'}</button></form>)}
  </Ventana>
}
function VerFijos() {
  const { d, traer, estado } = useDatos<FijoPanel[]>('fijos', {}), [ver, setVer] = useState(''), [anota, setAnota] = useState(false), f = d?.find((x) => x.id === ver)
  return <>
    <div className="barra"><h2>Turnos fijos</h2><button className="boton chico" onClick={() => setAnota(true)}>Anotar uno</button></div>
    {estado}
    {d && !d.length && <p className="gris">Todavía no hay turnos fijos.</p>}
    <section>{d?.map((x) => { const dias = x.dias.filter((y) => !y.baja), debe = x.fechas.find((y) => y.estado === 'agendada'), faltas = dias.reduce((n, y) => n + y.faltas, 0)
      return <div key={x.id} className="fila"><div>{x.titular}<small>{frase(dias.length ? dias : x.dias)}. {x.estado === 'baja' ? <span className="mal">Dado de baja</span> : x.estado === 'pagando' ? <span className="pend">Está pagando la primera fecha</span> : debe ? <span className="pend">Próxima sin pagar: {corto(debe.dia).toLowerCase()}, hasta el {momento(debe.pagar_hasta!)}</span> : <span className="bien">Al día</span>}{faltas > 0 && <span className="mal"> · {faltas} {faltas === 1 ? 'falta' : 'faltas'} este mes</span>}</small></div>
        <button className="boton liso chico" aria-label={`Ver a ${x.titular}`} onClick={() => setVer(x.id)}>Ver</button></div> })}</section>
    {f && <FichaFijo f={f} traer={traer} cerrar={() => setVer('')} />}
    {anota && <AnotarFijo cerrar={() => { setAnota(false); traer() }} />}
  </>
}

/* ───────────── Pendientes ───────────── */
type Pedido = { titulo: string; rotulo: string; boton: string; mandar: (t: string) => [string, unknown] }
function Tarea({ t, yo, traer }: { t: Pendiente; yo: Yo; traer: () => void }) {
  const { yendo, error, hacer } = useAccion(), [pide, setPide] = useState<Pedido | null>(null), [txt, setTxt] = useState('')
  const ir = (ruta: string, cuerpo: unknown) => hacer(async () => { await pedir(ruta, cuerpo); traer() })
  const duena = yo.rol === 'duena', c = t.compra
  const b = (texto: string, fn: () => void, clase = 'liso') => <button className={`boton chico ${clase}`} disabled={yendo} onClick={fn}>{texto}</button>
  const conMotivo = (texto: string, p: Omit<Pedido, 'titulo'>) => b(texto, () => { setTxt(''); setPide({ titulo: texto, ...p }) })
  const resolver = (accion: string) => (motivo: string): [string, unknown] => ['resolver', { compra: c!.id, accion, motivo }]
  return <li className={`tarjeta ${t.vence_at && new Date(t.vence_at) < new Date() ? 'roja' : 'ambar'}`}>
    <div><h3>{t.titulo}</h3><p className="gris">{c && <>{c.titular}, {diaLargo(c.dia)} a las {c.hora}, {c.cancha}. Código {c.codigo}. Celular {c.telefono}.</>}</p></div>
    {t.importe !== null && <p>Importe: <b>{plata(t.importe)}</b></p>}
    {t.error && <p className="mal">Mercado Pago respondió: {t.error}</p>}
    <p className="gris">{t.responsable ? `La tiene ${t.responsable}.` : 'Nadie la tomó todavía.'} {t.para === 'duena' && 'Para la dueña.'}</p>
    <div className="barra"><div>
      {t.responsable_id !== yo.usuario && b('La tomo yo', () => ir('tomar', { id: t.id }))}
      {t.tipo === 'faltas_fijo' && <>{conMotivo('Liberar ese día', { rotulo: 'Motivo', boton: 'Liberar los turnos que siguen', mandar: (motivo) => ['fijo_faltas', { id: t.id, libera: true, motivo }] })}{conMotivo('Que lo conserve', { rotulo: 'Motivo', boton: 'Conservar el turno', mandar: (motivo) => ['fijo_faltas', { id: t.id, libera: false, motivo }] })}</>}
      {t.tipo === 'verificar_pago' && c && b('Consultar de nuevo', () => ir('consultar', { compra: c.id }), '')}
      {t.tipo === 'verificar_pago' && c && duena && conMotivo('No entró: liberar', { rotulo: '¿Qué viste en la cuenta de Mercado Pago?', boton: 'Liberar el horario', mandar: resolver('liberar') })}
      {t.tipo === 'pago_a_resolver' && c && <>{conMotivo('Dar por bueno', { rotulo: 'Motivo', boton: 'Confirmar el turno', mandar: resolver('confirmar') })}{conMotivo('Devolver', { rotulo: 'Motivo', boton: 'Pedir la devolución', mandar: resolver('devolver') })}</>}
      {t.tipo === 'aprobar_devolucion' && yo.puede_devolver && <>{b(`Aprobar ${plata(t.importe!)}`, () => ir('devolucion', { devolucion: t.devolucion_id, aprueba: true }), '')}{conMotivo('Rechazar', { rotulo: 'Motivo', boton: 'Rechazar la devolución', mandar: (motivo) => ['devolucion', { devolucion: t.devolucion_id, aprueba: false, motivo }] })}</>}
      {t.tipo === 'devolucion_fallida' && yo.puede_devolver && b('Intentar de nuevo', () => ir('devolucion', { devolucion: t.devolucion_id, aprueba: true }), '')}
      {(t.tipo === 'devolver_en_terminal' || (t.tipo === 'devolucion_fallida' && yo.puede_devolver)) && conMotivo('Ya la devolví', { rotulo: 'Número de comprobante', boton: 'Anotar la devolución', mandar: (comprobante) => ['devolucion_a_mano', { devolucion: t.devolucion_id, comprobante }] })}
      {['diferencia_caja', 'contracargo', 'devuelto_afuera'].includes(t.tipo) && conMotivo('Explicar', { rotulo: '¿Qué pasó?', boton: 'Guardar y cerrar la tarea', mandar: (texto) => ['explicar', { id: t.id, texto }] })}
    </div></div>
    {!pide && <Aviso>{error}</Aviso>}
    {pide && <Ventana titulo={pide.titulo} cerrar={() => setPide(null)}><form className="ventana" style={{ padding: 0 }} onSubmit={(e) => { e.preventDefault(); hacer(async () => { await pedir(...pide.mandar(txt)); setPide(null); traer() }) }}>
      <Campo rotulo={pide.rotulo} required minLength={3} value={txt} onChange={(e) => setTxt(e.target.value)} /><Aviso>{error}</Aviso><button className="boton" disabled={yendo}>{pide.boton}</button></form></Ventana>}
  </li>
}

/* ───────────── Caja ───────────── */
function VerCaja() {
  const [dia, setDia] = useState(hoyClub), { d, traer, estado } = useDatos<Caja>('caja', { dia }), { yendo, error, setError, hacer } = useAccion()
  const [cont, setCont] = useState({ mercadopago: '', posnet: '' }), [nota, setNota] = useState(''), hoy = hoyClub()
  useEffect(() => { setCont({ mercadopago: '', posnet: '' }); setNota(''); setError('') }, [dia])
  return <>
    <div className="barra"><h2>{diaLargo(dia)}</h2><div><button className="boton liso chico" onClick={() => setDia(sumarDias(dia, -1))}>Día anterior</button><button className="boton liso chico" disabled={dia > hoy} onClick={() => setDia(sumarDias(dia, 1))}>Día siguiente</button></div></div>
    {estado}
    {d && <div className="cajas">
      <section className="tarjeta"><h3>Lo que entró</h3>
        {!d.movimientos.length && <p className="gris">Todavía no hay movimientos en esta caja.</p>}
        <div>{d.movimientos.map((m) => <div key={m.id} className="fila"><div>{m.titular}<small>{m.tipo === 'devolucion' ? 'Devolución, ' : ''}{MEDIO[m.medio]}, {horaDe(m.at)}. Se juega el {diaLargo(m.se_juega)}. {m.comprobante}</small></div><b className={m.importe < 0 ? 'mal' : ''}>{plata(m.importe)}</b></div>)}
          {d.medios.map((m) => <div key={m.medio} className="fila"><b>Total {MEDIO[m.medio]}</b><b>{plata(m.esperado)}</b></div>)}</div>
      </section>
      {d.cierre ? <section className="tarjeta lima"><h3>Caja cerrada</h3><p className="gris">La cerró {d.cierre.por} a las {horaDe(d.cierre.at)}. {d.cierre.nota}</p>
        <div>{d.cierre.renglones.map((r) => <div key={r.medio} className="fila"><div>{MEDIO[r.medio]}<small>Esperado {plata(r.esperado)}, contado {plata(r.contado)}</small></div><b className={r.diferencia ? 'mal' : 'bien'}>{r.diferencia ? `${r.diferencia < 0 ? 'Faltan' : 'Sobran'} ${plata(Math.abs(r.diferencia))}` : 'Coincide'}</b></div>)}</div></section>
      : dia > hoy ? <p className="gris">Esta caja se cierra ese día.</p> : <form className="tarjeta" onSubmit={(e) => { e.preventDefault(); hacer(async () => {
          const mercadopago = entero(cont.mercadopago), posnet = entero(cont.posnet)
          if (mercadopago === null || posnet === null || isNaN(mercadopago) || isNaN(posnet)) throw new ErrorApi('datos_invalidos')
          try { await pedir('cerrar_caja', { dia, mercadopago, posnet, nota }) } finally { await traer() } }) }}>
        <h3>Cerrar la caja</h3><p>Anotá lo que muestran la cuenta y la terminal. Si no coincide, la diferencia queda en Pendientes hasta que se explique.</p>
        <Campo rotulo="Total en Mercado Pago" inputMode="decimal" required value={cont.mercadopago} onChange={(e) => setCont({ ...cont, mercadopago: e.target.value })} />
        <Campo rotulo="Total en el posnet" inputMode="decimal" required value={cont.posnet} onChange={(e) => setCont({ ...cont, posnet: e.target.value })} />
        <Campo rotulo="Nota (opcional)" maxLength={200} value={nota} onChange={(e) => setNota(e.target.value)} />
        <Aviso>{error}</Aviso><button className="boton" disabled={yendo}>{yendo ? 'Cerrando…' : 'Cerrar la caja'}</button><p className="gris">Una caja cerrada no se reabre: lo que entre después va a la siguiente.</p>
      </form>}
    </div>}
  </>
}

/* ───────────── Equipo ───────────── */
const NUEVO = { usuario: '', nombre: '', email: '', clave: '', rol: 'recepcion' as Rol, activo: true, puede_devolver: false, tope: '' }
function Equipo({ yo }: { yo: Yo }) {
  const { d, traer, estado } = useDatos<Miembro[]>('equipo', {}), [v, setV] = useState<typeof NUEVO | null>(null), { yendo, error, setError, hacer } = useAccion()
  const abrir = (x: typeof NUEVO) => { setError(''); setV(x) }
  return <>
    <div className="barra"><h2>Quién entra al Panel</h2><button className="boton chico" onClick={() => abrir(NUEVO)}>Sumar a alguien</button></div>
    {estado}
    <section>{d?.map((m) => <div key={m.usuario} className="fila"><div>{m.nombre}<small>{ROL[m.rol]}{m.puede_devolver && m.rol !== 'duena' ? `, devuelve hasta ${plata(m.tope_devolucion ?? 0)}` : ''}{!m.activo && ', sin acceso'}</small></div>
      <button className="boton liso chico" onClick={() => abrir({ ...NUEVO, ...m, tope: String(m.tope_devolucion ?? '') })}>Cambiar</button></div>)}</section>
    {v && <Ventana titulo={v.usuario ? v.nombre : 'Sumar a alguien'} cerrar={() => setV(null)}><form className="ventana" style={{ padding: 0 }} onSubmit={(e) => { e.preventDefault(); hacer(async () => { await pedir('equipo_guardar', { ...v, usuario: v.usuario || undefined, tope: entero(v.tope) }); setV(null); traer() }) }}>
      <Campo rotulo="Nombre" required minLength={2} value={v.nombre} onChange={(e) => setV({ ...v, nombre: e.target.value })} />
      {!v.usuario && <><Campo rotulo="Correo" type="email" autoComplete="off" required value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} /><Campo rotulo="Contraseña inicial" ayuda="Al menos 10 letras o números. Pasásela en persona." autoComplete="new-password" required minLength={10} value={v.clave} onChange={(e) => setV({ ...v, clave: e.target.value })} /></>}
      <label className="campo"><span>Rol</span><select value={v.rol} disabled={v.usuario === yo.usuario} onChange={(e) => setV({ ...v, rol: e.target.value as Rol })}>{Object.entries(ROL).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
      {v.rol === 'recepcion' && <><label className="tilde"><input type="checkbox" checked={v.puede_devolver} onChange={(e) => setV({ ...v, puede_devolver: e.target.checked })} />Puede devolver plata</label>
        {v.puede_devolver && <Campo rotulo="Hasta cuánto por devolución" inputMode="decimal" required value={v.tope} onChange={(e) => setV({ ...v, tope: e.target.value })} />}</>}
      {v.usuario && v.usuario !== yo.usuario && <label className="tilde"><input type="checkbox" checked={v.activo} onChange={(e) => setV({ ...v, activo: e.target.checked })} />Puede entrar al Panel</label>}
      <Aviso>{error}</Aviso><button className="boton" disabled={yendo}>{yendo ? 'Guardando…' : 'Guardar'}</button></form></Ventana>}
  </>
}

/* ───────────── Panel ───────────── */
function Dentro({ yo, salir }: { yo: Yo; salir: () => void }) {
  const [ver, setVer] = useState('Agenda'), pend = useDatos<Pendiente[]>('pendientes', {}, 15_000), [prueba, setPrueba] = useState(false)
  useEffect(() => { api<Disponibles>('turnos?dia=' + hoyClub()).then((x) => setPrueba(x.prueba), () => {}) }, [])
  return <main className="pagina ancha">
    <header className="tope"><img src={logo} alt="Nexo 46" width="104" height="46" />{prueba && <span className="prueba">Pagos de prueba</span>}<div className="barra"><span className="gris nombre">{yo.nombre}</span><button className="boton liso chico" onClick={salir}>Salir</button></div></header>
    <nav className="solapas" aria-label="Secciones">{['Agenda', 'Turnos fijos', 'Pendientes', 'Caja', ...(yo.rol === 'duena' ? ['Equipo'] : [])].map((s) => <button key={s} aria-current={ver === s ? 'page' : undefined} onClick={() => setVer(s)}>{s}{s === 'Pendientes' && !!pend.d?.length && <b>{pend.d.length}</b>}</button>)}</nav>
    {ver === 'Agenda' && <VerAgenda />}
    {ver === 'Turnos fijos' && <VerFijos />}
    {ver === 'Pendientes' && (pend.estado ?? (pend.d!.length ? <ul className="lista pend">{pend.d!.map((t) => <Tarea key={t.id} t={t} yo={yo} traer={pend.traer} />)}</ul> : <p className="gris">No hay nada pendiente.</p>))}
    {ver === 'Caja' && <VerCaja />}
    {ver === 'Equipo' && <Equipo yo={yo} />}
  </main>
}
function App() {
  const [s, setS] = useState<Sesion | null>(null), [falla, setFalla] = useState('')
  const mirar = useCallback(async () => { try { setS(await api<Sesion>('personal/yo')); setFalla('') } catch (e) { setFalla(decir(e)) } }, [])
  useEffect(() => { alSalir = () => setS({ estado: 'fuera' }); mirar() }, [mirar])
  if (falla) return <main className="pagina entrada"><img src={logo} alt="Nexo 46" width="104" height="46" /><Aviso>{falla}</Aviso><button className="boton liso" onClick={mirar}>Probar de nuevo</button></main>
  if (!s) return <main className="pagina"><Cargando /></main>
  if (s.estado !== 'dentro') return <Entrar key={s.estado} sesion={s} listo={mirar} />
  if (!['duena', 'recepcion'].includes(s.yo.rol)) return <main className="pagina entrada"><h1>Hola, {s.yo.nombre}</h1><p>Tu parte del Panel llega en la próxima etapa.</p><button className="boton liso" onClick={() => api('personal/salir', {}).then(mirar)}>Salir</button></main>
  return <Dentro yo={s.yo} salir={() => { api('personal/salir', {}).then(mirar, mirar) }} />
}
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
