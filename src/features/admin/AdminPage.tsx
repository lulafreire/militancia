import Box from '@mui/material/Box'
import Chip from '@mui/material/Chip'
import Divider from '@mui/material/Divider'
import LinearProgress from '@mui/material/LinearProgress'
import Paper from '@mui/material/Paper'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import EventIcon from '@mui/icons-material/Event'
import GroupsIcon from '@mui/icons-material/Groups'
import HowToRegIcon from '@mui/icons-material/HowToReg'
import RssFeedIcon from '@mui/icons-material/RssFeed'
import { useTheme } from '@mui/material/styles'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { useTranslation } from 'react-i18next'
import { PageHeader } from '@/core/components/PageHeader'
import { LoadingState } from '@/core/components/LoadingState'
import { ErrorState } from '@/core/components/ErrorState'
import { InitialsAvatar } from '@/core/components/InitialsAvatar'
import { EngagementChip } from '@/core/components/EngagementChip'
import { formatNumber, percent } from '@/core/utils/format'
import { MapView } from '@/features/map/components/MapView'
import { useMapMembers } from '@/features/map/hooks/useMapMembers'
import { useAdminSummary } from './hooks/useAdminSummary'

interface StatCardProps {
  label: string
  value: number
  icon: typeof GroupsIcon
}

function StatCard({ label, value, icon: Icon }: StatCardProps) {
  return (
    <Paper variant="outlined" sx={{ p: 2, display: 'flex', gap: 1.5, alignItems: 'center' }}>
      <Icon color="primary" />
      <Box>
        <Typography variant="h5" lineHeight={1.1}>
          {formatNumber(value)}
        </Typography>
        <Typography variant="caption" color="text.secondary">
          {label}
        </Typography>
      </Box>
    </Paper>
  )
}

export function AdminPage() {
  const { t } = useTranslation()
  const theme = useTheme()
  const summary = useAdminSummary()
  const mapMembers = useMapMembers()

  if (summary.isLoading) return <LoadingState />
  if (summary.isError || !summary.data) {
    return <ErrorState onRetry={() => void summary.refetch()} />
  }

  const data = summary.data
  const levelsWithMembers = data.membersByLevel.filter((entry) => entry.count > 0)

  return (
    <Box>
      <PageHeader title={t('admin.title')} subtitle={t('admin.stats')} />

      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr 1fr', md: 'repeat(4, 1fr)' },
          gap: 2,
          mb: 2,
        }}
      >
        <StatCard label="Militantes" value={data.totalMembers} icon={GroupsIcon} />
        <StatCard label="Publicações" value={data.totalPosts} icon={RssFeedIcon} />
        <StatCard label="Eventos" value={data.totalEvents} icon={EventIcon} />
        <StatCard label="RSVPs" value={data.totalRsvps} icon={HowToRegIcon} />
      </Box>

      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' },
          gap: 2,
          mb: 2,
        }}
      >
        <Paper variant="outlined" sx={{ p: 2 }}>
          <Typography variant="subtitle1" fontWeight={700} sx={{ mb: 2 }}>
            {t('admin.postsByAuthor')}
          </Typography>
          <Box sx={{ height: 260 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.postsByAuthor}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} interval={0} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar
                  dataKey="posts"
                  name="Publicações"
                  fill={theme.palette.primary.main}
                  radius={[6, 6, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </Box>
        </Paper>

        <Paper variant="outlined" sx={{ p: 2 }}>
          <Typography variant="subtitle1" fontWeight={700} sx={{ mb: 2 }}>
            {t('admin.membersByLevel')}
          </Typography>
          <Box sx={{ height: 260 }}>
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={levelsWithMembers}
                  dataKey="count"
                  nameKey="level"
                  innerRadius={50}
                  outerRadius={90}
                  paddingAngle={2}
                >
                  {levelsWithMembers.map((entry) => (
                    <Cell key={entry.level} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </Box>
        </Paper>
      </Box>

      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' },
          gap: 2,
        }}
      >
        <Paper variant="outlined" sx={{ p: 2 }}>
          <Typography variant="subtitle1" fontWeight={700} sx={{ mb: 2 }}>
            {t('admin.topMilitants')}
          </Typography>
          <Stack spacing={1.5} divider={<Divider flexItem />}>
            {data.topMilitants.map((entry, index) => (
              <Box key={entry.member.id} sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                <Chip size="small" label={`#${index + 1}`} color="primary" />
                <InitialsAvatar name={entry.member.name} avatarUrl={entry.member.avatarUrl} size={36} />
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography variant="subtitle2" noWrap>
                    {entry.member.name}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {entry.member.city} · {entry.member.state}
                  </Typography>
                </Box>
                <EngagementChip points={entry.points} />
              </Box>
            ))}
          </Stack>
        </Paper>

        <Paper variant="outlined" sx={{ p: 2 }}>
          <Typography variant="subtitle1" fontWeight={700} sx={{ mb: 1 }}>
            {t('admin.membersMap')}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {mapMembers.data
              ? `${formatNumber(mapMembers.data.length)} militantes · ${percent(
                  mapMembers.data.filter((member) => member.coordinatesObfuscated).length,
                  mapMembers.data.length,
                )}% com localização aproximada`
              : ''}
          </Typography>
          <Box sx={{ mt: 1, borderRadius: 2, overflow: 'hidden' }}>
            {mapMembers.data ? (
              <MapView members={mapMembers.data} height={320} />
            ) : (
              <LoadingState minHeight={320} />
            )}
          </Box>
        </Paper>
      </Box>

      <Box sx={{ mt: 2 }}>
        <LinearProgress
          variant="determinate"
          value={percent(data.topMilitants[0]?.points ?? 0, 1000)}
          sx={{ borderRadius: 999 }}
        />
        <Typography variant="caption" color="text.secondary">
          Meta do nível Líder: 1.000 pontos
        </Typography>
      </Box>
    </Box>
  )
}
