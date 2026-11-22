import { appConfig } from '@/core/config/appConfig'
import { apiClient, delay } from '@/core/services/api.client'

export interface PushSubscriptionResult {
  subscribed: boolean
  endpoint?: string
  reason?: 'unsupported' | 'denied' | 'missing-vapid-key' | 'mock'
}

export function isPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'Notification' in window &&
    'serviceWorker' in navigator &&
    'PushManager' in window
  )
}

function urlBase64ToArrayBuffer(base64String: string): ArrayBuffer {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const raw = window.atob(base64)
  const buffer = new ArrayBuffer(raw.length)
  const bytes = new Uint8Array(buffer)
  for (let index = 0; index < raw.length; index += 1) {
    bytes[index] = raw.charCodeAt(index)
  }
  return buffer
}

export async function requestNotificationPermission(): Promise<NotificationPermission> {
  if (!isPushSupported()) return 'denied'
  return Notification.requestPermission()
}

// Fluxo real: registra o SW, pede permissão e assina o PushManager com a VAPID pública.
// O envio das notificações fica no backend (mock simula localmente).
export async function subscribeToPush(): Promise<PushSubscriptionResult> {
  if (!isPushSupported()) {
    return { subscribed: false, reason: 'unsupported' }
  }

  const permission = await requestNotificationPermission()
  if (permission !== 'granted') {
    return { subscribed: false, reason: 'denied' }
  }

  if (appConfig.useMocks) {
    await delay(150)
    return { subscribed: true, reason: 'mock', endpoint: 'mock://push/endpoint' }
  }

  if (!appConfig.push.vapidPublicKey) {
    return { subscribed: false, reason: 'missing-vapid-key' }
  }

  const registration = await navigator.serviceWorker.ready
  const subscription = await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToArrayBuffer(appConfig.push.vapidPublicKey),
  })

  await apiClient.post('/push/subscriptions', {
    endpoint: subscription.endpoint,
    keys: subscription.toJSON().keys,
  })

  return { subscribed: true, endpoint: subscription.endpoint }
}

export async function unsubscribeFromPush(): Promise<void> {
  if (!isPushSupported()) return
  if (appConfig.useMocks) {
    await delay(80)
    return
  }
  const registration = await navigator.serviceWorker.ready
  const subscription = await registration.pushManager.getSubscription()
  if (subscription) {
    await subscription.unsubscribe()
    await apiClient.delete('/push/subscriptions', {
      data: { endpoint: subscription.endpoint },
    })
  }
}
