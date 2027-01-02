// El acuerdo entre las pantallas y el servidor. Los dos lados usan estos tipos: si cambia un dato, cambia primero acá.
// Plata: número en pesos, hasta dos decimales. Días: "2026-12-30". Horas: "20:00", siempre de Buenos Aires. `_at`: ISO con zona.

/** agendada: fecha de un turno fijo que ocupa la cancha y todavía no se pagó. */
export type EstadoCompra = 'agendada' | 'pagando' | 'verificando' | 'confirmada' | 'por_aceptar' | 'a_resolver' | 'liberada' | 'cancelada'
export type EstadoDevolucion = 'pedida' | 'aprobada' | 'hecha' | 'fallida'
export type Compra = {
  id: string; codigo: string; estado: EstadoCompra; cancha: string; cancha_id: string; dia: string; hora: string; hasta: string; inicia_at: string
  titular: string; importe: number; vence_at: string; aceptar_hasta: string | null; cancelo: 'club' | 'cliente' | null; devolucion: EstadoDevolucion | null
  /** Solo en las fechas de un turno fijo: de cuál es, hasta cuándo se paga y si cuenta como falta. */
  fijo: string | null; pagar_hasta: string | null; falta: 'no_vino' | 'no_pago' | null
}
/** Lo que devuelve /api/compra/ver. `procesando`: ya hay un pago en camino en Mercado Pago, no hay que ofrecer pagar de nuevo. */
export type CompraVista = Compra & { procesando?: boolean }
/** GET /api/turnos?dia= */
export type Disponibles = {
  dia: string; hoy: string; hasta: string; precio: number; minutos: number; reserva: number; prueba: boolean
  canchas: { id: string; nombre: string; tipo: string }[]; horarios: { hora: string; libres: string[] }[]
}
/** POST /api/turnos. `llave`: 32 bytes al azar que genera el celular (base64url); es el link privado de la compra. */
export type PedidoTurno = { cancha: string; dia: string; hora: string; titular: string; telefono: string; importe: number; llave: string }
/** `url` null: el horario quedó guardado pero Mercado Pago no respondió; se reintenta con /api/compra/pagar. */
export type Reservado = { compra: Compra; url: string | null }

/* Turno fijo. `dia`: 0 = domingo. Cada fecha es una compra: las rutas /api/compra/… la aceptan con { llave, fecha: id }. */
export type ReglasFijo = { /** hasta cuántas horas antes se paga o se cambia una fecha */ horas: number; max_faltas: number; impaga_es_falta: boolean; /** sigue solo, semana a semana */ renueva: boolean }
/** GET /api/fijos. `fechas`: las próximas de ese día y horario que tienen cancha; vacío = completo. */
export type DisponiblesFijo = ReglasFijo & { hoy: string; precio: number; minutos: number; reserva: number; prueba: boolean; dias: { dia: number; horas: { hora: string; fechas: { dia: string; precio: number }[] }[] }[] }
/** POST /api/fijos. `fechas`: todas las que se le mostraron; si alguna cambió no se guarda nada. `importe`: lo que sale la primera. */
export type PedidoFijo = { dias: { dia: number; hora: string }[]; fechas: string[]; titular: string; telefono: string; importe: number; llave: string }
export type FijoReservado = { fijo: Fijo; url: string | null }
/** POST /api/fijo/ver { llave }, /api/fijo/entrar { codigo, telefono, llave }, /api/fijo/dejar { llave }. Cambiar: /api/fijo/cambiar { llave, fecha, dia, hora } */
export type Fijo = ReglasFijo & {
  id: string; codigo: string; estado: 'pagando' | 'activo' | 'liberado' | 'baja'; titular: string; baja_motivo: string | null; /** la fecha que se paga al reservar */ primera: string
  dias: { dia: number; hora: string; baja: string | null; faltas: number }[]; fechas: (Compra & { se_puede_cambiar: boolean })[]
}
export type FijoPanel = Fijo & { telefono: string }

export type Rol = 'duena' | 'recepcion' | 'barra' | 'profe'
export type Yo = { usuario: string; nombre: string; rol: Rol; puede_devolver: boolean }
/** GET /api/personal/yo. codigo: falta el segundo control. alta: la dueña todavía no lo activó. */
export type Sesion = { estado: 'fuera' } | { estado: 'codigo' | 'alta' | 'dentro'; yo: Yo }
export type CompraPanel = Compra & { telefono: string; origen: 'web' | 'recepcion'; medio: Medio | null }
/** POST /api/personal/mover. El pago queda como está; devuelve la compra con el día nuevo. */
export type PedidoMover = { compra: string; cancha: string; dia: string; hora: string; motivo: string }
/** POST /api/personal/cerrar_cancha. `resto`: desde esa hora hasta el fin del día. `con_turno`: horarios que no se cerraron porque tienen un turno. */
export type PedidoCierre = { cancha: string; dia: string; hora: string; resto: boolean; motivo: string }
export type Cerrada = { cerrados: string[]; con_turno: string[] }
export type Medio = 'mercadopago' | 'posnet'
export type Agenda = {
  dia: string; hoy: string; precio: number; horarios: string[]; canchas: { id: string; nombre: string }[]
  ocupado: { cancha_id: string; hora: string; tipo: 'turno' | 'clase' | 'cierre'; motivo: string | null; compra: CompraPanel | null }[]
}
export type Pendiente = {
  id: number; titulo: string; importe: number | null; para: 'recepcion' | 'duena'; responsable: string | null; responsable_id: string | null
  tipo: 'verificar_pago' | 'pago_a_resolver' | 'aprobar_devolucion' | 'devolucion_fallida' | 'devolver_en_terminal' | 'devuelto_afuera' | 'contracargo' | 'diferencia_caja' | 'faltas_fijo'
  vence_at: string | null; creado_at: string; devolucion_id: string | null; error: string | null; compra: (Compra & { telefono: string }) | null
}
export type Caja = {
  dia: string; hoy: string; medios: { medio: Medio; esperado: number }[]
  movimientos: { id: string; at: string; tipo: 'cobro' | 'devolucion'; medio: Medio; importe: number; codigo: string; titular: string; se_juega: string; comprobante: string | null }[]
  cierre: { por: string; at: string; nota: string | null; renglones: { medio: Medio; esperado: number; contado: number; diferencia: number }[] } | null
}
export type Miembro = { usuario: string; nombre: string; rol: Rol; activo: boolean; puede_devolver: boolean; tope_devolucion: number | null }

/** Toda respuesta que no es 2xx trae { error: código, ...datos }. Un código que no está acá se muestra con el texto general. */
export const ERRORES: Record<string, string> = {
  ocupado: 'Ese horario lo acaba de tomar otra persona. Elegí otro.',
  cambio_el_precio: 'El precio cambió. Revisalo antes de seguir.',
  cambio_la_fecha: 'Las fechas cambiaron recién: alguien tomó un lugar. No se cobró nada. Revisalas antes de seguir.',
  paso_el_plazo: 'Ya pasó el plazo para pagar esta fecha.',
  tarde_para_cambiar: 'Ya es tarde para cambiar esta fecha. Se cambia avisando antes.',
  se_paga_en_recepcion: 'Recepción está cobrando esta fecha en este momento.',
  fuera_de_fecha: 'Esa fecha no está disponible.',
  ya_empezo: 'Ese turno ya empezó o ya terminó.',
  datos_invalidos: 'Revisá los datos: falta algo o no es válido.',
  telefono_invalido: 'Escribí el celular con código de área, sin 0 ni 15.',
  demasiadas_reservas: 'Ya tenés reservas sin pagar. Pagalas o esperá unos minutos.',
  demasiados_intentos: 'Demasiados intentos seguidos. Esperá un minuto y probá de nuevo.',
  no_existe: 'No encontramos esa compra.',
  vencida: 'Se terminaron los 10 minutos para pagar.',
  ya_no_se_puede: 'Ya no se puede: pasó el tiempo para aceptar.',
  sin_cuenta_de_cobro: 'Los pagos en línea todavía no están conectados.',
  sin_configurar: 'El sistema de reservas todavía no está conectado.',
  sin_acceso: 'Tu cuenta no tiene acceso al Panel.',
  sin_permiso: 'Tu usuario no puede hacer esto. Pedíselo a la dueña.',
  entrar_de_nuevo: 'Se cerró la sesión. Entrá de nuevo.',
  no_coincide: 'El correo o la contraseña no coinciden.',
  codigo_malo: 'El código no es correcto o ya venció.',
  cupon_invalido: 'Completá terminal, lote, cupón y fecha.',
  cupon_repetido: 'Ese cupón ya está anotado en otro turno.',
  importe_distinto: 'El importe no coincide con el del turno.',
  falta_el_motivo: 'Escribí el motivo.',
  falta_la_explicacion: 'Escribí qué pasó con la diferencia.',
  falta_el_comprobante: 'Escribí el número de comprobante.',
  no_se_puede_cancelar: 'Este turno no se puede cancelar en su estado actual.',
  no_se_puede_mover: 'Solo se puede cambiar un turno confirmado y pago.',
  no_corresponde: 'Eso ya cambió. Actualizá la pantalla.',
  ya_se_decidio: 'Esta devolución ya se decidió.',
  ya_no_esta: 'Alguien ya resolvió esta tarea.',
  ya_estaba_cerrada: 'La caja de ese día ya está cerrada.',
  sin_venta_en_recepcion: 'La venta en recepción está desactivada.',
  no_te_podes_sacar: 'No podés quitarte tu propio acceso.',
  correo_usado: 'Ya hay una cuenta con ese correo.',
}
export const textoError = (codigo: string) => ERRORES[codigo] ?? 'Algo falló. Probá de nuevo en un momento.'
