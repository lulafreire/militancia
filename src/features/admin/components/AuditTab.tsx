import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Chip from '@mui/material/Chip'
import Paper from '@mui/material/Paper'
import Table from '@mui/material/Table'
import TableBody from '@mui/material/TableBody'
import TableCell from '@mui/material/TableCell'
import TableHead from '@mui/material/TableHead'
import TableRow from '@mui/material/TableRow'
import Typography from '@mui/material/Typography'
import { useTranslation } from 'react-i18next'
import { formatDateTime } from '@/core/utils/format'
import { useAuditLog } from '../hooks/useAdminSummary'

/** Registro de auditoria das ações administrativas (P1-03). */
export function AuditTab() {
  const { t } = useTranslation()
  const audit = useAuditLog()

  if (audit.isError) return <Alert severity="error">{t('common.error')}</Alert>

  const entries = audit.data ?? []

  if (entries.length === 0) {
    return (
      <Paper variant="outlined" sx={{ p: 3 }}>
        <Typography color="text.secondary">{t('admin.audit.empty')}</Typography>
      </Paper>
    )
  }

  return (
    <Paper variant="outlined">
      <Table size="small">
        <TableHead>
          <TableRow>
            <TableCell>{t('admin.audit.when')}</TableCell>
            <TableCell>{t('admin.audit.actor')}</TableCell>
            <TableCell>{t('admin.audit.action')}</TableCell>
            <TableCell>{t('admin.audit.target')}</TableCell>
            <TableCell>{t('admin.audit.details')}</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {entries.map((entry) => (
            <TableRow key={entry.id}>
              <TableCell>{formatDateTime(entry.createdAt)}</TableCell>
              <TableCell>{entry.actorName}</TableCell>
              <TableCell>
                <Chip size="small" variant="outlined" label={entry.action} />
              </TableCell>
              <TableCell>
                {entry.targetType} · {entry.targetId}
              </TableCell>
              <TableCell>
                <Box sx={{ maxWidth: 260 }}>
                  <Typography variant="caption" color="text.secondary">
                    {entry.details ?? '—'}
                  </Typography>
                </Box>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Paper>
  )
}
