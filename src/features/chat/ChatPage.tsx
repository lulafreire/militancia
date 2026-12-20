import { useEffect, useRef, useState } from 'react'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import Divider from '@mui/material/Divider'
import IconButton from '@mui/material/IconButton'
import Paper from '@mui/material/Paper'
import SendIcon from '@mui/icons-material/Send'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import ForumIcon from '@mui/icons-material/Forum'
import Stack from '@mui/material/Stack'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { useTranslation } from 'react-i18next'
import { PageHeader } from '@/core/components/PageHeader'
import { LinkifiedText } from '@/core/components/LinkifiedText'
import { LoadingState } from '@/core/components/LoadingState'
import { ErrorState } from '@/core/components/ErrorState'
import { useAuthStore } from '@/core/stores/auth.store'
import { formatDate } from '@/core/utils/format'
import { chatMessageFormSchema } from '@/core/schemas'
import type { ChatMessage, ChatThread } from '@/core/types/domain'
import {
  useChatMessages,
  useChatThreads,
  useCreateChatMessage,
  useCreateChatThread,
} from './hooks/useChat'

/**
 * F4 — chat assíncrono do militante com a secretaria.
 *
 * - **Militante**: vê a própria conversa (ou abre o canal, idempotente).
 * - **Organização** (admin/coordenador): caixa de entrada com todas as conversas
 *   e resposta. A permissão real é do servidor (403).
 */
export function ChatPage() {
  const { t } = useTranslation()
  const viewer = useAuthStore((state) => state.member)
  const gestor = viewer?.role === 'admin' || viewer?.role === 'coordenador'

  const threads = useChatThreads()

  // O militante entra direto na própria conversa; a organização seleciona na caixa.
  const [selecionada, setSelecionada] = useState<string | null>(null)
  useEffect(() => {
    if (!gestor && threads.data && threads.data.length > 0 && !selecionada) {
      setSelecionada(threads.data[0].id)
    }
  }, [gestor, threads.data, selecionada])

  return (
    <Box sx={{ maxWidth: 900 }}>
      <PageHeader title={t('chat.title')} subtitle={t('chat.subtitle')} />

      {threads.isLoading ? (
        <LoadingState variant="detail" />
      ) : threads.isError ? (
        <ErrorState message={t('common.error')} onRetry={() => void threads.refetch()} />
      ) : gestor ? (
        <CaixaEntrada
          conversas={threads.data ?? []}
          selecionada={selecionada}
          onSelecionar={setSelecionada}
        />
      ) : (threads.data?.length ?? 0) === 0 ? (
        <ConversaVazia />
      ) : (
        <PainelConversa
          threadId={selecionada}
          encerrada={threads.data?.find((item) => item.id === selecionada)?.status === 'closed'}
        />
      )}
    </Box>
  )
}

/** Militante sem conversa: convite para abrir o canal. */
function ConversaVazia() {
  const { t } = useTranslation()
  const abrir = useCreateChatThread()

  return (
    <Paper variant="outlined" sx={{ p: 4, textAlign: 'center' }}>
      <ForumIcon color="primary" sx={{ fontSize: 48 }} />
      <Typography variant="h6" sx={{ mt: 1 }}>
        {t('chat.emptyTitle')}
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
        {t('chat.emptyHelp')}
      </Typography>
      {abrir.isError ? (
        <Alert severity="error" sx={{ mt: 2 }}>
          {t('common.error')}
        </Alert>
      ) : null}
      <Button
        variant="contained"
        size="large"
        sx={{ mt: 3 }}
        startIcon={<ForumIcon />}
        onClick={() => abrir.mutate()}
        disabled={abrir.isPending}
      >
        {abrir.isPending ? t('common.loading') : t('chat.openThread')}
      </Button>
    </Paper>
  )
}

/** Prévia da última mensagem na caixa de entrada (curta — a íntegra está na conversa). */
function previaCurta(texto: string | undefined): string {
  if (!texto) return ''
  return texto.length > 90 ? `${texto.slice(0, 90)}…` : texto
}

/** Caixa de entrada da organização: lista + conversa selecionada. */
function CaixaEntrada({
  conversas,
  selecionada,
  onSelecionar,
}: {
  conversas: ChatThread[]
  selecionada: string | null
  onSelecionar: (id: string | null) => void
}) {
  const { t } = useTranslation()

  if (conversas.length === 0) {
    return (
      <Paper variant="outlined" sx={{ p: 4, textAlign: 'center' }}>
        <Typography variant="body1" color="text.secondary">
          {t('chat.inboxEmpty')}
        </Typography>
      </Paper>
    )
  }

  const conversa = conversas.find((item) => item.id === selecionada)

  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '320px 1fr' }, gap: 2 }}>
      <Paper variant="outlined" sx={{ p: 1.5, overflow: 'hidden' }}>
        <Typography variant="subtitle2" sx={{ px: 1, py: 0.5 }}>
          {t('chat.inbox')}
        </Typography>
        <Stack divider={<Divider flexItem />}>
          {conversas.map((item) => (
            <Button
              key={item.id}
              color="inherit"
              onClick={() => onSelecionar(item.id)}
              sx={{
                justifyContent: 'flex-start',
                textAlign: 'left',
                py: 1,
                width: '100%',
                overflow: 'hidden',
              }}
            >
              <Box sx={{ minWidth: 0, width: '100%', overflow: 'hidden' }}>
                <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" gap={0.5}>
                  <Typography variant="subtitle2">{item.memberName ?? item.memberId}</Typography>
                  {item.status === 'closed' ? (
                    <Chip size="small" variant="outlined" label={t('chat.closed')} />
                  ) : null}
                </Stack>
                <Typography
                  variant="caption"
                  color="text.secondary"
                  sx={{
                    display: '-webkit-box',
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: 'vertical',
                    overflow: 'hidden',
                    wordBreak: 'break-word',
                  }}
                >
                  {previaCurta(item.lastMessage) || t('chat.noMessages')}
                </Typography>
              </Box>
            </Button>
          ))}
        </Stack>
      </Paper>

      {conversa ? (
        <Stack spacing={1}>
          {/* Mobile — volta para a lista de conversas. */}
          <Button
            startIcon={<ArrowBackIcon />}
            size="small"
            onClick={() => onSelecionar(null)}
            sx={{ alignSelf: 'flex-start', display: { md: 'none' } }}
          >
            {t('chat.backToInbox')}
          </Button>
          <PainelConversa threadId={conversa.id} encerrada={conversa.status === 'closed'} />
        </Stack>
      ) : (
        <Paper variant="outlined" sx={{ p: 4, textAlign: 'center' }}>
          <Typography variant="body2" color="text.secondary">
            {t('chat.selectThread')}
          </Typography>
        </Paper>
      )}
    </Box>
  )
}

/** Mensagens + compositor da conversa selecionada. */
function PainelConversa({
  threadId,
  encerrada,
}: {
  threadId: string | null | undefined
  encerrada: boolean
}) {
  const { t } = useTranslation()
  const viewer = useAuthStore((state) => state.member)
  const mensagens = useChatMessages(threadId ?? undefined)
  const enviar = useCreateChatMessage(threadId ?? '')
  const [texto, setTexto] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const fimRef = useRef<HTMLDivElement>(null)

  const lista = mensagens.data ?? []

  // Rolagem para a última mensagem ao entrar/novas mensagens (jsdom não tem scrollIntoView).
  useEffect(() => {
    fimRef.current?.scrollIntoView?.({ block: 'end' })
  }, [lista.length])

  if (!threadId) return null
  if (mensagens.isLoading) return <LoadingState variant="detail" />
  if (mensagens.isError) {
    return <ErrorState message={t('common.error')} onRetry={() => void mensagens.refetch()} />
  }

  const enviarMensagem = () => {
    const parsed = chatMessageFormSchema.safeParse({ content: texto })
    if (!parsed.success) {
      setErro(parsed.error.issues[0]?.message ?? t('common.error'))
      return
    }
    setErro(null)
    enviar.mutate(parsed.data.content, {
      onSuccess: () => setTexto(''),
      onError: () => setErro(t('common.error')),
    })
  }

  return (
    <Paper variant="outlined" sx={{ p: 2, display: 'flex', flexDirection: 'column', minHeight: 420 }}>
      <Stack spacing={1.5} sx={{ flex: 1, overflowY: 'auto', mb: 2 }}>
        {lista.length === 0 ? (
          <Typography variant="body2" color="text.secondary">
            {t('chat.noMessages')}
          </Typography>
        ) : null}
        {lista.map((mensagem) => (
          <BalaoMensagem key={mensagem.id} mensagem={mensagem} viewerId={viewer?.id} />
        ))}
        <div ref={fimRef} />
      </Stack>

      {erro ? <Alert severity="error" sx={{ mb: 1 }}>{erro}</Alert> : null}

      <Stack direction="row" spacing={1} alignItems="flex-end">
        <TextField
          label={t('chat.messagePlaceholder')}
          value={texto}
          onChange={(event) => setTexto(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault()
              enviarMensagem()
            }
          }}
          multiline
          maxRows={4}
          fullWidth
          slotProps={{ htmlInput: { maxLength: 1000 } }}
          disabled={encerrada}
        />
        <IconButton
          color="primary"
          aria-label={t('chat.send')}
          onClick={enviarMensagem}
          disabled={enviar.isPending || texto.trim().length === 0 || encerrada}
        >
          <SendIcon />
        </IconButton>
      </Stack>
    </Paper>
  )
}

/** Balão de mensagem: alinhado à direita quando enviado pelo próprio usuário. */
function BalaoMensagem({ mensagem, viewerId }: { mensagem: ChatMessage; viewerId?: string }) {
  const { t } = useTranslation()
  const minha = mensagem.senderId !== undefined && mensagem.senderId === viewerId

  return (
    <Box sx={{ display: 'flex', justifyContent: minha ? 'flex-end' : 'flex-start' }}>
      <Paper
        variant="outlined"
        sx={{
          px: 1.5,
          py: 1,
          maxWidth: '80%',
          bgcolor: minha ? 'action.selected' : 'background.paper',
        }}
      >
        <Typography variant="caption" color="text.secondary">
          {minha
            ? t('chat.you')
            : `${mensagem.senderName}${mensagem.senderRole !== 'militante' ? ` · ${t('chat.secretariat')}` : ''}`}{' '}
          · {formatDate(mensagem.createdAt)}
        </Typography>
        <LinkifiedText texto={mensagem.content} variant="body2" sx={{ whiteSpace: 'pre-wrap' }} />
      </Paper>
    </Box>
  )
}
