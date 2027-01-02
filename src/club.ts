import { waLink } from './ui'

/* Datos del club que se ven en la web. SON DE EJEMPLO (pedido de Lucas): cuando Vivi pase los reales, se cambian solo acá.
 * El 11 5555-0146 es un número ficticio: no le llega a nadie. */
export const CLUB = {
  name: 'Nexo 46',
  example: true, // true = la web aclara "datos de ejemplo" al lado del contacto
  address: 'Av. del Pádel 460',
  mapUrl: 'https://www.google.com/maps/search/?api=1&query=Av.%20del%20P%C3%A1del%20460',
  whatsapp: '11 5555-0146',
  instagram: 'nexo46.padel',
  hours: 'Todos los días de 8 a 23',
  web: 'https://padel-turnos.nexo46.workers.dev/', // a dónde llevan los QR de las mesas
  open: [8, 23], // las mismas horas, en números: de acá sale «Abierto ahora»
}
export const clubWa = (text: string) => waLink(CLUB.whatsapp, text)
export const clubIg = `https://www.instagram.com/${CLUB.instagram}/`

/* Feriados en los que conviene confirmar si el club abre. */
const HOLIDAYS: Record<string, string> = { '12-24': 'Nochebuena', '12-25': 'Navidad', '12-31': 'fin de año', '01-01': 'Año Nuevo' }
export const holidayOf = (date: string) => HOLIDAYS[date.slice(5)] ?? ''
