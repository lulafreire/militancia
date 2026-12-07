// @vitest-environment node
/**
 * Suíte de integração front ↔ API real (sprint B7.6).
 *
 * Sobe a API verdadeira — o mesmo `createApiHandler` da Vercel — num servidor local
 * e chama os **serviços reais do front** (`VITE_USE_MOCKS=false`, `apiClient` → `fetch`),
 * validando contrato, parse do zod e autorização de ponta a ponta contra um Postgres
 * de verdade. É o antídoto contra a classe de bugs que o mock esconde: respostas
 * `null` em opcionais, mensagens de erro engolidas e formatos fora do contrato.
 *
 * Opt-in por `DATABASE_URL`: sem a variável todo o bloco é pulado, e o `npm test`
 * comum nem enxerga estes arquivos (o `include` do modo `integration` isola
 * `tests/integration`) — por isso o CI continua verde sem banco.
 *
 * Use SEMPRE um banco de TESTE (ex.: branch do Neon), nunca produção. A suíte cria
 * os próprios dados (e-mail marcado por timestamp) e os apaga no `afterAll` (posts,
 * evento, RSVPs, auditoria, tentativas de login e a própria conta):
 *
 *   $env:DATABASE_URL="postgresql://..." # banco de TESTE já migrado
 *   npm run test:integration
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createServer, type Server } from 'node:http'

import { createApiHandler } from '../../server/app.js'
import { closePool, query } from '../../server/lib/db.js'
import { sendWebResponse, toWebRequest } from '../../server/lib/httpAdapter.js'
import { appConfig } from '@/core/config/appConfig'
import { fetchProfile, login, logout, register } from '@/core/services/auth.service'
import { isHttpError, type HttpError } from '@/core/services/httpError'
import { useAuthStore } from '@/core/stores/auth.store'
import { fetchDirectoryMembers } from '@/features/directory/services/directory.service'
import {
  addComment,
  createPost,
  deletePost,
  fetchFeed,
  toggleLike,
  updatePost,
} from '@/features/feed/services/feed.service'
import {
  cancelEventRsvp,
  confirmEventRsvp,
  createEvent,
  createPublicRsvp,
  fetchEvent,
  fetchEventAttendees,
  fetchEventsPage,
  fetchPublicEvent,
} from '@/features/events/services/events.service'
import {
  changePassword,
  exportPersonalData,
  fetchNotificationPreferences,
  setNotificationPreferences,
  updateAvatar,
  updateProfile,
} from '@/features/profile/services/profile.service'
import { uploadImage } from '@/core/services/mediaStorage.service'
import { apiClient } from '@/core/services/api.client'

/** Porta do servidor local — deve bater com `VITE_API_BASE_URL` do modo integration. */
const PORT = 4318
const API = `http://127.0.0.1:${PORT}/api`

/** PNG 1×1 válido, para o upload de avatar (mesmo data URL usado nos E2E). */
const AVATAR_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

/** Bytes decodificados do `AVATAR_PNG` — para comparar com o que o storage devolve. */
const PNG_FIXTURE = Buffer.from(AVATAR_PNG.slice(AVATAR_PNG.indexOf(';base64,') + 8), 'base64')

const stamp = Date.now()
const memberName = 'Integração B76'
const memberEmail = `it-b76-${stamp}@example.org`
const memberPassword = `Senha-Integracao-${stamp}!`
const publicRsvpEmail = `it-b76-rsvp-${stamp}@example.org`

const handleApi = createApiHandler()
let server: Server | undefined
let memberId = ''
let postId = ''
let eventId = ''
let eventPublicToken = ''

/** Executa `run` e devolve o `HttpError` lançado — falha se não for erro HTTP. */
async function expectHttpError(run: () => Promise<unknown>): Promise<HttpError> {
  let caught: unknown
  try {
    await run()
  } catch (error) {
    caught = error
  }
  expect(isHttpError(caught)).toBe(true)
  return caught as HttpError
}

describe.runIf(Boolean(process.env.DATABASE_URL))('front ↔ API real (B7.6)', () => {
  beforeAll(async () => {
    // Tokens de acesso exigem segredo ≥ 32 caracteres. O `test.env` do modo
    // integration já o define; aqui fica a rede de segurança para execução manual.
    process.env.SESSION_SECRET ??= 'segredo-de-teste-de-integracao-32-chars!'

    // Falha cedo e com mensagem acionável: sem `--mode integration` o MODE='test'
    // do Vitest força mocks e esta "integração" testaria mock contra mock.
    if (appConfig.useMocks || appConfig.apiBaseUrl !== API) {
      throw new Error(
        `Ambiente errado (useMocks=${appConfig.useMocks}, apiBaseUrl=${appConfig.apiBaseUrl}; ` +
          `esperado false/${API}). Rode \`npm run test:integration\`, não \`vitest\` solto.`,
      )
    }

    // API em processo: o mesmo handler da Vercel, servido por `node:http`.
    const active = createServer((req, res) => {
      void (async () => {
        try {
          const request = await toWebRequest(req)
          const response = await handleApi(request)
          await sendWebResponse(res, response)
        } catch (error) {
          res.statusCode = 500
          res.setHeader('content-type', 'application/json')
          res.end(
            JSON.stringify({ message: error instanceof Error ? error.message : String(error) }),
          )
        }
      })()
    })
    server = active
    await new Promise<void>((resolve, reject) => {
      active.once('error', reject)
      active.listen(PORT, '127.0.0.1', resolve)
    })

    // Banco acessível...
    const health = (await fetch(`${API}/health`).then((response) => response.json())) as {
      database?: string
      databaseError?: string
    }
    if (health.database !== 'ok') {
      throw new Error(
        `health database=${health.database ?? 'desconhecido'}: ${health.databaseError ?? ''} — ` +
          'aponte DATABASE_URL para um banco de TESTE acessível.',
      )
    }
    // ...e migrado.
    try {
      await query('SELECT id FROM members LIMIT 1')
    } catch (error) {
      throw new Error('Banco sem schema — rode `npm run db:migrate` no banco de TESTE.', {
        cause: error,
      })
    }

    const session = await register({
      name: memberName,
      email: memberEmail,
      password: memberPassword,
      consent: true,
    })
    memberId = session.member.id
    useAuthStore.getState().setSession(session)

    // Eventos exigem papel admin/coordenador.
    await query(`UPDATE members SET role = 'coordenador' WHERE id = $1`, [memberId])
  })

  it('login devolve a sessão e /auth/me revalida o titular', async () => {
    const session = await login({ email: memberEmail, password: memberPassword })
    expect(session.member.id).toBe(memberId)
    useAuthStore.getState().setSession(session)

    const profile = await fetchProfile(memberId)
    expect(profile.id).toBe(memberId)
    expect(profile.email).toBe(memberEmail)
  })

  it('senha errada expõe a mensagem do servidor na UI (paridade de UX)', async () => {
    const error = await expectHttpError(() =>
      login({ email: memberEmail, password: 'senha-errada-qualquer' }),
    )
    expect(error.response?.status).toBe(401)
    expect(error.message).toBe('E-mail ou senha inválidos.')
  })

  it('diretório lista o membro novo — city vazia não quebra o parse', async () => {
    const page = await fetchDirectoryMembers({ q: memberName })
    expect(page.items.some((member) => member.id === memberId)).toBe(true)
    // As facetas agregam membros ainda sem onboarding (`city: ''`) — o contrato aceita.
    expect(page.facets.cities.length).toBeGreaterThan(0)
  })

  it('feed: publica, curte, comenta, edita e exclui', async () => {
    const post = await createPost(memberId, {
      content: `Publicação da integração B7.6 (${stamp})`,
    })
    postId = post.id
    expect(post.authorId).toBe(memberId)
    expect(post.likes).toBe(0)

    const feed = await fetchFeed(memberId)
    expect(feed.some((item) => item.id === postId)).toBe(true)

    const liked = await toggleLike(postId, memberId)
    expect(liked.likes).toBe(1)
    expect(liked.likedByMe).toBe(true)

    const commented = await addComment(postId, memberId, 'Comentário da integração B7.6.')
    expect(commented.comments).toHaveLength(1)

    const edited = await updatePost(postId, memberId, {
      content: `Editada na integração (${stamp})`,
    })
    expect(edited.content).toContain('Editada na integração')

    await deletePost(postId, memberId)
    const after = await fetchFeed(memberId)
    expect(after.some((item) => item.id === postId)).toBe(false)
  })

  it('eventos: criação, RSVP devolvendo Event, inscritos e listagem', async () => {
    const event = await createEvent({
      title: `Assembleia da Integração ${stamp}`,
      description: 'Evento criado pela suíte de integração B7.6.',
      address: 'Rua da Integração, 42',
      city: 'São Paulo',
      state: 'SP',
      lat: -23.5505,
      lng: -46.6333,
      startsAt: new Date(Date.now() + 7 * 86_400_000).toISOString(),
      capacity: 50,
      category: 'assembleia',
      timezone: 'America/Sao_Paulo',
    })
    eventId = event.id
    eventPublicToken = event.publicToken
    expect(event.status).toBe('scheduled')
    expect(event.hasRsvp).toBe(false)

    const found = await fetchEvent(eventId, memberId)
    expect(found.id).toBe(eventId)

    // Contrato: o RSVP devolve o `Event` atualizado — não um aviso solto.
    const withRsvp = await confirmEventRsvp(eventId, memberId)
    expect(withRsvp.hasRsvp).toBe(true)

    const attendees = await fetchEventAttendees(eventId)
    expect(
      attendees.some(
        (attendee) =>
          attendee.source === 'member' &&
          attendee.name === memberName &&
          attendee.status === 'confirmed',
      ),
    ).toBe(true)

    const page = await fetchEventsPage(memberId, { q: `Assembleia da Integração ${stamp}` })
    expect(page.items.some((item) => item.id === eventId)).toBe(true)
  })

  it('página pública de RSVP funciona sem login', async () => {
    const before = await fetchPublicEvent(eventPublicToken)
    expect(before.id).toBe(eventId)
    // Observador anônimo não tem RSVP, mesmo com o membro inscrito no evento.
    expect(before.hasRsvp).toBe(false)

    const rsvp = await createPublicRsvp(eventPublicToken, {
      name: 'Visitante da Integração',
      email: publicRsvpEmail,
      consent: true,
    })
    expect(rsvp.eventId).toBe(eventId)
    expect(rsvp.consentVersion).toBe('2026-11-01')

    const duplicated = await expectHttpError(() =>
      createPublicRsvp(eventPublicToken, {
        name: 'Visitante da Integração',
        email: publicRsvpEmail,
        consent: true,
      }),
    )
    expect(duplicated.response?.status).toBe(409)
    expect(duplicated.message).toBe('Este e-mail já está confirmado para este evento.')

    const after = await fetchPublicEvent(eventPublicToken)
    expect(after.rsvpCount).toBe(before.rsvpCount + 1)
  })

  it('perfil: bio, avatar, preferências e exportação LGPD', async () => {
    const updated = await updateProfile(memberId, {
      name: memberName,
      bio: 'Perfil preenchido pela suíte de integração B7.6.',
      city: 'São Paulo',
      state: 'SP',
      lat: -23.5505,
      lng: -46.6333,
      mapPrecision: 'approx',
    })
    expect(updated.bio).toContain('suíte de integração')
    expect(updated.onboardingCompleted).toBe(true)

    // Desde a C1 o avatar é gravado no storage (`media`) e a URL pública volta
    // no lugar do data URL (as respostas deixam de carregar o base64).
    const withAvatar = await updateAvatar(memberId, AVATAR_PNG)
    expect(withAvatar.avatarUrl).toMatch(
      new RegExp(`^${API.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/media/[0-9a-f]{64}$`),
    )
    const arquivo = await fetch(withAvatar.avatarUrl as string)
    expect(arquivo.status).toBe(200)
    expect(Buffer.from(await arquivo.arrayBuffer()).equals(PNG_FIXTURE)).toBe(true)

    // Paridade de contrato: sem foto a chave é OMITIDA, nunca `null`.
    const withoutAvatar = await updateAvatar(memberId)
    expect(withoutAvatar.avatarUrl).toBeUndefined()

    const prefs = await fetchNotificationPreferences(memberId)
    expect(prefs.pushEnabled).toBe(false) // opt-in padrão desligado
    const enabled = await setNotificationPreferences(memberId, true)
    expect(enabled.pushEnabled).toBe(true)
    await setNotificationPreferences(memberId, false) // restaura o default

    const exported = await exportPersonalData(memberId)
    expect(exported.member.id).toBe(memberId)
    expect(exported.events.some((item) => item.id === eventId)).toBe(true)
    expect(exported.rsvps.some((item) => item.eventId === eventId)).toBe(true)
  })

  it('mídia: upload devolve URL pública e o arquivo é servido sem login (C1)', async () => {
    const url = await uploadImage(AVATAR_PNG, 'integracao-c1.png')
    expect(url).toMatch(new RegExp(`^${API.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/media/[0-9a-f]{64}$`))

    // O `<img>` carrega a URL sem cabeçalho de autorização — o arquivo é público.
    const response = await fetch(url)
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('image/png')
    expect(response.headers.get('cache-control')).toContain('immutable')
    const bytes = Buffer.from(await response.arrayBuffer())
    expect(bytes.equals(PNG_FIXTURE)).toBe(true)

    // Paridade de ponta a ponta: a URL do storage funciona como foto de publicação.
    const post = await createPost(memberId, { content: 'C1: foto via POST /media', imageUrls: [url] })
    postId = post.id
    const feed = await fetchFeed(memberId)
    const publicado = feed.find((item) => item.id === postId)
    expect(publicado?.imageUrls).toContain(url)
    await deletePost(postId, memberId)
    postId = ''
  })

  it('push: registra, atualiza e remove a assinatura (C3)', async () => {
    // O fluxo real (PushManager) exige navegador; aqui o contrato direto é
    // exercitado com um endpoint de push service simulado.
    const endpoint = `https://fcm.googleapis.com/fcm/send/it-c3-${stamp}`
    const keys = { p256dh: `p256dh-${stamp}`, auth: `auth-${stamp}` }

    const primeira = await apiClient.post('/push/subscriptions', { endpoint, keys })
    expect(primeira.status).toBe(201)

    // Reenviar o mesmo endpoint atualiza a assinatura (upsert), não duplica.
    const segunda = await apiClient.post('/push/subscriptions', {
      endpoint,
      keys: { p256dh: `p256dh-novo-${stamp}`, auth: keys.auth },
    })
    expect(segunda.status).toBe(201)
    const storage = await query<{ p256dh: string; user_agent: string | null }>(
      `SELECT p256dh, user_agent FROM push_subscriptions WHERE endpoint = $1`,
      [endpoint],
    )
    expect(storage).toHaveLength(1)
    expect(storage[0].p256dh).toBe(`p256dh-novo-${stamp}`)

    const removida = await apiClient.delete('/push/subscriptions', { data: { endpoint } })
    expect(removida.status).toBe(204)
    const deNovo = await apiClient.delete('/push/subscriptions', { data: { endpoint } })
    expect(deNovo.status).toBe(204) // idempotente
  })

  it('capacidade atômica: RSVP de membro e público em paralelo — só um ocupa a vaga (C2.1)', async () => {
    const evento = await createEvent({
      title: `Vaga única da Integração ${stamp}`,
      description: 'Evento de capacidade 1 para provar a atomicidade do RSVP.',
      address: 'Rua da Vaga Única, 1',
      city: 'São Paulo',
      state: 'SP',
      lat: -23.5505,
      lng: -46.6333,
      startsAt: new Date(Date.now() + 8 * 86_400_000).toISOString(),
      capacity: 1,
      category: 'assembleia',
      timezone: 'America/Sao_Paulo',
    })

    // Duas confirmações correndo ao mesmo tempo: o lock da linha do evento
    // serializa. O vencedor ocupa a única vaga; o perdedor leva 409 (público)
    // ou entra na fila de espera (membro, C2.3) — nunca há overbooking.
    const [membro, publico] = await Promise.allSettled([
      confirmEventRsvp(evento.id, memberId),
      createPublicRsvp(evento.publicToken, {
        name: 'Corredor da Integração',
        email: `it-c21-${stamp}@example.org`,
        consent: true,
      }),
    ])

    expect(membro.status).toBe('fulfilled') // o membro nunca mais leva 409: ou confirma, ou entra na fila
    if (membro.status !== 'fulfilled') throw new Error('RSVP do membro deveria ter resolvido')
    const publicoOk = publico.status === 'fulfilled'
    if (publicoOk) {
      // O público levou a vaga: o membro foi para a fila.
      expect(membro.value.hasWaitlist).toBe(true)
    } else {
      expect(isHttpError(publico.reason) && publico.reason.response?.status === 409).toBe(true)
      expect(membro.value.hasRsvp).toBe(true)
    }

    // Estado final no banco: 1 ocupação (RSVP confirmado ou RSVP público), nunca 2.
    const ocupacao = await query<{ n: number }>(
      `SELECT ((SELECT COUNT(*) FROM rsvps WHERE event_id = $1 AND status = 'confirmed')
            + (SELECT COUNT(*) FROM public_rsvps WHERE event_id = $1))::int AS n`,
      [evento.id],
    )
    expect(ocupacao[0]?.n).toBe(1)
  })

  it('fila de espera: lotado entra na fila e sai sem promover (C2.3)', async () => {
    const evento = await createEvent({
      title: `Fila de espera da Integração ${stamp}`,
      description: 'Capacidade 1 ocupada pelo RSVP público — o membro vai para a fila.',
      address: 'Rua da Fila, 2',
      city: 'São Paulo',
      state: 'SP',
      lat: -23.5505,
      lng: -46.6333,
      startsAt: new Date(Date.now() + 9 * 86_400_000).toISOString(),
      capacity: 1,
      category: 'formacao',
      timezone: 'America/Sao_Paulo',
    })

    // O público ocupa a única vaga.
    await createPublicRsvp(evento.publicToken, {
      name: 'Ocupante da Integração',
      email: `it-c23-${stamp}@example.org`,
      consent: true,
    })

    // Membro lotado → fila (resposta continua sendo o `Event`).
    const naFila = await confirmEventRsvp(evento.id, memberId)
    expect(naFila.hasWaitlist).toBe(true)
    expect(naFila.waitlistCount).toBe(1)

    // Sai da fila: sem promoção (o ocupante é público e não sai).
    const fora = await cancelEventRsvp(evento.id, memberId)
    expect(fora.hasWaitlist).toBe(false)
    expect(fora.waitlistCount).toBe(0)
  })

  it('geocode: proxy exige token e valida a consulta (C6)', async () => {
    // Sem token: 401 (o browser nunca fala com o provedor direto).
    const semToken = await fetch(`${API}/geocode/search?q=praca%20da%20se`)
    expect(semToken.status).toBe(401)

    // Com token mas consulta curta: 400 (contrato exige q >= 3).
    const token = useAuthStore.getState().token
    expect(token).toBeTruthy()
    const curta = await fetch(`${API}/geocode/search?q=ab`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    expect(curta.status).toBe(400)
    const corpo = (await curta.json()) as { code?: string }
    expect(corpo.code).toBe('validation_error')
  })

  it('troca de senha vale para um novo login', async () => {
    const novaSenha = `Nova-Senha-Integracao-${stamp}!`
    await changePassword(memberId, memberPassword, novaSenha)

    const session = await login({ email: memberEmail, password: novaSenha })
    expect(session.member.id).toBe(memberId)
    useAuthStore.getState().setSession(session)
  })

  it('logout encerra a sessão (204)', async () => {
    await expect(logout()).resolves.toBeUndefined()
  })

  afterAll(async () => {
    // Limpeza: a suíte não deixa resíduo no banco de teste.
    if (memberId) {
      const cleanups: Array<[string, unknown[]]> = [
        ['DELETE FROM content_reports WHERE reporter_id = $1', [memberId]],
        ['DELETE FROM audit_log WHERE actor_id_snapshot = $1', [memberId]],
        ['DELETE FROM posts WHERE author_id = $1', [memberId]],
        ['DELETE FROM events WHERE organizer_id = $1', [memberId]],
        ['DELETE FROM login_attempts WHERE email = $1', [memberEmail]],
        ['DELETE FROM members WHERE id = $1', [memberId]],
      ]
      for (const [sql, params] of cleanups) {
        try {
          await query(sql, params)
        } catch (error) {
          console.warn('B7.6: limpeza falhou:', sql, error)
        }
      }
    }

    const active = server
    if (active) {
      active.closeAllConnections()
      await new Promise<void>((resolve) => active.close(() => resolve()))
    }
    await closePool()
  })
})
