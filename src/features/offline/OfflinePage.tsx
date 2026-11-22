import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import List from '@mui/material/List'
import ListItem from '@mui/material/ListItem'
import ListItemText from '@mui/material/ListItemText'
import Paper from '@mui/material/Paper'
import Typography from '@mui/material/Typography'
import WifiOffIcon from '@mui/icons-material/WifiOff'
import { Link as RouterLink } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useOnlineStatus } from '@/core/hooks/useOnlineStatus'

export function OfflinePage() {
  const { t } = useTranslation()
  const isOnline = useOnlineStatus()

  return (
    <Box sx={{ maxWidth: 640 }}>
      <Paper variant="outlined" sx={{ p: 3, textAlign: 'center' }}>
        <WifiOffIcon sx={{ fontSize: 56 }} color="warning" />
        <Typography variant="h5" component="h1" sx={{ mt: 1 }}>
          {isOnline ? 'Conexão restabelecida' : t('pwa.offlineTitle')}
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
          {isOnline ? 'Você pode continuar navegando normalmente.' : t('pwa.offlineBody')}
        </Typography>
        <Box sx={{ display: 'flex', gap: 1, justifyContent: 'center', mt: 3 }}>
          <Button component={RouterLink} to="/feed" variant="contained">
            {t('nav.feed')}
          </Button>
          <Button component={RouterLink} to="/eventos" variant="outlined">
            {t('nav.events')}
          </Button>
        </Box>
      </Paper>

      <Typography variant="subtitle2" sx={{ mt: 3, mb: 1 }}>
        O que continua disponível offline
      </Typography>
      <Paper variant="outlined">
        <List dense>
          <ListItem>
            <ListItemText
              primary="Casca do app (HTML, JS e CSS)"
              secondary="Estratégia precache do Workbox"
            />
          </ListItem>
          <ListItem>
            <ListItemText
              primary="Tiles do mapa já visitados"
              secondary="CacheFirst por 14 dias no cache osm-tiles"
            />
          </ListItem>
          <ListItem>
            <ListItemText
              primary="Imagens estáticas"
              secondary="StaleWhileRevalidate no cache de imagens"
            />
          </ListItem>
          <ListItem>
            <ListItemText
              primary="Respostas autenticadas da API"
              secondary="Nunca são cacheadas pelo Service Worker (segurança/LGPD)"
            />
          </ListItem>
        </List>
      </Paper>
    </Box>
  )
}
