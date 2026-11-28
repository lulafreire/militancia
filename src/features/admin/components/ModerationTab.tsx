import { useState } from 'react'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import Paper from '@mui/material/Paper'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import { useTranslation } from 'react-i18next'
import { formatDateTime } from '@/core/utils/format'
import {
  useContentReports,
  useModeratePost,
  useResolveContentReport,
} from '../hooks/useAdminSummary'

/** Moderação de conteúdo e denúncias (P1-03). */
export function ModerationTab() {
  const { t } = useTranslation()
  const reports = useContentReports()
  const resolveReport = useResolveContentReport()
  const moderatePost = useModeratePost()
  const [feedback, setFeedback] = useState<string | null>(null)

  const openReports = (reports.data ?? []).filter((report) => report.status === 'open')

  const handleResolve = (reportId: string, status: 'resolved' | 'dismissed') => {
    resolveReport.mutate(
      { reportId, status },
      {
        onSuccess: () => setFeedback(t('common.saveChanges')),
        onError: (error) => setFeedback(error instanceof Error ? error.message : t('common.error')),
      },
    )
  }

  const handleModerate = (postId: string, action: 'remove' | 'restore') => {
    moderatePost.mutate(
      { postId, action },
      {
        onSuccess: () => setFeedback(t('common.saveChanges')),
        onError: (error) => setFeedback(error instanceof Error ? error.message : t('common.error')),
      },
    )
  }

  return (
    <Stack spacing={2}>
      {feedback ? (
        <Alert severity="success" onClose={() => setFeedback(null)}>
          {feedback}
        </Alert>
      ) : null}

      <Paper variant="outlined" sx={{ p: 2 }}>
        <Typography variant="subtitle1" fontWeight={700} sx={{ mb: 1 }}>
          {t('admin.moderation.reports')}
        </Typography>

        {reports.isLoading ? <Typography color="text.secondary">{t('common.loading')}</Typography> : null}
        {reports.data && openReports.length === 0 ? (
          <Typography color="text.secondary">{t('admin.moderation.noReports')}</Typography>
        ) : null}

        <Stack spacing={1.5}>
          {openReports.map((report) => (
            <Box key={report.id} sx={{ borderTop: 1, borderColor: 'divider', pt: 1.5 }}>
              <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" gap={1}>
                <Chip size="small" label={report.targetType} />
                <Typography variant="body2" fontWeight={700}>
                  {t('admin.moderation.reason')}: {t(`feed.reportReasons.${report.reason}`)}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {formatDateTime(report.createdAt)}
                </Typography>
              </Stack>
              {report.details ? (
                <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                  {report.details}
                </Typography>
              ) : null}
              <Stack direction="row" spacing={1} sx={{ mt: 1 }} flexWrap="wrap" gap={1}>
                {report.targetType === 'post' ? (
                  <Button
                    size="small"
                    color="error"
                    onClick={() => handleModerate(report.targetId, 'remove')}
                  >
                    {t('admin.moderation.remove')}
                  </Button>
                ) : null}
                <Button size="small" onClick={() => handleResolve(report.id, 'resolved')}>
                  {t('admin.moderation.resolve')}
                </Button>
                <Button size="small" onClick={() => handleResolve(report.id, 'dismissed')}>
                  {t('admin.moderation.dismiss')}
                </Button>
              </Stack>
            </Box>
          ))}
        </Stack>
      </Paper>
    </Stack>
  )
}
