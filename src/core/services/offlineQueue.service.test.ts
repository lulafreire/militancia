import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushOfflineQueue, runOrQueueMutation } from './offlineQueue.service'
import { getQueuedMutations, useOfflineQueueStore } from '@/core/stores/offlineQueue.store'

const request = vi.hoisted(() => vi.fn())

vi.mock('@/core/services/api.client', () => ({ apiClient: { request } }))

describe('offlineQueue.service', () => {
  beforeEach(() => {
    request.mockReset()
    useOfflineQueueStore.getState().clear()
    useOfflineQueueStore.getState().setFlushing(false)
  })

  it('não faz nada quando a fila está vazia', async () => {
    const result = await flushOfflineQueue()

    expect(result).toEqual({ sent: 0, failed: 0, remaining: 0 })
    expect(request).not.toHaveBeenCalled()
  })

  it('envia as mutações enfileiradas em ordem', async () => {
    useOfflineQueueStore.getState().enqueue({
      method: 'POST',
      url: '/posts/p1/likes',
      label: 'Curtir publicação',
    })
    useOfflineQueueStore.getState().enqueue({
      method: 'POST',
      url: '/posts/p1/comments',
      body: { content: 'olá' },
      label: 'Comentar publicação',
    })
    request.mockResolvedValue({ data: {} })

    const result = await flushOfflineQueue()

    expect(result).toEqual({ sent: 2, failed: 0, remaining: 0 })
    expect(request).toHaveBeenCalledTimes(2)
    expect(request.mock.calls[0][0]).toMatchObject({ method: 'POST', url: '/posts/p1/likes' })
    expect(request.mock.calls[1][0]).toMatchObject({
      method: 'POST',
      url: '/posts/p1/comments',
      data: { content: 'olá' },
    })
    expect(getQueuedMutations()).toHaveLength(0)
  })

  it('mantém na fila e conta a tentativa quando o envio falha', async () => {
    useOfflineQueueStore.getState().enqueue({
      method: 'POST',
      url: '/posts/p1/likes',
      label: 'Curtir publicação',
    })
    request.mockRejectedValue(new Error('sem rede'))

    const result = await flushOfflineQueue()

    expect(result.sent).toBe(0)
    expect(result.failed).toBe(1)
    expect(result.remaining).toBe(1)
    expect(getQueuedMutations()[0].attempts).toBe(1)
  })

  it('interrompe o processamento na primeira falha', async () => {
    useOfflineQueueStore.getState().enqueue({
      method: 'POST',
      url: '/posts/p1/likes',
      label: 'Curtir',
    })
    useOfflineQueueStore.getState().enqueue({
      method: 'POST',
      url: '/posts/p2/likes',
      label: 'Curtir',
    })
    request.mockRejectedValue(new Error('sem rede'))

    await flushOfflineQueue()

    expect(request).toHaveBeenCalledTimes(1)
    expect(getQueuedMutations()).toHaveLength(2)
  })

  it('envia direto quando há rede', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true)
    request.mockResolvedValue({ data: {} })

    const result = await runOrQueueMutation({
      method: 'POST',
      url: '/posts/p1/likes',
      label: 'Curtir publicação',
    })

    expect(result).toBe('sent')
    expect(request).toHaveBeenCalledTimes(1)
    expect(getQueuedMutations()).toHaveLength(0)
  })

  it('enfileira quando está offline', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)

    const result = await runOrQueueMutation({
      method: 'POST',
      url: '/posts/p1/likes',
      label: 'Curtir publicação',
    })

    expect(result).toBe('queued')
    expect(request).not.toHaveBeenCalled()
    expect(getQueuedMutations()).toHaveLength(1)
  })

  it('enfileira erros de rede (5xx) mesmo com rede disponível', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true)
    request.mockRejectedValue({ response: { status: 503 } })

    const result = await runOrQueueMutation({
      method: 'POST',
      url: '/posts/p1/likes',
      label: 'Curtir publicação',
    })

    expect(result).toBe('queued')
    expect(getQueuedMutations()).toHaveLength(1)
  })

  it('propaga erros de validação (4xx)', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true)
    request.mockRejectedValue({ response: { status: 400 } })

    await expect(
      runOrQueueMutation({
        method: 'POST',
        url: '/posts/p1/likes',
        label: 'Curtir publicação',
      }),
    ).rejects.toBeTruthy()
    expect(getQueuedMutations()).toHaveLength(0)
  })
})
