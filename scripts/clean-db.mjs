// Limpeza do banco para início do piloto: apaga TODO o conteúdo gerado
// (publicações, imagens, curtidas, comentários, eventos, RSVPs, conversas do
// chat, interações, notificações, engajamento, denúncias, auditoria, mídia,
// push e cache de geocodificação) e mantém APENAS os cadastros preservados.
//
// Uso:
//   npm run db:clean               # simulacão (dry-run): só mostra o que apagaria
//   npm run db:clean -- --yes     # EXECUTA a limpeza (transação atômica)
//   npm run db:clean -- --yes --purge-auth  # também apaga sessões/tokens/logins
//
// Cadastros preservados (por e-mail OU nome, sem diferenciar maiúsculas):
//   * luizalbertofreire@gmail.com (Luiz Alberto Freire de Oliveira — titular)
//   * Gilberto Malaquias de Souza Neto
// Para preservar outras contas: --keep-email=a@b.c  --keep-name="Nome Completo"
//
// Conexão (igual ao `db:migrate`):
//   * `DATABASE_URL_DIRECT` (recomendado) ou `DATABASE_URL`.
//
// Segurança:
//   * Nunca apaga linhas de `members` — apenas conteúdo.
//   * Roda em UMA transação: ou tudo é apagado, ou nada é.
//   * Em modo dry-run nenhum dado é alterado.

import pg from 'pg'
import { normalizeDatabaseUrl } from '../server/lib/database-url.mjs'

const { Pool } = pg

// ---------------------------------------------------------------------------
// Argumentos
// ---------------------------------------------------------------------------

const args = process.argv.slice(2)
const executar = args.includes('--yes')
const purgeAuth = args.includes('--purge-auth')

const keepEmails = new Set(['luizalbertofreire@gmail.com'])
const keepNames = new Set(['gilberto malaquias de souza neto'])

for (let index = 0; index < args.length; index += 1) {
  const atual = args[index]
  if (atual.startsWith('--keep-email=')) {
    keepEmails.add(normalizar(atual.slice('--keep-email='.length)))
  }
  if (atual.startsWith('--keep-name=')) {
    keepNames.add(normalizar(atual.slice('--keep-name='.length)))
  }
}

function normalizar(valor) {
  return valor.trim().toLocaleLowerCase('pt-BR')
}

// ---------------------------------------------------------------------------
// Conexão
// ---------------------------------------------------------------------------

const databaseUrl = process.env.DATABASE_URL_DIRECT ?? process.env.DATABASE_URL
if (!databaseUrl) {
  console.error(
    'DATABASE_URL (ou DATABASE_URL_DIRECT) não configurada.\n' +
      'Ex.:  $env:DATABASE_URL="postgresql://…"; npm run db:clean -- --yes',
  )
  process.exit(1)
}

const pool = new Pool({
  connectionString: normalizeDatabaseUrl(databaseUrl),
  max: 1,
  connectionTimeoutMillis: 15_000,
})

// ---------------------------------------------------------------------------
// Plano de exclusão (ordem respeita as FKs)
// ---------------------------------------------------------------------------

/** Tabelas de conteúdo, na ordem de exclusão. */
const TABELAS_CONTEUDO = [
  // Chat (mensagens antes das threads — FK em cascata, mas contamos separado).
  'chat_messages',
  'chat_threads',
  // Feed
  'post_comments',
  'post_likes',
  'post_images',
  'posts',
  // Eventos
  'rsvps',
  'public_rsvps',
  'events',
  // Interações, engajamento e moderação
  'member_interactions',
  'engagement_events',
  'content_reports',
  'notifications',
  // Mídia e push
  'media',
  'push_subscriptions',
  // Auditoria e cache
  'audit_log',
  'geocode_cache',
]

const TABELAS_AUTH = [
  // Opcionais (--purge-auth): deslogam todos os dispositivos e limpam o
  // histórico de tentativas de login. Os cadastros (members) são preservados.
  'refresh_sessions',
  'password_reset_tokens',
  'email_verification_tokens',
  'login_attempts',
]

async function main() {
  // Quem será preservado (diagnóstico antes de qualquer exclusão).
  const preservados = await pool.query(
    `SELECT id, name, email, role, city, state, onboarding_completed
       FROM members
      WHERE deleted_at IS NULL
        AND (lower(email) = ANY($1) OR lower(btrim(name)) = ANY($2))
      ORDER BY created_at`,
    [[...keepEmails], [...keepNames]],
  )

  const emails = [...keepEmails]
  const nomes = [...keepNames]

  console.log('Cadastros preservados:')
  for (const row of preservados.rows) {
    console.log(
      `  • ${row.name} <${row.email}> (${row.role}, ${row.city}/${row.state}, ` +
        `onboarding: ${row.onboarding_completed ? 'completo' : 'pendente'})`,
    )
  }
  if (preservados.rows.length === 0) {
    console.log('  (nenhum — verifique os e-mails/nomes informados!)')
  }

  const outros = await pool.query(
    `SELECT count(*)::int AS total FROM members
      WHERE deleted_at IS NULL
        AND NOT (lower(email) = ANY($1) OR lower(btrim(name)) = ANY($2))`,
    [emails, nomes],
  )
  if (outros.rows[0].total > 0) {
    console.log(
      `\nAtenção: ${outros.rows[0].total} outro(s) cadastro(s) existe(m) e será(ão) ` +
        `MANTIDO(s) — este script nunca apaga members. Para excluí-los use o fluxo ` +
        `de LGPD (DELETE /members/me) ou remova manualmente.`,
    )
  }

  // Contagem por tabela (dry-run). Tabela ausente não aborta: indica migração pendente.
  console.log('\nConteúdo a apagar:')
  let totalGeral = 0
  const plano = [...TABELAS_CONTEUDO, ...(purgeAuth ? TABELAS_AUTH : [])]
  const contagens = []
  for (const tabela of plano) {
    let total = null
    try {
      const { rows } = await pool.query(`SELECT count(*)::int AS total FROM ${tabela}`)
      total = rows[0].total
    } catch (erro) {
      console.log(`  • ${tabela.padEnd(24)} (tabela ausente — migração pendente?)`)
      continue
    }
    contagens.push([tabela, total])
    totalGeral += total
    console.log(`  • ${tabela.padEnd(24)} ${total}`)
  }
  console.log(`  ${'TOTAL'.padEnd(24)} ${totalGeral}`)

  if (!executar) {
    console.log('\nModo simulação (nada foi apagado). Para executar: npm run db:clean -- --yes')
    return
  }

  console.log('\nExecutando limpeza (transação atômica)…')
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    for (const [tabela, total] of contagens) {
      if (total === 0) continue
      const resultado = await client.query(`DELETE FROM ${tabela}`)
      console.log(`  ✓ ${tabela}: ${resultado.rowCount} linha(s) apagada(s)`)
    }
    // Zera a pontuação materializada: os pontos vinham de conteúdo apagado.
    const zerados = await client.query(
      `UPDATE members SET engagement_points = 0, updated_at = now()`,
    )
    console.log(`  ✓ engagement_points zerado (${zerados.rowCount} membro(s))`)
    await client.query('COMMIT')
    console.log('\nLimpeza concluída: o banco está pronto para o piloto.')
  } catch (erro) {
    await client.query('ROLLBACK')
    console.error('\nFalha na limpeza — transação revertida (nada foi apagado):')
    console.error(erro instanceof Error ? erro.message : erro)
    process.exitCode = 1
  } finally {
    client.release()
  }
}

main()
  .catch((erro) => {
    console.error(erro)
    process.exitCode = 1
  })
  .finally(() => pool.end())
