import { useQuery } from '@tanstack/react-query'
import { fetchNotifications } from '@/core/services/notifications.service'

/**
 * F5 — contador de notificações não lidas (sino no cabeçalho).
 * Recarrega a cada minuto e quando a janela volta ao foco.
 */
export function useUnreadNotifications() {
  const consulta = useQuery({
    queryKey: ['notifications-unread'],
    queryFn: async () => {
      const pagina = await fetchNotifications(1, 1)
      return pagina.unreadCount
    },
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
    staleTime: 30_000,
  })

  return { unreadCount: consulta.data ?? 0, isLoading: consulta.isLoading }
}
