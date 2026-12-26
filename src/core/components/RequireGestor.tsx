import type { ReactNode } from 'react'
import Alert from '@mui/material/Alert'
import AlertTitle from '@mui/material/AlertTitle'
import Button from '@mui/material/Button'
import Box from '@mui/material/Box'
import { useTranslation } from 'react-i18next'
import { Link as RouterLink } from 'react-router-dom'
import { useAuthStore } from '@/core/stores/auth.store'

/**
 * Hierarquia (decisão do titular): rotas da **organização** (ex.: mapa de
 * militantes, com localização) exigem `admin` ou `dirigente` — o militante
 * não acessa localização. A decisão real é do servidor (`403` no
 * `GET /members/map`); aqui é a conveniência de interface.
 */
export function RequireGestor({ children }: { children: ReactNode }) {
  const { t } = useTranslation()
  const role = useAuthStore((state) => state.member?.role)
  const gestor = role === 'admin' || role === 'dirigente'

  if (!gestor) {
    return (
      <Box sx={{ maxWidth: 560 }}>
        <Alert severity="warning">
          <AlertTitle>{t('map.accessDenied')}</AlertTitle>
          <Button component={RouterLink} to="/diretorio" sx={{ mt: 2 }}>
            {t('nav.directory')}
          </Button>
        </Alert>
      </Box>
    )
  }

  return <>{children}</>
}
