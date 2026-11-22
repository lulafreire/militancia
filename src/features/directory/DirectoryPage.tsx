import { useMemo, useState } from 'react'
import Box from '@mui/material/Box'
import Paper from '@mui/material/Paper'
import Stack from '@mui/material/Stack'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import MenuItem from '@mui/material/MenuItem'
import Chip from '@mui/material/Chip'
import LockIcon from '@mui/icons-material/Lock'
import { useTranslation } from 'react-i18next'
import { PageHeader } from '@/core/components/PageHeader'
import { LoadingState } from '@/core/components/LoadingState'
import { ErrorState } from '@/core/components/ErrorState'
import { InitialsAvatar } from '@/core/components/InitialsAvatar'
import { EngagementChip } from '@/core/components/EngagementChip'
import type { MemberRole, MapPrecision } from '@/core/types/domain'
import { useDirectoryMembers } from './hooks/useDirectory'

const ROLE_LABELS: Record<MemberRole, string> = {
  militante: 'Militante',
  coordenador: 'Coordenador(a)',
  admin: 'Admin',
}

export function DirectoryPage() {
  const { t } = useTranslation()
  const directory = useDirectoryMembers()
  const [search, setSearch] = useState('')
  const [city, setCity] = useState('all')
  const [role, setRole] = useState<MemberRole | 'all'>('all')

  const cities = useMemo(
    () =>
      Array.from(new Set((directory.data ?? []).map((member) => member.city))).sort((a, b) =>
        a.localeCompare(b, 'pt-BR'),
      ),
    [directory.data],
  )

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase()
    return (directory.data ?? []).filter((member) => {
      const matchesQuery =
        query.length === 0 ||
        member.name.toLowerCase().includes(query) ||
        member.city.toLowerCase().includes(query) ||
        (member.bio ?? '').toLowerCase().includes(query)
      const matchesCity = city === 'all' || member.city === city
      const matchesRole = role === 'all' || member.role === role
      return matchesQuery && matchesCity && matchesRole
    })
  }, [directory.data, search, city, role])

  return (
    <Box>
      <PageHeader
        title={t('directory.title')}
        subtitle={`${filtered.length} ${t('map.members')}`}
      />

      <Paper variant="outlined" sx={{ p: 2, mb: 3 }}>
        <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
          <TextField
            label={t('directory.search')}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <TextField
            select
            label={t('map.cities')}
            value={city}
            onChange={(event) => setCity(event.target.value)}
            sx={{ minWidth: 200 }}
          >
            <MenuItem value="all">{t('directory.allCities')}</MenuItem>
            {cities.map((cityName) => (
              <MenuItem key={cityName} value={cityName}>
                {cityName}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            select
            label={t('map.roles')}
            value={role}
            onChange={(event) => setRole(event.target.value as MemberRole | 'all')}
            sx={{ minWidth: 200 }}
          >
            <MenuItem value="all">{t('directory.allRoles')}</MenuItem>
            <MenuItem value="militante">{ROLE_LABELS.militante}</MenuItem>
            <MenuItem value="coordenador">{ROLE_LABELS.coordenador}</MenuItem>
            <MenuItem value="admin">{ROLE_LABELS.admin}</MenuItem>
          </TextField>
        </Stack>
      </Paper>

      {directory.isLoading ? <LoadingState /> : null}
      {directory.isError ? <ErrorState onRetry={() => void directory.refetch()} /> : null}

      {directory.data && filtered.length === 0 ? (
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
          {filtered.map((member) => (
            <Paper key={member.id} variant="outlined" sx={{ p: 2 }}>
              <Stack direction="row" spacing={1.5} alignItems="center">
                <InitialsAvatar name={member.name} avatarUrl={member.avatarUrl} size={44} />
                <Box sx={{ minWidth: 0 }}>
                  <Typography variant="subtitle2" noWrap>
                    {member.name}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {member.city} · {member.state}
                  </Typography>
                </Box>
              </Stack>
              <Stack direction="row" spacing={0.75} sx={{ mt: 1.5, flexWrap: 'wrap', gap: 0.75 }}>
                <Chip
                  size="small"
                  label={ROLE_LABELS[member.role]}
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
    </Box>
  )
}
