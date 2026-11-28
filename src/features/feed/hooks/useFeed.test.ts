import { describe, expect, it } from 'vitest'
import type { PaginatedItems, Post } from '@/core/types/domain'
import { appendOptimisticComment, togglePostLike, updatePostInPages } from './useFeed'

const post: Post = {
  id: 'post-1',
  authorId: 'member-1',
  content: 'Conteúdo',
  likes: 2,
  likedByMe: false,
  comments: [],
  createdAt: '2026-11-27T10:00:00.000Z',
  updatedAt: '2026-11-27T10:00:00.000Z',
  status: 'published',
  reportsCount: 0,
}

describe('otimizações do feed', () => {
  it('altera a curtida sem mutar a lista original', () => {
    const original = [post]
    const updated = togglePostLike(original, post.id)

    expect(updated?.[0].likes).toBe(3)
    expect(updated?.[0].likedByMe).toBe(true)
    expect(original[0].likes).toBe(2)
    expect(original[0].likedByMe).toBe(false)
  })

  it('remove a curtida sem deixar o contador negativo', () => {
    const liked = { ...post, likes: 0, likedByMe: true }
    const updated = togglePostLike([liked], post.id)

    expect(updated?.[0].likes).toBe(0)
    expect(updated?.[0].likedByMe).toBe(false)
  })

  it('adiciona o comentário otimista somente ao post correto', () => {
    const other = { ...post, id: 'post-2' }
    const comment = {
      id: 'optimistic-1',
      authorId: 'member-1',
      content: 'Comentário',
      createdAt: '2026-11-27T10:01:00.000Z',
    }

    const updated = appendOptimisticComment([post, other], post.id, comment)

    expect(updated?.[0].comments).toEqual([comment])
    expect(updated?.[1].comments).toEqual([])
  })

  it('atualiza a publicação em todas as páginas do feed paginado', () => {
    const pages: PaginatedItems<Post>[] = [
      {
        items: [post],
        pagination: { page: 1, pageSize: 1, total: 2, totalPages: 2 },
      },
      {
        items: [{ ...post, id: 'post-2' }],
        pagination: { page: 2, pageSize: 1, total: 2, totalPages: 2 },
      },
    ]

    const updated = updatePostInPages(pages, 'post-1', (item) => ({
      ...item,
      content: 'Editado',
    }))

    expect(updated?.[0].items[0].content).toBe('Editado')
    expect(updated?.[1].items[0].content).toBe('Conteúdo')
    expect(pages[0].items[0].content).toBe('Conteúdo')
  })
})
