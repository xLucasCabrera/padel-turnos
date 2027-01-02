# Turno único de punta a punta

Elegir horario, pagarlo en Mercado Pago, confirmarlo, devolverlo y cerrar el día. No incluye turnos fijos, clases, gimnasio ni carta por QR.

| Dónde | Qué hace |
|---|---|
| `supabase/migrations/` | Tablas y **todas las reglas**. La base decide si queda lugar y si algo está pagado |
| `servidor/` | Worker de Cloudflare: guarda las claves, habla con Mercado Pago y llama a la base |
| `servidor/acuerdo.ts` | Los datos que se pasan pantallas y servidor, y los textos de error |
| `src/real/` | Las pantallas `/turno/` y `/personal/` |
| `pruebas/` | Base real descartable, con Supabase y Mercado Pago simulados |

## Probar en la compu

Hace falta PostgreSQL 15 o más nuevo instalado (o `PG_URL` apuntando a uno vacío).

```bash
npm test        # reglas de la base y servidor
npm run local   # todo andando, con pagos simulados; muestra las direcciones y los usuarios
```

## Cómo se confirma un pago

1. La base guarda el horario 10 minutos, antes de abrir el pago. Una restricción impide que dos ocupaciones de la misma cancha se crucen.
2. El aviso de Mercado Pago solo dice qué orden mirar. El servidor la consulta y la base controla cuenta, código, moneda e importe.
3. Cada minuto se revisan los cobros vencidos. Antes de soltar un horario se cancela la orden, así no se puede pagar después.
4. Si Mercado Pago no responde o deja el pago en proceso, el horario no se vende: pasa a Pendientes y la persona ve que no tiene que pagar de nuevo.
5. Un pago que llega tarde se confirma si el horario sigue libre, se ofrece si ya se avisó que lo perdió, o se devuelve una sola vez.
6. Un pago ya confirmado se controla una vez por día durante 30 días y una por semana hasta los 180, por si lo devuelven desde la cuenta de Mercado Pago o lo desconocen y el aviso se pierde. Una devolución parcial solo avisa: no se anota sola en la caja.

Elegido por nosotros, se cambia en `club.ajustes` o en la migración: 30 minutos para aceptar un pago tardío, hasta 2 reservas sin pagar por teléfono.

## Conectarlo (Worker `padel-turnos-pruebas`)

Publicar: `npm run build` y `npx wrangler deploy --env pruebas`. Las claves se cargan en Cloudflare, en Variables and Secrets. Nunca en el repositorio ni en el chat.

| Variable | Tipo |
|---|---|
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` | Texto |
| `SUPABASE_SECRET_KEY` (la nueva, `sb_secret_…`) | Secret |
| `MP_ACCESS_TOKEN` (de prueba) | Secret |
| `MP_WEBHOOK_SECRET` | Secret |
| `MP_VENCE` (opcional, `PT10M`) | Texto. Mercado Pago no documenta el mínimo; si rechaza 10 minutos, se sube acá |

Aviso de Mercado Pago, evento Order: `https://<worker>/api/mp/aviso`.

Una sola vez, en el SQL de Supabase, después de crear el usuario de la dueña en Authentication (y con los registros públicos apagados):

```sql
update club.vendedores set cuenta_mp = '<User ID de la cuenta que cobra>' where id = 'prueba';
insert into club.personal (usuario, nombre, rol) select id, 'Vivi', 'duena' from auth.users where email = '<correo>';
```

El resto del equipo lo suma la dueña desde el Panel.

## Falta comprobar con cuentas reales

Ya comprobado con cuentas de prueba (30/12/2026): órdenes de 10 minutos, vencimiento, pago aprobado sin aviso, rechazo (titular SECU) y reintento en la misma reserva, devolución total y cierre del día. Los rechazos necesitan `capture_mode: automatic`: con `automatic_async` quedaban en proceso.

- El aviso y su firma, condición para cobrar de verdad.
- Falla conocida, reproducida el 30/12/2026: si la dueña rechaza la devolución de un turno que canceló el club (o de un pago a resolver), la persona queda sin turno y sin plata, no queda pendiente y ya no se puede aprobar. Hay que corregirla en una migración nueva antes de abrir; falta decidir si el rechazo se permite.
- Cambiar un turno de cancha o de día, y cerrar una cancha, con un turno real de prueba. Un horario con turno no se cierra: si ese turno se cancela, vuelve a la venta (la pantalla lo avisa).
- Que la pantalla de pago no ofrezca efectivo.
- Un contracargo y una devolución parcial: están probados solo con Mercado Pago simulado.
- Qué código da cuando no alcanza el saldo para devolver.
- Una compra pagada con dos medios.
- El recorrido desde Instagram en Android y iPhone.

## Antes de abrir

- Prender en Supabase la protección contra contraseñas filtradas ("Leaked password protection", en Auth, proveedor Email). [Pide el plan Pro](https://supabase.com/docs/guides/auth/password-security). Mientras tanto, contraseñas largas y que no se usen en otro lado.
