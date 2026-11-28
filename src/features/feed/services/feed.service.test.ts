import { describe, expect, it } from 'vitest'
import { addComment, createPost, fetchFeed, toggleLike } from './feed.service'

describe('feed.service — modo mock', () => {
  it('retorna as publicações do feed', async () => {
    const posts = await fetchFeed('m1')

    expect(posts.length).toBeGreaterThan(0)
    expect(posts.every((post) => typeof post.id === 'string')).toBe(true)
  })

  it('cria uma publicação e a torna visível no feed', async () => {
    const created = await createPost('m1', { content: 'Publicação criada no teste de serviço' })

    expect(created.content).toBe('Publicação criada no teste de serviço')
    expect(created.authorId).toBe('m1')
    expect((await fetchFeed('m1')).some((post) => post.id === created.id)).toBe(true)
  })

  it('alterna a curtida de forma idempotente', async () => {
    const liked = await toggleLike('p2', 'm1')
    const unliked = await toggleLike('p2', 'm1')

    expect(liked.likedByMe).toBe(true)
    expect(unliked.likedByMe).toBe(false)
  })

  it('adiciona comentário à publicação', async () => {
    const post = await addComment('p2', 'm1', 'Comentário criado no teste de serviço')

    expect(
      post.comments.some((comment) => comment.content === 'Comentário criado no teste de serviço'),
    ).toBe(true)
  })
})
