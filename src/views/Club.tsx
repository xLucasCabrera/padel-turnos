import { AtSign, MapPin, MessageCircle } from 'lucide-react'
import { CLUB, clubIg, clubWa } from '../club'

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

/** Las preguntas de siempre, plegadas. `owner`: quien mira es el titular, así que puede pedir la baja. */
export function ClubFaq({ hours, release, group, owner, schedule }: { hours: number; release: boolean; group?: string; owner?: boolean; schedule?: string }) {
  return (
    <section className="r22-faq" data-anim aria-label="Preguntas">
      <h2>Preguntas</h2>
      <details>
        <summary>¿Y si una semana no podemos jugar?</summary>
        <p>Quien no pueda toca «No voy» en esa fecha y pasa el link para que otro tome su lugar. Si no va nadie, <ClubLink text={`Hola, somos ${group ?? 'un grupo de turno fijo'} y hay una fecha que no podemos jugar.`}>avisale al club</ClubLink> lo antes posible.</p>
      </details>
      <details>
        <summary>¿Perdemos el turno si no pagamos una fecha?</summary>
        <p>{release
          ? `No. Si ${hours} h antes nadie pagó nada, se libera solo esa fecha. La semana siguiente el horario sigue siendo de ustedes.`
          : `No. Lo que falte pagar ${hours} h antes queda a nombre del titular, y el horario sigue siendo de ustedes.`}</p>
      </details>
      <details>
        <summary>¿Cómo dejamos el turno fijo?</summary>
        <p>El titular le avisa al club por WhatsApp y el horario queda libre para otro grupo.</p>
        {owner && <a className="btn btn-ghost-dark" href={clubWa(`Hola, soy titular de ${group}${schedule ? ` (${schedule})` : ''} y quiero dejar el turno fijo.`)} target="_blank" rel="noreferrer"><MessageCircle size={18} /> Dejar el turno fijo</a>}
      </details>
      <ClubContact text={group ? `Hola, soy de ${group}. Tengo una consulta.` : undefined} />
    </section>
  )
}
