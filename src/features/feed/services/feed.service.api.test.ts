import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  delete: vi.fn(),
  delay: vi.fn(async () => undefined),
  uploadImage: vi.fn(),
}))

vi.mock('@/core/services/api.client', () => ({
  apiClient: {
    get: mocks.get,
    post: mocks.post,
    put: mocks.put,
    delete: mocks.delete,
  },
  delay: mocks.delay,
}))

vi.mock('@/core/services/mediaStorage.service', () => ({ uploadImage: mocks.uploadImage }))

vi.mock('@/core/config/appConfig', () => ({
  appConfig: { useMocks: false, query: { staleTimeMs: 30_000, retry: 1 } },
}))

import {
  DEFAULT_FEED_PAGE_SIZE,
  addComment,
  createPost,
  deletePost,
  fetchFeed,
  fetchFeedPage,
  reportPost,
  toggleLike,
  updatePost,
  uploadPostImages,
} from './feed.service'

const post = {
  id: 'post-1',
  authorId: 'member-1',
  content: 'Conteúdo da publicação',
  likes: 0,
  likedByMe: false,
  comments: [],
  createdAt: '2026-11-27T10:00:00.000Z',
  updatedAt: '2026-11-27T10:00:00.000Z',
  status: 'published' as const,
  reportsCount: 0,
}

const pagination = { page: 1, pageSize: DEFAULT_FEED_PAGE_SIZE, total: 1, totalPages: 1 }

describe('feed.service — caminho da API real', () => {
  beforeEach(() => {
    mocks.get.mockReset()
    mocks.post.mockReset()
    mocks.put.mockReset()
    mocks.delete.mockReset()
    mocks.uploadImage.mockReset()
  })

  it('busca a primeira página do feed com os parâmetros padrão', async () => {
    mocks.get.mockResolvedValue({ data: { items: [post], pagination } })

    const result = await fetchFeedPage('member-1')

    expect(mocks.get).toHaveBeenCalledWith('/posts', {
      params: { page: 1, pageSize: DEFAULT_FEED_PAGE_SIZE },
    })
    expect(result.items).toHaveLength(1)
    expect(result.pagination.totalPages).toBe(1)
  })

  it('envia a página e o tamanho solicitados', async () => {
    mocks.get.mockResolvedValue({ data: { items: [], pagination: { ...pagination, page: 3 } } })

    await fetchFeedPage('member-1', { page: 3, pageSize: 5 })

    expect(mocks.get).toHaveBeenCalledWith('/posts', { params: { page: 3, pageSize: 5 } })
  })

  it('devolve apenas os itens no feed completo', async () => {
    mocks.get.mockResolvedValue({ data: { items: [post], pagination } })

    const posts = await fetchFeed('member-1')

    expect(mocks.get).toHaveBeenCalledWith('/posts', { params: { page: 1, pageSize: 50 } })
    expect(posts).toHaveLength(1)
    expect(posts[0].id).toBe('post-1')
  })

  it('cria a publicação via POST /posts', async () => {
    mocks.post.mockResolvedValue({ data: post })

    const created = await createPost('member-1', { content: 'Conteúdo da publicação' })

    expect(mocks.post).toHaveBeenCalledWith('/posts', { content: 'Conteúdo da publicação' })
    expect(created.id).toBe('post-1')
  })

  it('registra a curtida via POST /posts/:id/likes', async () => {
    mocks.post.mockResolvedValue({ data: { ...post, likes: 1, likedByMe: true } })

    const liked = await toggleLike('post-1', 'member-1')

    expect(mocks.post).toHaveBeenCalledWith('/posts/post-1/likes', {})
    expect(liked.likedByMe).toBe(true)
    expect(liked.likes).toBe(1)
  })

  it('cria o comentário via POST /posts/:id/comments', async () => {
    mocks.post.mockResolvedValue({ data: post })

    await addComment('post-1', 'member-1', 'Comentário')

    expect(mocks.post).toHaveBeenCalledWith('/posts/post-1/comments', { content: 'Comentário' })
  })

  it('atualiza a publicação via PUT /posts/:id', async () => {
    mocks.put.mockResolvedValue({ data: { ...post, content: 'Editado' } })

    const updated = await updatePost('post-1', 'member-1', { content: 'Editado' })

    expect(mocks.put).toHaveBeenCalledWith('/posts/post-1', { content: 'Editado' })
    expect(updated.content).toBe('Editado')
  })

  it('exclui a publicação via DELETE /posts/:id', async () => {
    mocks.delete.mockResolvedValue({ data: undefined })

    await deletePost('post-1', 'member-1')

    expect(mocks.delete).toHaveBeenCalledWith('/posts/post-1')
  })

  it('registra a denúncia via POST /posts/:id/reports', async () => {
    mocks.post.mockResolvedValue({
      data: {
        id: 'report-1',
        targetType: 'post',
        targetId: 'post-1',
        reporterId: 'member-1',
        reason: 'spam',
        details: 'Publicação repetida',
        status: 'open',
        createdAt: '2026-11-27T11:00:00.000Z',
      },
    })

    const report = await reportPost('post-1', 'member-1', {
      reason: 'spam',
      details: 'Publicação repetida',
    })

    expect(mocks.post).toHaveBeenCalledWith('/posts/post-1/reports', {
      reason: 'spam',
      details: 'Publicação repetida',
    })
    expect(report.id).toBe('report-1')
    expect(report.status).toBe('open')
  })

  it('envia cada foto do post para o storage', async () => {
    mocks.uploadImage
      .mockResolvedValueOnce('https://cdn.example.org/foto-1.webp')
      .mockResolvedValueOnce('https://cdn.example.org/foto-2.webp')

    const urls = await uploadPostImages(['data:image/webp;base64,AAA', 'data:image/webp;base64,BBB'])

    expect(mocks.uploadImage).toHaveBeenNthCalledWith(1, 'data:image/webp;base64,AAA')
    expect(mocks.uploadImage).toHaveBeenNthCalledWith(2, 'data:image/webp;base64,BBB')
    expect(urls).toEqual(['https://cdn.example.org/foto-1.webp', 'https://cdn.example.org/foto-2.webp'])
  })

  it('rejeita resposta inválida da API', async () => {
    mocks.post.mockResolvedValue({ data: { id: 'post-1' } })

    await expect(createPost('member-1', { content: 'Conteúdo' })).rejects.toBeTruthy()
  })
})
