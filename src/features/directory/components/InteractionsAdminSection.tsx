import { useState } from 'react'
import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import MenuItem from '@mui/material/MenuItem'
import Paper from '@mui/material/Paper'
import Stack from '@mui/material/Stack'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { useTranslation } from 'react-i18next'
import { interactionFormSchema } from '@/core/schemas'
import type { InteractionType } from '@/core/types/domain'
import { formatDate } from '@/core/utils/format'
import { useCreateInteraction, useMemberInteractions } from '../hooks/useDirectory'

const TIPOS: InteractionType[] = ['ligacao', 'encontro', 'reuniao']

/** Converte um Date para o formato aceito por `datetime-local`. */
function toLocalInput(date: Date): string {
  const offset = date.getTimezoneOffset() * 60_000
  return new Date(date.getTime() - offset).toISOString().slice(0, 16)
}

/**
 * F3 — seção admin do perfil do militante: registro de interações
 * (ligações, encontros, reuniões) e histórico da mobilização.
 * Montada apenas para quem tem papel de organização (a permissão real
 * é do servidor — 403 para militante comum).
 */
export function InteractionsAdminSection({ memberId }: { memberId: string }) {
  const { t } = useTranslation()
  const historico = useMemberInteractions(memberId, true)
  const criar = useCreateInteraction(memberId)

  const [type, setType] = useState<InteractionType>('ligacao')
  const [notes, setNotes] = useState('')
  const [occurredAt, setOccurredAt] = useState(() => toLocalInput(new Date()))
  const [erro, setErro] = useState<string | null>(null)
  const [sucesso, setSucesso] = useState(false)

  const registrar = () => {
    const parsed = interactionFormSchema.safeParse({
      type,
      notes: notes.trim() || undefined,
      occurredAt: occurredAt ? new Date(occurredAt).toISOString() : undefined,
    })
    if (!parsed.success) {
      setErro(parsed.error.issues[0]?.message ?? t('common.error'))
      return
    }
    setErro(null)
    setSucesso(false)
    criar.mutate(parsed.data, {
      onSuccess: () => {
        setNotes('')
        setSucesso(true)
      },
      onError: () => setErro(t('common.error')),
    })
  }

  return (
    <Paper variant="outlined" sx={{ p: 3 }}>
      <Typography variant="h6">{t('interactions.title')}</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
        {t('interactions.help')}
      </Typography>

      <Stack spacing={2} sx={{ mt: 2 }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
          <TextField
            select
            label={t('interactions.type')}
            value={type}
            onChange={(event) => setType(event.target.value as InteractionType)}
            sx={{ width: 180 }}
          >
            {TIPOS.map((tipo) => (
              <MenuItem key={tipo} value={tipo}>
                {t(`interactions.types.${tipo}`)}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            label={t('interactions.date')}
            type="datetime-local"
            value={occurredAt}
            onChange={(event) => setOccurredAt(event.target.value)}
            slotProps={{ inputLabel: { shrink: true } }}
            sx={{ flex: 1 }}
          />
        </Stack>
        <TextField
          label={t('interactions.notes')}
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          multiline
          minRows={2}
          slotProps={{ htmlInput: { maxLength: 1000 } }}
        />
        {erro ? <Alert severity="error">{erro}</Alert> : null}
        {sucesso ? <Alert severity="success">{t('interactions.success')}</Alert> : null}
        <Button
          variant="contained"
          onClick={registrar}
          disabled={criar.isPending}
          sx={{ alignSelf: 'flex-start' }}
        >
          {criar.isPending ? t('common.loading') : t('interactions.register')}
        </Button>
      </Stack>

      <Typography variant="subtitle2" sx={{ mt: 3 }}>
        {t('interactions.history')}
      </Typography>
      {historico.isLoading ? (
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
          {t('common.loading')}
        </Typography>
      ) : (historico.data?.length ?? 0) === 0 ? (
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
          {t('interactions.empty')}
        </Typography>
      ) : (
        <Stack spacing={1} sx={{ mt: 1 }}>
          {historico.data?.map((item) => (
            <Paper key={item.id} variant="outlined" sx={{ p: 1.5 }}>
              <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" gap={1}>
                <Chip
                  size="small"
                  color="primary"
                  variant="outlined"
                  label={t(`interactions.types.${item.type}`)}
                />
                <Typography variant="caption" color="text.secondary">
                  {formatDate(item.occurredAt)} · {item.adminName}
                </Typography>
              </Stack>
              {item.notes ? (
                <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                  {item.notes}
                </Typography>
              ) : null}
            </Paper>
          ))}
        </Stack>
      )}
    </Paper>
  )
}
