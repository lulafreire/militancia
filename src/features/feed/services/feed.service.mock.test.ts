import { describe, expect, it } from 'vitest'
import { deletePost, fetchFeed, fetchFeedPage, reportPost, updatePost } from './feed.service'

describe('feed.service — modo mock (paginação e moderação)', () => {
  it('retorna a primeira página do feed com os metadados de paginação', async () => {
    const result = await fetchFeedPage('m1', { page: 1, pageSize: 3 })

    expect(result.items).toHaveLength(3)
    expect(result.pagination.page).toBe(1)
    expect(result.pagination.pageSize).toBe(3)
    expect(result.pagination.total).toBeGreaterThan(3)
    expect(result.pagination.totalPages).toBeGreaterThan(1)
  })

  it('avança para a página seguinte sem repetir publicações', async () => {
    const first = await fetchFeedPage('m1', { page: 1, pageSize: 3 })
    const second = await fetchFeedPage('m1', { page: 2, pageSize: 3 })

    expect(second.pagination.page).toBe(2)
    const firstIds = first.items.map((post) => post.id)
    expect(second.items.some((post) => firstIds.includes(post.id))).toBe(false)
  })

  it('usa a primeira página quando a consulta não informa a página', async () => {
    const result = await fetchFeedPage('m1')

    expect(result.pagination.page).toBe(1)
    expect(result.items.length).toBeGreaterThan(0)
  })

  it('atualiza a publicação do próprio autor', async () => {
    const updated = await updatePost('p1', 'm1', { content: 'Texto atualizado no teste' })

    expect(updated.content).toBe('Texto atualizado no teste')
    expect(updated.editedAt).toBeTruthy()
  })

  it('recusa a edição de publicação de outro autor', async () => {
    await expect(updatePost('p2', 'm1', { content: 'Tentativa indevida' })).rejects.toBeTruthy()
  })

  it('remove a publicação do feed', async () => {
    await deletePost('p3', 'm7')

    const posts = await fetchFeed('m1')
    expect(posts.some((post) => post.id === 'p3')).toBe(false)
  })

  it('recusa a exclusão de publicação de outro autor', async () => {
    await expect(deletePost('p4', 'm1')).rejects.toBeTruthy()
  })

  it('registra a denúncia com detalhes e conta no post', async () => {
    const report = await reportPost('p4', 'm9', { reason: 'spam', details: 'Publicação repetida' })

    expect(report.targetType).toBe('post')
    expect(report.targetId).toBe('p4')
    expect(report.reporterId).toBe('m9')
    expect(report.reason).toBe('spam')
    expect(report.details).toBe('Publicação repetida')
    expect(report.status).toBe('open')

    const post = (await fetchFeed('m1')).find((item) => item.id === 'p4')
    expect(post?.reportsCount).toBe(1)
  })

  it('registra a denúncia sem detalhes', async () => {
    const report = await reportPost('p5', 'm13', { reason: 'other' })

    expect(report.reason).toBe('other')
    expect(report.details).toBeUndefined()
  })
})
