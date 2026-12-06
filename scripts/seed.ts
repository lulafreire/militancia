// Seed do banco: carrega a base de demonstração (militantes, feed, eventos e
// histórico de engajamento) no Postgres.
//
// A mesma base que o front usa em modo mock (`src/mocks/data/*`) é gravada no
// banco, para que a API real devolva exatamente os mesmos dados na virada de
// `VITE_USE_MOCKS=false`.
//
// Uso:
//   npm run db:seed
//   SEED_PASSWORD=... npm run db:seed   # grava senha nas contas de demonstração
//   SEED_ADMIN_EMAIL=... npm run db:seed  # promove a conta indicada a `admin`
//
// O seed é **idempotente**: pode ser executado quantas vezes for preciso; cada
// linha é reescrita (upsert) sem duplicar registros. Ele **não** apaga dados:
// para uma base limpa, use um banco novo (ou rode o rollback da migração).
//
// A senha das contas de demonstração é **opt-in** (`SEED_PASSWORD`): sem essa
// variável o seed não toca em `password_hash` (e, portanto, não apaga a senha que
// já estava no banco). Sem senha, as contas de exemplo não conseguem entrar na
// API real — o login exige `password_hash`.
//
// A promoção a `admin` também é **opt-in** (`SEED_ADMIN_EMAIL`): sem a variável o
// seed não altera nenhum papel.
//
// Execução: Node 22 com *type stripping* (o script importa os seeds em
// TypeScript diretamente, sem etapa de build).

import pg from 'pg'
import { normalizeDatabaseUrl } from '../server/lib/database-url.mjs'
import { hashPassword } from '../server/lib/password.mjs'
import { membersSeed } from '../src/mocks/data/members.ts'
import { postsSeed } from '../src/mocks/data/posts.ts'
import { eventsSeed } from '../src/mocks/data/events.ts'
import { buildEngagementHistory } from '../src/mocks/data/engagement.ts'

const { Pool } = pg

/**
 * Versão do consentimento registrada nas linhas semeadas.
 *
 * É a mesma versão usada pelos RSVP públicos no mock (`PUBLIC_RSVP_CONSENT_VERSION`
 * em `src/mocks/db.ts`): a base de demonstração representa cadastros feitos
 * depois da vigência do termo vigente.
 */
const CONSENT_VERSION = '2026-11-01'

/** Número de linhas afetadas por operação (para o resumo final). */
const counters = { members: 0, posts: 0, comments: 0, events: 0, engagement: 0 }

/**
 * Senha das contas de demonstração.
 *
 * Vem da variável `SEED_PASSWORD` e **não tem valor padrão**: gravar uma senha fixa no
 * repositório colocaria uma credencial conhecida em produção. Sem a variável, o seed
 * apenas avisa e deixa as contas sem senha — o que era o estado anterior.
 */
function seedPassword(): string | undefined {
  const value = process.env.SEED_PASSWORD?.trim()
  return value && value.length > 0 ? value : undefined
}

/**
 * E-mail da conta que o seed promove a `admin`.
 *
 * Vem da variável `SEED_ADMIN_EMAIL` e **não tem valor padrão**: promover uma conta
 * fixa no repositório criaria um administrador conhecido em produção. Sem a variável,
 * o seed não altera nenhum papel.
 *
 * Serve para validar as operações de **organização** (gestão de eventos) contra a API
 * real sem depender do painel: a conta precisa existir, então ela é criada antes pelo
 * cadastro público (`POST /auth/register`).
 */
function seedAdminEmail(): string | undefined {
  const value = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase()
  return value && value.includes('@') ? value : undefined
}

/**
 * Grava a senha das contas de demonstração.
 *
 * Fica em um passo separado do *upsert* de membros para que a senha só seja tocada
 * quando explicitamente pedida — reexecutar o seed sem `SEED_PASSWORD` não apaga a
 * senha que já estava no banco.
 */
async function applySeedPassword(client, password) {
  const hash = hashPassword(password)
  const ids = membersSeed.map((member) => member.id)
  await client.query(`update members set password_hash = $1 where id = any($2)`, [hash, ids])
  return ids.length
}

/**
 * Promove a conta indicada a `admin`.
 *
 * A conta precisa existir (criada pelo cadastro público); se não existir, nada é
 * alterado — o seed não inventa contas nem senhas.
 */
async function applySeedAdmin(client, email) {
  const result = await client.query(
    `update members set role = 'admin', updated_at = now() where email = $1 and deleted_at is null`,
    [email],
  )
  return result.rowCount ?? 0
}

async function seedMembers(client) {
  for (const member of membersSeed) {
    await client.query(
      `insert into members (
         id, name, email, role, city, state, avatar_url, lat, lng, map_precision,
         engagement_points, bio, joined_at, onboarding_completed,
         consent_given_at, consent_version, email_verified_at, created_at, updated_at
       ) values (
         $1, $2, $3, $4, $5, $6, $7, $8, $9, $10,
         $11, $12, $13, $14,
         $15, $16, $17, $18, $19
       )
       on conflict (id) do update set
         name = excluded.name,
         email = excluded.email,
         role = excluded.role,
         city = excluded.city,
         state = excluded.state,
         avatar_url = excluded.avatar_url,
         lat = excluded.lat,
         lng = excluded.lng,
         map_precision = excluded.map_precision,
         engagement_points = excluded.engagement_points,
         bio = excluded.bio,
         joined_at = excluded.joined_at,
         onboarding_completed = excluded.onboarding_completed,
         consent_given_at = excluded.consent_given_at,
         consent_version = excluded.consent_version,
         email_verified_at = excluded.email_verified_at,
         updated_at = excluded.updated_at`,
      [
        member.id,
        member.name,
        member.email.toLowerCase(),
        member.role,
        member.city,
        member.state.toUpperCase(),
        member.avatarUrl ?? null,
        member.lat,
        member.lng,
        member.mapPrecision,
        member.engagementPoints,
        member.bio ?? null,
        member.joinedAt,
        member.onboardingCompleted,
        member.joinedAt,
        CONSENT_VERSION,
        member.joinedAt,
        member.joinedAt,
        member.joinedAt,
      ],
    )
    counters.members += 1
  }
}

async function seedPosts(client) {
  for (const post of postsSeed) {
    await client.query(
      `insert into posts (
         id, author_id, author_id_snapshot, content, status,
         likes_count, reports_count, edited_at, created_at, updated_at
       ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       on conflict (id) do update set
         author_id = excluded.author_id,
         author_id_snapshot = excluded.author_id_snapshot,
         content = excluded.content,
         status = excluded.status,
         likes_count = excluded.likes_count,
         reports_count = excluded.reports_count,
         edited_at = excluded.edited_at,
         updated_at = excluded.updated_at`,
      [
        post.id,
        post.authorId,
        post.authorId,
        post.content,
        post.status,
        post.likes,
        post.reportsCount,
        post.editedAt ?? null,
        post.createdAt,
        post.updatedAt,
      ],
    )
    counters.posts += 1

    // Imagens: a base de demonstração não tem fotos, mas o schema já suporta
    // até 4 por publicação.
    for (const [position, url] of (post.imageUrls ?? []).entries()) {
      await client.query(
        `insert into post_images (post_id, url, position) values ($1, $2, $3)
         on conflict (post_id, position) do update set url = excluded.url`,
        [post.id, url, position],
      )
    }

    for (const comment of post.comments) {
      await client.query(
        `insert into post_comments (id, post_id, author_id, author_id_snapshot, content, created_at)
         values ($1, $2, $3, $4, $5, $6)
         on conflict (id) do update set
           post_id = excluded.post_id,
           author_id = excluded.author_id,
           author_id_snapshot = excluded.author_id_snapshot,
           content = excluded.content`,
        [
          comment.id,
          post.id,
          comment.authorId,
          comment.authorId,
          comment.content,
          comment.createdAt,
        ],
      )
      counters.comments += 1
    }
  }
}

async function seedEvents(client) {
  for (const event of eventsSeed) {
    await client.query(
      `insert into events (
         id, title, description, address, city, state, lat, lng,
         starts_at, ends_at, capacity, base_rsvp_count, public_token, check_in_code,
         organizer_id, category, image_url, timezone, recurrence, status,
         created_at, updated_at
       ) values (
         $1, $2, $3, $4, $5, $6, $7, $8,
         $9, $10, $11, $12, $13, $14,
         $15, $16, $17, $18, $19, $20,
         $21, $22
       )
       on conflict (id) do update set
         title = excluded.title,
         description = excluded.description,
         address = excluded.address,
         city = excluded.city,
         state = excluded.state,
         lat = excluded.lat,
         lng = excluded.lng,
         starts_at = excluded.starts_at,
         ends_at = excluded.ends_at,
         capacity = excluded.capacity,
         base_rsvp_count = excluded.base_rsvp_count,
         public_token = excluded.public_token,
         check_in_code = excluded.check_in_code,
         organizer_id = excluded.organizer_id,
         category = excluded.category,
         image_url = excluded.image_url,
         timezone = excluded.timezone,
         recurrence = excluded.recurrence,
         status = excluded.status,
         updated_at = excluded.updated_at`,
      [
        event.id,
        event.title,
        event.description,
        event.address,
        event.city,
        event.state.toUpperCase(),
        event.lat,
        event.lng,
        event.startsAt,
        event.endsAt ?? null,
        event.capacity,
        event.rsvpCount,
        event.publicToken,
        event.checkInCode,
        event.organizerId ?? null,
        event.category,
        event.imageUrl ?? null,
        event.timezone,
        event.recurrence ? JSON.stringify(event.recurrence) : null,
        event.status,
        event.createdAt,
        event.updatedAt,
      ],
    )
    counters.events += 1
  }
}

async function seedEngagement(client) {
  for (const member of membersSeed) {
    for (const event of buildEngagementHistory(member)) {
      await client.query(
        `insert into engagement_events (id, member_id, type, occurred_at, quantity, reference_id)
         values ($1, $2, $3, $4, $5, $6)
         on conflict (id) do update set
           member_id = excluded.member_id,
           type = excluded.type,
           occurred_at = excluded.occurred_at,
           quantity = excluded.quantity,
           reference_id = excluded.reference_id`,
        [
          event.id,
          event.memberId,
          event.type,
          event.occurredAt,
          event.quantity ?? 1,
          event.referenceId ?? null,
        ],
      )
      counters.engagement += 1
    }
  }
}

async function main() {
  const connectionString = process.env.DATABASE_URL_DIRECT ?? process.env.DATABASE_URL
  if (!connectionString) {
    console.error('DATABASE_URL (ou DATABASE_URL_DIRECT) não configurada.')
    process.exitCode = 1
    return
  }

  const pool = new Pool({
    connectionString: normalizeDatabaseUrl(connectionString),
    max: 1,
    connectionTimeoutMillis: 15_000,
    application_name: 'militancia-seed',
  })
  const client = await pool.connect()

  try {
    await client.query('begin')
    await seedMembers(client)
    await seedPosts(client)
    await seedEvents(client)
    await seedEngagement(client)

    // A senha das contas demo é opt-in (`SEED_PASSWORD`): sem ela, as contas ficam sem
    // senha e não conseguem entrar — como antes desta sprint.
    const password = seedPassword()
    let passwordCount = 0
    if (password) {
      passwordCount = await applySeedPassword(client, password)
    }

    // A promoção a `admin` também é opt-in (`SEED_ADMIN_EMAIL`): sem a variável, o
    // seed não altera nenhum papel.
    const adminEmail = seedAdminEmail()
    let adminCount = 0
    if (adminEmail) {
      adminCount = await applySeedAdmin(client, adminEmail)
    }

    await client.query('commit')

    console.log(
      `seed aplicado: ${counters.members} militantes, ${counters.posts} publicações, ` +
        `${counters.comments} comentários, ${counters.events} eventos, ` +
        `${counters.engagement} eventos de engajamento.`,
    )
    if (passwordCount > 0) {
      console.log(
        `senha de demonstração aplicada às ${passwordCount} contas (variável SEED_PASSWORD).`,
      )
    } else {
      console.log(
        'nenhuma senha de demonstração aplicada: defina SEED_PASSWORD para que as contas ' +
          'de exemplo consigam entrar na API real.',
      )
    }
    if (adminEmail) {
      console.log(
        adminCount > 0
          ? `conta ${adminEmail} promovida a admin (variável SEED_ADMIN_EMAIL).`
          : `nenhuma conta promovida: ${adminEmail} não existe no banco.`,
      )
    }
  } catch (error) {
    await client.query('rollback')
    throw error
  } finally {
    client.release()
    await pool.end()
  }
}

main().catch((error) => {
  console.error('Falha ao aplicar o seed:', error.message)
  process.exitCode = 1
})
