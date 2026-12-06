import { parseEnv } from '../lib/env.js'
import { json, validationErrorResponse } from '../lib/http.js'
import { generateToken, validateAccessToken } from '../lib/auth.js'
import type { RouteContext } from '../lib/types.js'
import { getPool, query } from '../lib/db.js'

/**
 * Rotas de mídia (sprint C1) — `POST /media` e `GET /media/{mediaId}`.
 *
 * O upload chega como **data URL base64** (formato do contrato, o mesmo que o
 * front comprime em `feed/utils/images`); o servidor decodifica, grava os bytes
 * na tabela `media` e devolve a **URL pública** do arquivo, que passa a ser
 * usada em `posts.imageUrls`/`post_images.url` e `members.avatar_url`. Assim as
 * respostas da API deixam de carregar base64 e o `<img>` busca o arquivo por
 * `GET /media/:id` — mesma origem, servida com cache imutável.
 */

/** Teto do arquivo em bytes **decodificados** (o mesmo do front: `MAX_IMAGE_BYTES`). */
const MAX_MEDIA_BYTES = 5 * 1024 * 1024

/** Teto do nome de arquivo guardado como metadado. */
const MAX_FILE_NAME = 200

/** Linha da tabela `media` lida por `GET /media/{mediaId}`. */
interface MediaRow {
  id: string
  content_type: string
  data: Buffer
}

/** Identifica o membro logado a partir do token de acesso. */
async function currentMemberId(context: RouteContext): Promise<string | null> {
  const authHeader = context.request.headers.get('authorization') ?? ''
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null
  if (!bearer) return null
  return validateAccessToken(bearer)
}

/** Resposta de erro padronizada quando o membro não está autenticado. */
function unauthorized(message: string, code: string): Response {
  return json({ message, code }, 401)
}

/** Erro 503 padronizado (banco não configurado). */
function databaseUnavailable(): Response {
  return json({ status: 'error', issues: ['DATABASE_URL não configurada'] }, 503)
}

/**
 * Calcula o tamanho **decodificado** de um data URL base64.
 *
 * O limite vale para o arquivo, não para a string (que cresce ~4/3 com a
 * codificação); o `padding` do base64 é descontado para não superestimar.
 */
function decodedBase64Bytes(dataUrl: string): number {
  const marker = dataUrl.indexOf(';base64,')
  const payload = dataUrl.slice(marker + ';base64,'.length)
  const padding = payload.endsWith('==') ? 2 : payload.endsWith('=') ? 1 : 0
  return Math.floor((payload.length * 3) / 4) - padding
}

/** Extrai e valida o payload base64 de um data URL (`null` quando inválido). */
export function decodeDataUrl(dataUrl: string): Buffer | null {
  const marker = dataUrl.indexOf(';base64,')
  const payload = dataUrl.slice(marker + ';base64,'.length)
  // Base64 estrito: o `Buffer.from` ignora caracteres inválidos em silêncio,
  // o que aceitaria lixo como upload válido.
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(payload)) return null
  const bytes = Buffer.from(payload, 'base64')
  return bytes.length > 0 ? bytes : null
}

/**
 * `POST /media` — recebe a imagem, grava os bytes e devolve a URL pública.
 *
 * A existência do membro é verificada no próprio `INSERT ... SELECT` (o token
 * de acesso é Stateless: um token de conta excluída ainda valida a assinatura
 * até expirar, e o `memberNotFound` espelha o comportamento das outras rotas).
 */
export async function uploadMediaHandler(context: RouteContext): Promise<Response> {
  const env = parseEnv()
  if (!env.ok) {
    return json({ status: 'error', issues: env.issues }, 503)
  }

  const memberId = await currentMemberId(context)
  if (!memberId) {
    return unauthorized('Token de acesso não informado.', 'missing_access_token')
  }

  if (!getPool()) return databaseUnavailable()

  const body = context.body
  if (!body || typeof body !== 'object') {
    return validationErrorResponse('Corpo da requisição inválido.')
  }

  const { fileName, contentType, data } = body as Record<string, unknown>
  if (typeof fileName !== 'string' || fileName.trim().length === 0) {
    return validationErrorResponse('Informe o nome do arquivo.')
  }
  if (typeof contentType !== 'string' || !contentType.startsWith('image/')) {
    return json(
      { message: 'O contentType deve ser uma imagem (image/*).', code: 'unsupported_media_type' },
      415,
    )
  }
  if (typeof data !== 'string' || !data.startsWith('data:') || !data.includes(';base64,')) {
    return validationErrorResponse('A imagem deve ser um data URL base64 (data:image/...;base64,...).')
  }
  if (decodedBase64Bytes(data) > MAX_MEDIA_BYTES) {
    return json({ message: 'A imagem não pode passar de 5 MB.', code: 'payload_too_large' }, 413)
  }

  const bytes = decodeDataUrl(data)
  if (!bytes) {
    return validationErrorResponse('O conteúdo da imagem não é um base64 válido.')
  }

  const id = generateToken()
  // A URL pública usa a origem da requisição (mesma em dev e produção — ADR 0004).
  const url = `${context.url.origin}/api/media/${id}`
  const rows = await query<{ id: string }>(
    `INSERT INTO media (id, member_id, file_name, content_type, url, size_bytes, data)
     SELECT $1, $2, $3, $4, $5, $6, $7
     WHERE EXISTS (SELECT 1 FROM members WHERE id = $2 AND deleted_at IS NULL)
     RETURNING id`,
    [id, memberId, fileName.trim().slice(0, MAX_FILE_NAME), contentType, url, bytes.length, bytes],
  )
  if (rows.length === 0) {
    return json({ message: 'Membro não encontrado.', code: 'member_not_found' }, 404)
  }

  return json({ url }, 201)
}

/**
 * `GET /media/{mediaId}` — serve os bytes da imagem.
 *
 * Operação **pública**: o `<img>` carrega a URL sem cabeçalho de autorização —
 * o mesmo nível de exposição de quando o data URL vinha embutido nas respostas
 * (o diretório público já devolvia `avatarUrl`). O id é aleatório (não
 * enumerável) e a imagem é imutável — só nasce com o upload ou morre com a
 * conta —, por isso o cache é permanente. `nosniff` evita que o navegador
 * reinterprete o conteúdo enviado pelo usuário.
 */
export async function getMediaHandler(context: RouteContext): Promise<Response> {
  const env = parseEnv()
  if (!env.ok) {
    return json({ status: 'error', issues: env.issues }, 503)
  }

  if (!getPool()) return databaseUnavailable()

  const mediaId = context.params.mediaId
  if (!mediaId) {
    return json({ message: 'Mídia não encontrada.', code: 'media_not_found' }, 404)
  }

  const rows = await query<MediaRow>(`SELECT id, content_type, data FROM media WHERE id = $1`, [
    mediaId,
  ])
  if (rows.length === 0) {
    return json({ message: 'Mídia não encontrada.', code: 'media_not_found' }, 404)
  }

  const row = rows[0]
  return new Response(new Uint8Array(row.data), {
    status: 200,
    headers: {
      'Content-Type': row.content_type,
      'Content-Length': String(row.data.length),
      'Cache-Control': 'public, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}
