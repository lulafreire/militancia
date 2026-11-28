import { useState } from 'react'
import Alert from '@mui/material/Alert'
import MenuItem from '@mui/material/MenuItem'
import Paper from '@mui/material/Paper'
import Stack from '@mui/material/Stack'
import Table from '@mui/material/Table'
import TableBody from '@mui/material/TableBody'
import TableCell from '@mui/material/TableCell'
import TableHead from '@mui/material/TableHead'
import TableRow from '@mui/material/TableRow'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { useTranslation } from 'react-i18next'
import { InitialsAvatar } from '@/core/components/InitialsAvatar'
import { LoadingState } from '@/core/components/LoadingState'
import { useDebouncedValue } from '@/core/hooks/useDebouncedValue'
import type { MemberRole } from '@/core/types/domain'
import { useAdminMembers, useUpdateMemberRole } from '../hooks/useAdminSummary'

const ROLES: MemberRole[] = ['militante', 'coordenador', 'admin']

/** Gestão de roles dos militantes (P1-03). */
export function MembersTab() {
  const { t } = useTranslation()
  const [search, setSearch] = useState('')
  const [role, setRole] = useState<MemberRole | 'all'>('all')
  const [feedback, setFeedback] = useState<string | null>(null)
  const debouncedSearch = useDebouncedValue(search)

  const members = useAdminMembers({
    q: debouncedSearch,
    ...(role === 'all' ? {} : { role }),
  })
  const updateRole = useUpdateMemberRole()

  const handleRoleChange = (memberId: string, nextRole: MemberRole) => {
    updateRole.mutate(
      { memberId, role: nextRole },
      {
        onSuccess: () =>
          setFeedback(
            t('admin.members.roleUpdated', {
              role: t(`admin.members.roles.${nextRole}`),
            }),
          ),
        onError: (error) => setFeedback(error instanceof Error ? error.message : t('common.error')),
      },
    )
  }

  return (
    <Stack spacing={2}>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
        <TextField
          label={t('admin.members.search')}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          sx={{ flex: 1 }}
        />
        <TextField
          select
          label={t('admin.members.role')}
          value={role}
          onChange={(event) => setRole(event.target.value as MemberRole | 'all')}
          sx={{ minWidth: 180 }}
        >
          <MenuItem value="all">{t('directory.allRoles')}</MenuItem>
          {ROLES.map((option) => (
            <MenuItem key={option} value={option}>
              {t(`admin.members.roles.${option}`)}
            </MenuItem>
          ))}
        </TextField>
      </Stack>

      {feedback ? (
        <Alert severity="success" onClose={() => setFeedback(null)}>
          {feedback}
        </Alert>
      ) : null}

      {members.isLoading ? <LoadingState variant="cards" /> : null}
      {members.isError ? <Alert severity="error">{t('common.error')}</Alert> : null}

      {members.data ? (
        <Paper variant="outlined">
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>{t('directory.title')}</TableCell>
                <TableCell>{t('events.city')}</TableCell>
                <TableCell>{t('admin.members.role')}</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {members.data.items.map((member) => (
                <TableRow key={member.id}>
                  <TableCell>
                    <Stack direction="row" spacing={1} alignItems="center">
                      <InitialsAvatar name={member.name} avatarUrl={member.avatarUrl} size={32} />
                      <Typography variant="body2">{member.name}</Typography>
                    </Stack>
                  </TableCell>
                  <TableCell>
                    {member.city} · {member.state}
                  </TableCell>
                  <TableCell>
                    <TextField
                      select
                      size="small"
                      value={member.role}
                      onChange={(event) =>
                        handleRoleChange(member.id, event.target.value as MemberRole)
                      }
                      label={t('admin.members.changeRole')}
                      sx={{ minWidth: 160 }}
                    >
                      {ROLES.map((option) => (
                        <MenuItem key={option} value={option}>
                          {t(`admin.members.roles.${option}`)}
                        </MenuItem>
                      ))}
                    </TextField>
                  </TableCell>
                </TableRow>
              ))}
              {members.data.items.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={3}>
                    <Typography color="text.secondary">{t('common.empty')}</Typography>
                  </TableCell>
                </TableRow>
              ) : null}
            </TableBody>
          </Table>
        </Paper>
      ) : null}

      {members.data && members.data.pagination.totalPages > 1 ? (
        <Typography variant="caption" color="text.secondary">
          {t('common.page', { page: members.data.pagination.page })} /{' '}
          {members.data.pagination.totalPages}
        </Typography>
      ) : null}
    </Stack>
  )
}
