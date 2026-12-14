import { apiClient } from '@/core/services/api.client'
import { notificationsPageSchema } from '@/core/schemas'
import type { NotificationItem } from '@/core/types/domain'

/**
 * F5 — área de notificações da plataforma (via proxy da API).
 *
 * A lista é paginada e traz o `unreadCount` (não lidas). A leitura é por
 * notificação (idempotente) ou em lote ("marcar todas").
 */

export interface NotificationsPage {
  items: NotificationItem[]
  unreadCount: number
  pagination: {
    page: number
    pageSize: number
    total: number
    totalPages: number
  }
}

export async function fetchNotifications(
  page = 1,
  pageSize = 20,
): Promise<NotificationsPage> {
  const { data } = await apiClient.get('/notifications', {
    params: { page, pageSize },
  })
  return notificationsPageSchema.parse(data)
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  await apiClient.post(`/notifications/${notificationId}/read`)
}

export async function markAllNotificationsRead(): Promise<void> {
  await apiClient.post('/notifications/read-all')
}
