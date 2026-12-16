/**
 * F2 — disparo de notificações na criação de um evento.
 *
 * Dois gatilhos independentes (prometidos na F5, viabilizados pela F2):
 * - **Área de interesse** (`evento_interesse`): militantes com o interesse
 *   marcado no perfil, quando o admin marca a área do evento.
 * - **Proximidade** (`evento_proximidade`): militantes com localização a até
 *   200 km do evento (haversine; o mesmo raio descrito na F5).
 *
 * Quem já recebeu por área não recebe a de proximidade duplicada. O próprio
 * organizador é excluído. **Nunca quebra a criação do evento**: qualquer
 * falha é logada e ignorada.
 */

import { query } from './db.js'
import { logger } from './logger.js'
import { notify } from './notifications.js'

/** Raio (km) que define "imediações" do militante — o mesmo da F5. */
const RAIO_PROXIMIDADE_KM = 200

export interface EventoParaNotificacao {
  eventId: string
  title: string
  city: string
  startsAt: string
  areaSlug?: string | null
  lat: number
  lng: number
  organizerId: string
}

export async function notificarMilitantesSobreEvento(evento: EventoParaNotificacao): Promise<void> {
  try {
    // 1. Interessados na área do evento (exceto o organizador).
    const porArea = new Set<string>()
    if (evento.areaSlug) {
      const interessados = await query<{ member_id: string }>(
        `SELECT mi.member_id
           FROM member_interests mi
           JOIN members m ON m.id = mi.member_id
          WHERE mi.area_slug = $1
            AND m.deleted_at IS NULL
            AND mi.member_id <> $2`,
        [evento.areaSlug, evento.organizerId],
      )
      for (const row of interessados) {
        porArea.add(row.member_id)
        await notify(row.member_id, {
          type: 'evento_interesse',
          payload: {
            eventTitle: evento.title,
            city: evento.city,
            startsAt: evento.startsAt,
            area: evento.areaSlug,
          },
          url: `/eventos/${evento.eventId}`,
        })
      }
    }

    // 2. Imediações (200 km) — quem ainda não recebeu a notificação por área.
    const proximos = await query<{ id: string }>(
      `SELECT id
         FROM members
        WHERE deleted_at IS NULL
          AND lat IS NOT NULL
          AND lng IS NOT NULL
          AND id <> $3
          AND (6371 * acos(least(1,
                cos(radians($1)) * cos(radians(lat)) * cos(radians(lng) - radians($2))
                + sin(radians($1)) * sin(radians(lat))
              ))) <= $4`,
      [evento.lat, evento.lng, evento.organizerId, RAIO_PROXIMIDADE_KM],
    )
    for (const row of proximos) {
      if (porArea.has(row.id)) continue
      await notify(row.id, {
        type: 'evento_proximidade',
        payload: {
          eventTitle: evento.title,
          city: evento.city,
          startsAt: evento.startsAt,
        },
        url: `/eventos/${evento.eventId}`,
      })
    }
  } catch (error) {
    logger.error('eventNotifications: falha ao notificar militantes', {
      eventId: evento.eventId,
      error: error instanceof Error ? error.message : String(error),
    })
  }
}
