import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import IconButton from '@mui/material/IconButton'
import Paper from '@mui/material/Paper'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import MapIcon from '@mui/icons-material/Map'
import LockIcon from '@mui/icons-material/Lock'
import type { ReactElement } from 'react'
import { Link as RouterLink, useNavigate, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { LoadingState } from '@/core/components/LoadingState'
import { ErrorState } from '@/core/components/ErrorState'
import { InitialsAvatar } from '@/core/components/InitialsAvatar'
import { EngagementChip } from '@/core/components/EngagementChip'
import FacebookIcon from '@mui/icons-material/Facebook'
import InstagramIcon from '@mui/icons-material/Instagram'
import LinkedInIcon from '@mui/icons-material/LinkedIn'
import XIcon from '@mui/icons-material/X'
import { formatDate } from '@/core/utils/format'
import type { MapPrecision } from '@/core/types/domain'
import { useAuthStore } from '@/core/stores/auth.store'
import { useMemberProfile } from './hooks/useDirectory'
import { InteractionsAdminSection } from './components/InteractionsAdminSection'

/** Página de detalhe do militante (P1-05). */
export function MemberProfilePage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { memberId } = useParams<{ memberId: string }>()
  const profile = useMemberProfile(memberId)
  const viewer = useAuthStore((state) => state.member)
  // F3 — seção de interações apenas para a organização (a permissão real é do servidor).
  const souGestor = viewer?.role === 'admin' || viewer?.role === 'dirigente'

  if (profile.isLoading) return <LoadingState variant="detail" />
  if (profile.isError || !profile.data) {
    return <ErrorState message={t('directory.notFound')} onRetry={() => void profile.refetch()} />
  }

  const member = profile.data

  // F1 — redes sociais clicáveis do militante (só as informadas).
  const socialIcons = [
    { rede: 'instagram', url: member.socialLinks?.instagram, icone: <InstagramIcon />, rotulo: 'Instagram' },
    { rede: 'facebook', url: member.socialLinks?.facebook, icone: <FacebookIcon />, rotulo: 'Facebook' },
    { rede: 'x', url: member.socialLinks?.x, icone: <XIcon />, rotulo: 'X (Twitter)' },
    { rede: 'linkedin', url: member.socialLinks?.linkedin, icone: <LinkedInIcon />, rotulo: 'LinkedIn' },
  ].filter(
    (item): item is { rede: string; url: string; icone: ReactElement; rotulo: string } =>
      typeof item.url === 'string' && item.url.length > 0,
  )

  return (
    <Box sx={{ maxWidth: 720 }}>
      <Button
        component={RouterLink}
        to="/diretorio"
        startIcon={<ArrowBackIcon />}
        size="small"
        sx={{ mb: 2 }}
      >
        {t('directory.title')}
      </Button>

      <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 } }}>
        <Stack spacing={2}>
          <Stack direction="row" spacing={2} alignItems="center">
            <InitialsAvatar name={member.name} avatarUrl={member.avatarUrl} size={72} />
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="h6" component="h1">
                {member.name}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {member.city} · {member.state}
              </Typography>
              <Typography variant="caption" color="text.secondary" display="block">
                {t('directory.memberSince', { date: formatDate(member.joinedAt) })}
              </Typography>
            </Box>
          </Stack>

          <Stack direction="row" spacing={0.75} flexWrap="wrap" gap={0.75}>
            <Chip
              size="small"
              label={t(`directory.roles.${member.role}`)}
              color={member.role === 'militante' ? 'default' : 'primary'}
              variant={member.role === 'militante' ? 'outlined' : 'filled'}
            />
            <EngagementChip points={member.engagementPoints} />
            {/* Hierarquia: o rótulo de privacidade da localização é da organização
                (o servidor omite o campo na visualização do militante). */}
            {souGestor && member.mapPrecision && member.mapPrecision !== 'exact' ? (
              <Chip
                size="small"
                variant="outlined"
                icon={<LockIcon />}
                label={t(`map.${member.mapPrecision as MapPrecision}`)}
              />
            ) : null}
          </Stack>

          {member.bio ? (
            <Typography variant="body1" color="text.secondary">
              {member.bio}
            </Typography>
          ) : null}

          {/* F2 — áreas de interesse do militante. */}
          {member.interests && member.interests.length > 0 ? (
            <Stack direction="row" spacing={0.75} flexWrap="wrap" gap={0.75}>
              {member.interests.map((area) => (
                <Chip key={area} size="small" variant="outlined" label={t(`interests.${area}`)} />
              ))}
            </Stack>
          ) : null}

          {/* F1 — redes sociais clicáveis do militante. */}
          {socialIcons.length > 0 ? (
            <Stack direction="row" spacing={1}>
              {socialIcons.map(({ rede, url, icone, rotulo }) => (
                <a key={rede} href={url} target="_blank" rel="noopener noreferrer" aria-label={rotulo}>
                  <IconButton size="small">{icone}</IconButton>
                </a>
              ))}
            </Stack>
          ) : null}

          {/* Hierarquia: apenas admin/dirigente navegam à localização. */}
          {souGestor ? (
            <Button
              variant="outlined"
              startIcon={<MapIcon />}
              onClick={() => navigate(`/mapa?militante=${member.id}`)}
            >
              {t('directory.viewOnMap')}
            </Button>
          ) : null}
        </Stack>
      </Paper>

      {/* F3 — mobilização individualizada: registro + histórico (visão admin). */}
      {souGestor ? <InteractionsAdminSection memberId={member.id} /> : null}
    </Box>
  )
}
