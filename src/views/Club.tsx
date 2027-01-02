import { AtSign, MapPin, MessageCircle } from 'lucide-react'
import { CLUB, clubIg, clubWa } from '../club'
import { AVISO_H } from '../store'

/** Link al WhatsApp del club, para cada lugar donde la web dice «el club». */
export function ClubLink({ text, children = 'escribile al club por WhatsApp' }: { text: string; children?: React.ReactNode }) {
  return <a className="r22-link" href={clubWa(text)} target="_blank" rel="noreferrer">{children}</a>
}

/** Dónde queda, horario y cómo escribirles. */
export function ClubContact({ text = 'Hola, tengo una consulta.' }: { text?: string }) {
  return (
    <div className="r22-club">
      <p className="r22-club-w"><strong>{CLUB.address}</strong><span>{CLUB.hours}</span></p>
      <div className="r22-club-l">
        <a href={CLUB.mapUrl} target="_blank" rel="noreferrer"><MapPin size={18} aria-hidden /> Cómo llegar</a>
        <a href={clubWa(text)} target="_blank" rel="noreferrer"><MessageCircle size={18} aria-hidden /> Escribinos</a>
        <a href={clubIg} target="_blank" rel="noreferrer"><AtSign size={18} aria-hidden /> Instagram</a>
      </div>
      {CLUB.example && <small className="r22-club-e">Dirección, horario y contacto de ejemplo.</small>}
    </div>
  )
}

/** Las preguntas de siempre, plegadas. `group`: el nombre del titular, si se mira desde un turno. */
export function ClubFaq({ hours, release, group, schedule }: { hours: number; release: boolean; group?: string; schedule?: string }) {
  return (
    <section className="r22-faq" data-anim aria-label="Preguntas">
      <h2>Preguntas</h2>
      <details>
        <summary>¿Y si una semana no puedo jugar?</summary>
        <p>Si ya está paga y avisás {AVISO_H} h antes, la pasás a otro día desde esa misma fecha, acá arriba. Con menos tiempo, <ClubLink text={`Hola, soy ${group ?? 'titular de un turno fijo'} y hay una fecha que no puedo jugar.`}>escribile al club</ClubLink>. Si la cancelás, se pierde y no se devuelve la plata.</p>
      </details>
      <details>
        <summary>¿Pierdo el turno si no pago una fecha?</summary>
        <p>{release
          ? `No. Si ${hours} h antes la fecha no está paga, se libera solo esa. La semana siguiente el horario sigue siendo tuyo.`
          : `No. Si ${hours} h antes no está paga, la debés vos, y el horario sigue siendo tuyo.`}</p>
      </details>
      <details>
        <summary>¿Cómo dejo el turno fijo?</summary>
        <p>Le avisás al club por WhatsApp y el horario queda libre. Lo que ya pagaste no se devuelve.</p>
        {group && <a className="btn btn-ghost-dark" href={clubWa(`Hola, soy ${group}${schedule ? ` (${schedule})` : ''} y quiero dejar mi turno fijo.`)} target="_blank" rel="noreferrer"><MessageCircle size={18} /> Dejar el turno fijo</a>}
      </details>
      <ClubContact text={group ? `Hola, soy ${group}. Tengo una consulta por mi turno fijo.` : undefined} />
    </section>
  )
}
