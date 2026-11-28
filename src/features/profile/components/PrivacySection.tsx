import { useState } from 'react'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import DeleteForeverIcon from '@mui/icons-material/DeleteForever'
import DownloadIcon from '@mui/icons-material/Download'
import { useTranslation } from 'react-i18next'
import { downloadTextFile } from '@/core/services/csvExport.service'
import { FeedbackSnackbar } from '@/core/components/FeedbackSnackbar'
import { useAuthStore } from '@/core/stores/auth.store'
import { useDeleteAccount, useExportPersonalData } from '../hooks/useProfile'

/** Direitos do titular sobre os próprios dados (LGPD): exportação e exclusão. */
export function PrivacySection() {
  const { t } = useTranslation()
  const memberId = useAuthStore((state) => state.member?.id)
  const clearSession = useAuthStore((state) => state.clear)
  const exportData = useExportPersonalData()
  const deleteAccount = useDeleteAccount()
  const [confirming, setConfirming] = useState(false)
  const [feedback, setFeedback] = useState<string | null>(null)

  const handleExport = () => {
    exportData.mutate(undefined, {
      onSuccess: (data) => {
        downloadTextFile(
          `meus-dados-${new Date().toISOString().slice(0, 10)}.json`,
          JSON.stringify(data, null, 2),
          'application/json',
        )
        setFeedback(t('profile.exportDataDone'))
      },
      onError: (error) =>
        setFeedback(error instanceof Error ? error.message : t('common.error')),
    })
  }

  const handleDelete = () => {
    deleteAccount.mutate(undefined, {
      onSuccess: () => {
        setConfirming(false)
        clearSession()
        setFeedback(t('profile.deleteAccountDone'))
      },
      onError: (error) =>
        setFeedback(error instanceof Error ? error.message : t('common.error')),
    })
  }

  return (
    <Stack spacing={1.5}>
      <Typography variant="subtitle2">{t('profile.dataRights')}</Typography>
      <Typography variant="caption" color="text.secondary">
        {t('profile.exportDataHint')}
      </Typography>
      <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
        <Button
          size="small"
          variant="outlined"
          startIcon={<DownloadIcon />}
          onClick={handleExport}
          disabled={exportData.isPending || !memberId}
        >
          {t('profile.exportData')}
        </Button>
        <Button
          size="small"
          color="error"
          startIcon={<DeleteForeverIcon />}
          onClick={() => setConfirming(true)}
          disabled={!memberId}
        >
          {t('profile.deleteAccount')}
        </Button>
      </Box>

      <Dialog open={confirming} onClose={() => setConfirming(false)}>
        <DialogTitle>{t('profile.deleteAccountTitle')}</DialogTitle>
        <DialogContent>
          <Typography>{t('profile.deleteAccountBody')}</Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirming(false)}>{t('common.cancel')}</Button>
          <Button color="error" onClick={handleDelete} disabled={deleteAccount.isPending}>
            {t('profile.deleteAccountConfirm')}
          </Button>
        </DialogActions>
      </Dialog>

      {feedback ? <Alert severity="success">{feedback}</Alert> : null}

      <FeedbackSnackbar
        open={Boolean(feedback)}
        message={feedback}
        severity="success"
        onClose={() => setFeedback(null)}
      />
    </Stack>
  )
}
