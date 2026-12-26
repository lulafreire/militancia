import { appConfig } from '@/core/config/appConfig'
import { apiClient, delay } from '@/core/services/api.client'
import { uploadImage } from '@/core/services/mediaStorage.service'
import { contentReportSchema, paginatedItemsSchema, postSchema } from '@/core/schemas'
import type { ContentReport, PaginatedItems, Post, ReportReason } from '@/core/types/domain'
import { loadMockDb } from '@/mocks/loadMockDb'

const feedPageSchema = paginatedItemsSchema(postSchema)
const reportSchema = contentReportSchema

export interface FeedPageQuery {
  page?: number
  pageSize?: number
  /** Palavra-chave: filtra publicações pelo conteúdo (case-insensitive). */
  q?: string
}

export const DEFAULT_FEED_PAGE_SIZE = 8

/** Feed paginado (consumido pelo `useInfiniteQuery`). */
export async function fetchFeedPage(
  memberId: string,
  query: FeedPageQuery = {},
): Promise<PaginatedItems<Post>> {
  const termo = (query.q ?? '').trim()
  if (appConfig.useMocks) {
    const mockDb = await loadMockDb()
    await delay(180)
    return mockDb.listPostsPage(memberId, { ...query, q: termo })
  }
  const { data } = await apiClient.get('/posts', {
    params: {
      page: query.page ?? 1,
      pageSize: query.pageSize ?? DEFAULT_FEED_PAGE_SIZE,
      ...(termo !== '' ? { q: termo } : {}),
    },
  })
  return feedPageSchema.parse(data)
}

/** Feed completo (usado por testes e integrações que não paginam). */
export async function fetchFeed(memberId: string): Promise<Post[]> {
  if (appConfig.useMocks) {
    const mockDb = await loadMockDb()
    await delay(180)
    return mockDb.listPosts(memberId)
  }
  const { data } = await apiClient.get('/posts', { params: { page: 1, pageSize: 50 } })
  return feedPageSchema.parse(data).items
}

export interface CreatePostInput {
  content: string
  imageUrls?: string[]
}

export async function createPost(memberId: string, input: CreatePostInput): Promise<Post> {
  if (appConfig.useMocks) {
    const mockDb = await loadMockDb()
    await delay(220)
    return mockDb.createPost(memberId, input)
  }
  const { data } = await apiClient.post('/posts', input)
  return postSchema.parse(data)
}

export async function toggleLike(postId: string, memberId: string): Promise<Post> {
  if (appConfig.useMocks) {
    const mockDb = await loadMockDb()
    await delay(120)
    return mockDb.toggleLike(postId, memberId)
  }
  const { data } = await apiClient.post(`/posts/${postId}/likes`, {})
  return postSchema.parse(data)
}

export async function addComment(postId: string, memberId: string, content: string): Promise<Post> {
  if (appConfig.useMocks) {
    const mockDb = await loadMockDb()
    await delay(160)
    return mockDb.addComment(postId, memberId, content)
  }
  const { data } = await apiClient.post(`/posts/${postId}/comments`, { content })
  return postSchema.parse(data)
}

/** Edita uma publicação (apenas o autor). */
export async function updatePost(
  postId: string,
  memberId: string,
  input: { content: string; imageUrls?: string[] },
): Promise<Post> {
  if (appConfig.useMocks) {
    const mockDb = await loadMockDb()
    await delay(180)
    return mockDb.updatePost(postId, memberId, input)
  }
  const { data } = await apiClient.put(`/posts/${postId}`, input)
  return postSchema.parse(data)
}

/** Exclui (soft delete) uma publicação (apenas o autor). */
export async function deletePost(postId: string, memberId: string): Promise<void> {
  if (appConfig.useMocks) {
    const mockDb = await loadMockDb()
    await delay(160)
    mockDb.deletePost(postId, memberId)
    return
  }
  await apiClient.delete(`/posts/${postId}`)
}

/** Registra uma denúncia de conteúdo. */
export async function reportPost(
  postId: string,
  memberId: string,
  input: { reason: ReportReason; details?: string },
): Promise<ContentReport> {
  if (appConfig.useMocks) {
    const mockDb = await loadMockDb()
    await delay(140)
    return mockDb.reportContent({
      targetType: 'post',
      targetId: postId,
      reporterId: memberId,
      reason: input.reason,
      ...(input.details ? { details: input.details } : {}),
    })
  }
  const { data } = await apiClient.post(`/posts/${postId}/reports`, input)
  return reportSchema.parse(data)
}

/**
 * Envia as fotos do post para o storage.
 * Na API real usa `POST /media`; no mock persiste no IndexedDB do navegador,
 * de modo que a foto continua disponível depois de recarregar a página.
 */
export async function uploadPostImages(
  dataUrls: string[],
): Promise<string[]> {
  const urls: string[] = []
  for (const dataUrl of dataUrls) {
    urls.push(await uploadImage(dataUrl))
  }
  return urls
}
