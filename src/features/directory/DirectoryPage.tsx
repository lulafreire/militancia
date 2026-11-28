import { useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import Pagination from '@mui/material/Pagination'
import Paper from '@mui/material/Paper'
import Stack from '@mui/material/Stack'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import MenuItem from '@mui/material/MenuItem'
import LockIcon from '@mui/icons-material/Lock'
import { Link as RouterLink } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { PageHeader } from '@/core/components/PageHeader'
import { LoadingState } from '@/core/components/LoadingState'
import { ErrorState } from '@/core/components/ErrorState'
import { InitialsAvatar } from '@/core/components/InitialsAvatar'
import { EngagementChip } from '@/core/components/EngagementChip'
import { useDebouncedValue } from '@/core/hooks/useDebouncedValue'
import type { MemberRole, MapPrecision } from '@/core/types/domain'
import { useDirectoryMembers } from './hooks/useDirectory'
import { DEFAULT_DIRECTORY_PAGE_SIZE } from './services/directory.service'

export function DirectoryPage() {
  const { t } = useTranslation()
  const [search, setSearch] = useState('')
  const [city, setCity] = useState('all')
  const [role, setRole] = useState<MemberRole | 'all'>('all')
  const [page, setPage] = useState(1)
  const debouncedSearch = useDebouncedValue(search)

  const directory = useDirectoryMembers({
    page,
    pageSize: DEFAULT_DIRECTORY_PAGE_SIZE,
    q: debouncedSearch,
    ...(city === 'all' ? {} : { city }),
    ...(role === 'all' ? {} : { role }),
  })

  const members = directory.data?.items ?? []
  const pagination = directory.data?.pagination
  const cities = directory.data?.facets.cities ?? []

  const handleSearchChange = (value: string) => {
    setSearch(value)
    setPage(1)
  }

  const handleCityChange = (value: string) => {
    setCity(value)
    setPage(1)
  }

  const handleRoleChange = (value: MemberRole | 'all') => {
    setRole(value)
    setPage(1)
  }

  return (
    <Box>
      <PageHeader
        title={t('directory.title')}
        subtitle={`${pagination?.total ?? 0} ${t('map.members')}`}
      />

      <Paper variant="outlined" sx={{ p: 2, mb: 3 }}>
        <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
          <TextField
            label={t('directory.search')}
            value={search}
            onChange={(event) => handleSearchChange(event.target.value)}
          />
          <TextField
            select
            label={t('map.cities')}
            value={city}
            onChange={(event) => handleCityChange(event.target.value)}
            sx={{ minWidth: 200 }}
          >
            <MenuItem value="all">{t('directory.allCities')}</MenuItem>
            {cities.map((facet) => (
              <MenuItem key={`${facet.city}-${facet.state}`} value={facet.city}>
                {facet.city} · {facet.state} ({facet.count})
              </MenuItem>
            ))}
          </TextField>
          <TextField
            select
            label={t('map.roles')}
            value={role}
            onChange={(event) => handleRoleChange(event.target.value as MemberRole | 'all')}
            sx={{ minWidth: 200 }}
          >
            <MenuItem value="all">{t('directory.allRoles')}</MenuItem>
            <MenuItem value="militante">{t('directory.roles.militante')}</MenuItem>
            <MenuItem value="coordenador">{t('directory.roles.coordenador')}</MenuItem>
            <MenuItem value="admin">{t('directory.roles.admin')}</MenuItem>
          </TextField>
        </Stack>
      </Paper>

      {directory.isLoading ? <LoadingState variant="cards" /> : null}
      {directory.isError ? <ErrorState onRetry={() => void directory.refetch()} /> : null}

      {directory.data && members.length === 0 ? (
        <Paper variant="outlined" sx={{ p: 4, textAlign: 'center' }}>
          <Typography color="text.secondary">{t('common.empty')}</Typography>
        </Paper>
      ) : null}

      {directory.data ? (
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', md: '1fr 1fr 1fr' },
            gap: 2,
          }}
        >
          {members.map((member) => (
            <Paper key={member.id} variant="outlined" sx={{ p: 2 }}>
              <Stack direction="row" spacing={1.5} alignItems="center">
                <InitialsAvatar name={member.name} avatarUrl={member.avatarUrl} size={44} />
                <Box sx={{ minWidth: 0, flex: 1 }}>
                  <Typography variant="subtitle2" noWrap>
                    {member.name}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {member.city} · {member.state}
                  </Typography>
                </Box>
                <Button
                  component={RouterLink}
                  to={`/diretorio/${member.id}`}
                  size="small"
                  variant="text"
                >
                  {t('directory.openProfile')}
                </Button>
              </Stack>
              <Stack direction="row" spacing={0.75} sx={{ mt: 1.5, flexWrap: 'wrap', gap: 0.75 }}>
                <Chip
                  size="small"
                  label={t(`directory.roles.${member.role}`)}
                  color={member.role === 'militante' ? 'default' : 'primary'}
                  variant={member.role === 'militante' ? 'outlined' : 'filled'}
                />
                <EngagementChip points={member.engagementPoints} />
                {member.mapPrecision !== 'exact' ? (
                  <Chip
                    size="small"
                    variant="outlined"
                    icon={<LockIcon />}
                    label={t(`map.${member.mapPrecision as MapPrecision}`)}
                  />
                ) : null}
              </Stack>
              {member.bio ? (
                <Typography
                  variant="body2"
                  color="text.secondary"
                  sx={{
                    mt: 1.5,
                    display: '-webkit-box',
                    WebkitLineClamp: 3,
                    WebkitBoxOrient: 'vertical',
                    overflow: 'hidden',
                  }}
                >
                  {member.bio}
                </Typography>
              ) : null}
            </Paper>
          ))}
        </Box>
      ) : null}

      {pagination && pagination.totalPages > 1 ? (
        <Stack alignItems="center" sx={{ mt: 3 }}>
          <Pagination
            count={pagination.totalPages}
            page={pagination.page}
            onChange={(_, nextPage) => setPage(nextPage)}
            color="primary"
            getItemAriaLabel={(type, value) =>
              type === 'page'
                ? t('directory.paginationPage', { page: value })
                : t('directory.paginationBoundary')
            }
          />
        </Stack>
      ) : null}
    </Box>
  )
}
