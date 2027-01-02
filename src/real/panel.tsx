import { StrictMode, useCallback, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import qrcode from 'qrcode-generator'
import type { Agenda, Caja, Cerrada, Compra, CompraPanel, Disponibles, Medio, Miembro, PedidoCierre, PedidoMover, Pendiente, Rol, Sesion, Yo } from '../../servidor/acuerdo'
import logo from '../assets/logo-dark.webp'
import { api, Aviso, Campo, Cargando, decir, diaLargo, Dias, ErrorApi, horaDe, hoyClub, nuevaLlave, plata, sumarDias, useAccion, Ventana } from './comun'

const MEDIO: Record<Medio, string> = { mercadopago: 'Mercado Pago', posnet: 'Posnet' }
const ESTADO: Record<Compra['estado'], string> = { pagando: 'Está pagando', verificando: 'Verificando el pago', confirmada: 'Confirmado', por_aceptar: 'Tiene que aceptar', a_resolver: 'Hay que decidir', liberada: 'Liberado', cancelada: 'Cancelado' }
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
    <Dias desde={hoy} hasta={sumarDias(hoy, 14)} valor={dia} elegir={setDia} />
    <div className="barra"><h2>{diaLargo(dia)}</h2><div><button className="boton liso chico" onClick={() => setDia(sumarDias(dia, -1))}>Día anterior</button>{dia !== hoy && <button className="boton liso chico" onClick={() => setDia(hoy)}>Hoy</button>}</div></div>
    {estado}
    {d && <section className="grilla" style={{ '--n': d.canchas.length } as React.CSSProperties} aria-label="Agenda">
      <span />{d.canchas.map((c) => <span key={c.id} className="cab"><b>{c.nombre}</b></span>)}
      {d.horarios.map((h) => [<span key={h} className="hora">{h}</span>, ...d.canchas.map((c) => {
        const o = d.ocupado.find((x) => x.cancha_id === c.id && x.hora === h), k = o?.compra
        if (k) return <button key={h + c.id} className={`casilla llena ${k.estado === 'confirmada' ? '' : 'espera'}`} onClick={() => setVer(k)}><span>{k.titular}</span><small>{k.estado === 'confirmada' ? (k.medio ? MEDIO[k.medio] : 'Confirmado') : ESTADO[k.estado]}</small></button>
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
    <p>Cobrá <b>{plata(c.importe)}</b> en la terminal y anotá el cupón antes de las <b>{horaDe(c.vence_at)}</b>. Si la tarjeta no pasa, cerrá esta ventana y el horario se libera solo.</p>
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
    {c.estado === 'pagando' && c.origen === 'recepcion' && <Cupon c={c} listo={cerrar} />}
    {c.estado === 'pagando' && c.origen === 'web' && <p>Se está pagando desde el celular. Vence a las {horaDe(c.vence_at)}.</p>}
    {['verificando', 'a_resolver', 'por_aceptar'].includes(c.estado) && <p>{c.estado === 'por_aceptar' ? 'El pago llegó tarde y la persona tiene que decir si lo quiere.' : 'Se resuelve desde Pendientes.'}</p>}
    {c.estado === 'confirmada' && sigue && !cancela && <>
      <button className="boton" onClick={() => setMueve('cancha')}>Cambiar de cancha</button>
      {aTiempo && <button className="boton liso" onClick={() => setMueve('dia')}>Cambiar de día</button>}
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
    <nav className="solapas" aria-label="Secciones">{['Agenda', 'Pendientes', 'Caja', ...(yo.rol === 'duena' ? ['Equipo'] : [])].map((s) => <button key={s} aria-current={ver === s ? 'page' : undefined} onClick={() => setVer(s)}>{s}{s === 'Pendientes' && !!pend.d?.length && <b>{pend.d.length}</b>}</button>)}</nav>
    {ver === 'Agenda' && <VerAgenda />}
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
