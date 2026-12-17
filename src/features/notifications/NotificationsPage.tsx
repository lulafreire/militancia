import { useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import List from '@mui/material/List'
import ListItemButton from '@mui/material/ListItemButton'
import ListItemText from '@mui/material/ListItemText'
import Paper from '@mui/material/Paper'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import ChatBubbleOutlineIcon from '@mui/icons-material/ChatBubbleOutline'
import EventIcon from '@mui/icons-material/Event'
import FavoriteIcon from '@mui/icons-material/Favorite'
import ForumIcon from '@mui/icons-material/Forum'
import HandshakeIcon from '@mui/icons-material/Handshake'
import NotificationsIcon from '@mui/icons-material/Notifications'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { ErrorState } from '@/core/components/ErrorState'
import { PageHeader } from '@/core/components/PageHeader'
import { formatRelativeTime } from '@/core/utils/format'
import type { NotificationItem, NotificationType } from '@/core/types/domain'
import {
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '@/core/services/notifications.service'

const PAGE_SIZE = 20

/** Ícone e texto por tipo de notificação (F5). */
function describeNotification(
  type: NotificationType,
  payload: Record<string, unknown>,
): { icon: React.ReactNode; texto: string } {
  const autor = typeof payload.autor === 'string' ? payload.autor : ''
  switch (type) {
    case 'comentario':
      return {
        icon: <ChatBubbleOutlineIcon fontSize="small" />,
        texto: autor
          ? `${autor} comentou na sua publicação${typeof payload.trecho === 'string' ? `: ${payload.trecho}` : '.'}`
          : 'Novo comentário na sua publicação.',
      }
    case 'curtida':
      return {
        icon: <FavoriteIcon fontSize="small" />,
        texto: autor ? `${autor} curtiu a sua publicação.` : 'Nova curtida na sua publicação.',
      }
    case 'evento_interesse':
      return {
        icon: <EventIcon fontSize="small" />,
        texto: `Novo evento na sua área de interesse: ${typeof payload.eventTitle === 'string' ? payload.eventTitle : ''}`,
      }
    case 'evento_proximidade':
      return {
        icon: <EventIcon fontSize="small" />,
        texto: `Novo evento perto de você: ${typeof payload.eventTitle === 'string' ? payload.eventTitle : ''}`,
      }
    case 'chat': {
      // F4 — o payload carrega quem escreveu e o trecho (ou o evento "aberto").
      const evento = typeof payload.evento === 'string' ? payload.evento : ''
      if (evento === 'aberto') {
        const nome = typeof payload.memberName === 'string' ? payload.memberName : ''
        return {
          icon: <ForumIcon fontSize="small" />,
          texto: nome
            ? `${nome} abriu um chat com a secretaria.`
            : 'Um militante abriu um chat com a secretaria.',
        }
      }
      const remetente = typeof payload.senderName === 'string' ? payload.senderName : ''
      const trecho = typeof payload.trecho === 'string' ? `: ${payload.trecho}` : '.'
      return {
        icon: <ForumIcon fontSize="small" />,
        texto: remetente
          ? `${remetente} te enviou uma mensagem no chat${trecho}`
          : 'Nova mensagem no chat com a secretaria.',
      }
    }
    case 'interacao': {
      // F3 — o payload carrega o tipo da interação e o trecho das anotações.
      const tipo = typeof payload.tipo === 'string' ? payload.tipo : ''
      const rotulos: Record<string, string> = {
        ligacao: 'uma ligação',
        encontro: 'um encontro',
        reuniao: 'uma reunião',
      }
      const detalhe = rotulos[tipo] ?? 'uma interação'
      return {
        icon: <HandshakeIcon fontSize="small" />,
        texto:
          typeof payload.adminName === 'string'
            ? `A secretaria registrou ${detalhe} com você${
                typeof payload.trecho === 'string' ? `: ${payload.trecho}` : '.'
              }`
            : 'Nova interação da secretaria.',
      }
    }
    default:
      return { icon: <NotificationsIcon fontSize="small" />, texto: 'Notificação.' }
  }
}

export function NotificationsPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [page, setPage] = useState(1)

  const notificacoes = useQuery({
    queryKey: ['notifications', page],
    queryFn: () => fetchNotifications(page, PAGE_SIZE),
  })

  const marcarLida = useMutation({
    mutationFn: markNotificationRead,
    onSuccess: async () => {
      // Invalida também a chave do sino (`['notifications-unread']`) — sem isso o
      // ponto vermelho persistia até o refresh manual (relato do titular).
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['notifications'] }),
        queryClient.invalidateQueries({ queryKey: ['notifications-unread'] }),
      ])
    },
  })

  const marcarTodas = useMutation({
    mutationFn: markAllNotificationsRead,
    onSuccess: async () => {
      // Invalida também a chave do sino (`['notifications-unread']`) — sem isso o
      // ponto vermelho persistia até o refresh manual (relato do titular).
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['notifications'] }),
        queryClient.invalidateQueries({ queryKey: ['notifications-unread'] }),
      ])
    },
  })

  if (notificacoes.isError) {
    return (
      <Box>
        <PageHeader title={t('notifications.title')} subtitle={t('app.tagline')} />
        <ErrorState onRetry={() => void notificacoes.refetch()} />
      </Box>
    )
  }

  const dados = notificacoes.data
  const itens = dados?.items ?? []
  const unreadCount = dados?.unreadCount ?? 0
  const totalPages = dados?.pagination.totalPages ?? 1

  const abrir = (item: NotificationItem) => {
    if (!item.readAt) marcarLida.mutate(item.id)
    navigate(item.url || '/feed')
  }

  return (
    <Box>
      <PageHeader title={t('notifications.title')} subtitle={t('app.tagline')} />

      <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 2 }}>
        {unreadCount > 0 ? (
          <Chip
            size="small"
            color="primary"
            label={t('notifications.unreadCount', { count: unreadCount })}
          />
        ) : null}
        {unreadCount > 0 ? (
          <Button size="small" onClick={() => marcarTodas.mutate()} disabled={marcarTodas.isPending}>
            {t('notifications.markAllRead')}
          </Button>
        ) : null}
      </Stack>

      {itens.length === 0 && !notificacoes.isLoading ? (
        <Paper variant="outlined" sx={{ p: 3, textAlign: 'center' }}>
          <NotificationsIcon color="disabled" />
          <Typography color="text.secondary">{t('notifications.empty')}</Typography>
        </Paper>
      ) : null}

      {notificacoes.isLoading ? (
        <Paper variant="outlined" sx={{ p: 3 }}>
          <Typography color="text.secondary">{t('common.loading')}</Typography>
        </Paper>
      ) : null}

      {itens.length > 0 ? (
        <Paper variant="outlined">
          <List disablePadding>
            {itens.map((item) => {
              const { icon, texto } = describeNotification(item.type, item.payload)
              return (
                <ListItemButton
                  key={item.id}
                  onClick={() => abrir(item)}
                  sx={{ borderBottom: 1, borderColor: 'divider', alignItems: 'flex-start' }}
                >
                  <Box sx={{ mt: 0.5, mr: 1.5, color: item.readAt ? 'text.disabled' : 'primary.main' }}>
                    {icon}
                  </Box>
                  <ListItemText
                    primary={
                      <Typography
                        variant="body2"
                        fontWeight={item.readAt ? 400 : 700}
                        sx={{ whiteSpace: 'pre-wrap' }}
                      >
                        {texto}
                      </Typography>
                    }
                    secondary={formatRelativeTime(item.createdAt)}
                  />
                  {!item.readAt ? (
                    <Box sx={{ mt: 1.5 }}>
                      <Box
                        sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: 'primary.main' }}
                        aria-hidden
                      />
                    </Box>
                  ) : null}
                </ListItemButton>
              )
            })}
          </List>
        </Paper>
      ) : null}

      {totalPages > 1 ? (
        <Stack direction="row" spacing={1} justifyContent="center" sx={{ mt: 2 }}>
          <Button
            size="small"
            onClick={() => setPage((current) => Math.max(1, current - 1))}
            disabled={page <= 1}
          >
            {t('notifications.previous')}
          </Button>
          <Typography variant="caption" color="text.secondary" sx={{ alignSelf: 'center' }}>
            {page}/{totalPages}
          </Typography>
          <Button
            size="small"
            onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
            disabled={page >= totalPages}
          >
            {t('notifications.next')}
          </Button>
        </Stack>
      ) : null}
    </Box>
  )
}
