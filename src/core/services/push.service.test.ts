import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  post: vi.fn(),
  delete: vi.fn(),
  delay: vi.fn(async () => undefined),
}))

vi.mock('@/core/services/api.client', () => ({
  apiClient: { post: mocks.post, delete: mocks.delete },
  delay: mocks.delay,
}))

vi.mock('@/core/config/appConfig', () => ({
  appConfig: { useMocks: false, push: { vapidPublicKey: 'chave-vapid' } },
}))

import { isPushSupported, requestNotificationPermission, subscribeToPush, unsubscribeFromPush } from './push.service'

const subscription = {
  endpoint: 'https://push.exemplo/assinatura',
  toJSON: () => ({ endpoint: 'https://push.exemplo/assinatura', keys: { p256dh: 'chave' } }),
  unsubscribe: vi.fn(async () => true),
}

function installPushEnvironment() {
  Object.defineProperty(window, 'Notification', {
    configurable: true,
    value: { requestPermission: vi.fn(async () => 'granted') },
  })
  Object.defineProperty(window, 'PushManager', { configurable: true, value: class {} })
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: {
      ready: Promise.resolve({
        pushManager: {
          subscribe: vi.fn(async () => subscription),
          getSubscription: vi.fn(async () => subscription),
        },
      }),
    },
  })
}

function removePushEnvironment() {
  Reflect.deleteProperty(window, 'Notification')
  Reflect.deleteProperty(window, 'PushManager')
  Reflect.deleteProperty(navigator, 'serviceWorker')
}

describe('push.service', () => {
  beforeEach(() => {
    mocks.post.mockReset()
    mocks.delete.mockReset()
    subscription.unsubscribe.mockClear()
    removePushEnvironment()
  })

  it('detecta ambiente sem suporte a push', () => {
    expect(isPushSupported()).toBe(false)
  })

  it('nega a permissão quando o push não é suportado', async () => {
    await expect(requestNotificationPermission()).resolves.toBe('denied')
  })

  it('não assina quando o navegador não suporta push', async () => {
    await expect(subscribeToPush()).resolves.toEqual({
      subscribed: false,
      reason: 'unsupported',
    })
  })

  it('não assina quando a permissão é recusada', async () => {
    installPushEnvironment()
    Object.defineProperty(window, 'Notification', {
      configurable: true,
      value: { requestPermission: vi.fn(async () => 'denied') },
    })

    await expect(subscribeToPush()).resolves.toEqual({
      subscribed: false,
      reason: 'denied',
    })
    expect(mocks.post).not.toHaveBeenCalled()
  })

  it('registra a assinatura no backend', async () => {
    installPushEnvironment()

    const result = await subscribeToPush()

    expect(result).toEqual({
      subscribed: true,
      endpoint: 'https://push.exemplo/assinatura',
    })
    expect(mocks.post).toHaveBeenCalledWith('/push/subscriptions', {
      endpoint: 'https://push.exemplo/assinatura',
      keys: { p256dh: 'chave' },
    })
  })

  it('cancela a assinatura no backend', async () => {
    installPushEnvironment()

    await unsubscribeFromPush()

    expect(subscription.unsubscribe).toHaveBeenCalled()
    expect(mocks.delete).toHaveBeenCalledWith('/push/subscriptions', {
      data: { endpoint: 'https://push.exemplo/assinatura' },
    })
  })

  it('ignora o cancelamento quando o push não é suportado', async () => {
    await expect(unsubscribeFromPush()).resolves.toBeUndefined()
    expect(mocks.delete).not.toHaveBeenCalled()
  })
})
