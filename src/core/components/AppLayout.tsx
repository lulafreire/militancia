import { useState } from 'react'
import Alert from '@mui/material/Alert'
import AppBar from '@mui/material/AppBar'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Container from '@mui/material/Container'
import Divider from '@mui/material/Divider'
import Drawer from '@mui/material/Drawer'
import Badge from '@mui/material/Badge'
import IconButton from '@mui/material/IconButton'
import NotificationsIcon from '@mui/icons-material/Notifications'
import { useUnreadNotifications } from '@/features/notifications/hooks/useUnreadNotifications'
import Link from '@mui/material/Link'
import List from '@mui/material/List'
import ListItemButton from '@mui/material/ListItemButton'
import ListItemIcon from '@mui/material/ListItemIcon'
import ListItemText from '@mui/material/ListItemText'
import Menu from '@mui/material/Menu'
import MenuItem from '@mui/material/MenuItem'
import Stack from '@mui/material/Stack'
import Toolbar from '@mui/material/Toolbar'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import AdminPanelSettingsIcon from '@mui/icons-material/AdminPanelSettings'
import DarkModeIcon from '@mui/icons-material/DarkMode'
import EventIcon from '@mui/icons-material/Event'
import ForumIcon from '@mui/icons-material/Forum'
import LightModeIcon from '@mui/icons-material/LightMode'
import LogoutIcon from '@mui/icons-material/Logout'
import MapIcon from '@mui/icons-material/Map'
import MenuIcon from '@mui/icons-material/Menu'
import PeopleIcon from '@mui/icons-material/People'
import PersonIcon from '@mui/icons-material/Person'
import RssFeedIcon from '@mui/icons-material/RssFeed'
import { Link as RouterLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { appConfig } from '@/core/config/appConfig'
import { logout } from '@/core/services/auth.service'
import { useAuthStore } from '@/core/stores/auth.store'
import { useUiStore } from '@/core/stores/ui.store'
import { InitialsAvatar } from '@/core/components/InitialsAvatar'

import { OfflineBanner } from '@/core/components/OfflineBanner'
import { LanguageSelector } from '@/core/components/LanguageSelector'
import { useOfflineQueue } from '@/core/hooks/useOfflineQueue'
import { initials } from '@/core/utils/format'

const NAV_ITEMS = [
  { key: 'feed', path: '/feed', icon: RssFeedIcon },
  { key: 'events', path: '/eventos', icon: EventIcon },
  { key: 'directory', path: '/diretorio', icon: PeopleIcon },
  { key: 'chat', path: '/chat', icon: ForumIcon },
  { key: 'map', path: '/mapa', icon: MapIcon, gestorOnly: true },
  { key: 'admin', path: '/admin', icon: AdminPanelSettingsIcon, adminOnly: true },
] as const

export function AppLayout() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const location = useLocation()
  const member = useAuthStore((state) => state.member)
  const clearSession = useAuthStore((state) => state.clear)
  const themeMode = useUiStore((state) => state.themeMode)
  const toggleTheme = useUiStore((state) => state.toggleTheme)
  const drawerOpen = useUiStore((state) => state.drawerOpen)
  const setDrawerOpen = useUiStore((state) => state.setDrawerOpen)
  const { pending } = useOfflineQueue()
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null)

  // F5 — contador de notificações não lidas (sino no cabeçalho).
  const { unreadCount } = useUnreadNotifications()

  const gestor = member?.role === 'admin' || member?.role === 'dirigente'
  const items = NAV_ITEMS.filter(
    (item) =>
      (!('adminOnly' in item && item.adminOnly) || member?.role === 'admin') &&
      (!('gestorOnly' in item && item.gestorOnly) || gestor),
  )
  const isActive = (path: string) =>
    location.pathname === path || location.pathname.startsWith(`${path}/`)

  const handleLogout = async () => {
    setMenuAnchor(null)
    try {
      await logout()
    } finally {
      clearSession()
      navigate('/login', { replace: true })
    }
  }

  return (
    <Box sx={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <Link
        href="#conteudo-principal"
        sx={{
          position: 'fixed',
          top: 8,
          left: 8,
          zIndex: (theme) => theme.zIndex.tooltip + 1,
          px: 1.5,
          py: 1,
          borderRadius: 1,
          bgcolor: 'background.paper',
          color: 'primary.main',
          fontWeight: 700,
          textDecoration: 'none',
          boxShadow: 3,
          transform: 'translateY(-150%)',
          transition: 'transform 120ms ease',
          '&:focus': { transform: 'translateY(0)' },
        }}
      >
        {t('common.skipToContent')}
      </Link>
      <AppBar position="sticky" sx={{ bgcolor: 'background.paper', color: 'text.primary' }}>
        <Toolbar sx={{ gap: 1 }}>
          <IconButton
            edge="start"
            sx={{ display: { md: 'none' } }}
            onClick={() => setDrawerOpen(true)}
            aria-label={t('nav.openMenu')}
            aria-controls="main-navigation-drawer"
            aria-expanded={drawerOpen}
          >
            <MenuIcon />
          </IconButton>
          <Box
            component={RouterLink}
            to="/feed"
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 1.2,
              color: 'inherit',
              textDecoration: 'none',
            }}
          >
            <Box
              component="img"
              src={appConfig.logoUrl}
              alt=""
              sx={{ width: 32, height: 32, borderRadius: '8px' }}
            />
            <Box>
              <Typography variant="subtitle1" fontWeight={700} lineHeight={1.2}>
                {t('app.name')}
              </Typography>
              <Typography variant="caption" color="text.secondary" lineHeight={1}>
                {appConfig.partyName}
              </Typography>
            </Box>
          </Box>
          <Box sx={{ display: { xs: 'none', md: 'flex' }, gap: 0.5, ml: 3, flex: 1 }}>
            {items.map((item) => (
              <Button
                key={item.path}
                component={RouterLink}
                to={item.path}
                startIcon={<item.icon />}
                color={isActive(item.path) ? 'primary' : 'inherit'}
                sx={{ color: isActive(item.path) ? 'primary.main' : 'text.primary' }}
              >
                {t(`nav.${item.key}`)}
              </Button>
            ))}
          </Box>
          <Box sx={{ flex: 1, display: { md: 'none' } }} />
          {/* F5 — sino de notificações com contador de não lidas. */}
          <Tooltip title={t('notifications.title')}>
            <IconButton
              onClick={() => navigate('/notificacoes')}
              aria-label={t('notifications.title')}
            >
              <Badge
                variant="dot"
                color="primary"
                invisible={unreadCount === 0}
              >
                <NotificationsIcon />
              </Badge>
            </IconButton>
          </Tooltip>
          <Tooltip title={t('profile.theme')}>
            <IconButton onClick={toggleTheme} aria-label={t('profile.theme')}>
              {themeMode === 'light' ? <DarkModeIcon /> : <LightModeIcon />}
            </IconButton>
          </Tooltip>
          <IconButton
            onClick={(event) => setMenuAnchor(event.currentTarget)}
            // O nome acessível precisa conter as iniciais visíveis do avatar:
            // a regra "Label in Name" (WCAG 2.5.3) exige que todo texto visível
            // do controle também esteja no nome acessível. Parênteses não valem
            // (o axe os remove antes da comparação), por isso o espaço simples.
            aria-label={`${t('nav.profile')} ${initials(member?.name ?? '?')}`}
          >
            <InitialsAvatar name={member?.name ?? '?'} avatarUrl={member?.avatarUrl} size={34} />
          </IconButton>
          <Menu
            anchorEl={menuAnchor}
            open={Boolean(menuAnchor)}
            onClose={() => setMenuAnchor(null)}
          >
            <MenuItem
              onClick={() => {
                setMenuAnchor(null)
                navigate('/perfil')
              }}
            >
              <PersonIcon fontSize="small" sx={{ mr: 1 }} />
              {t('nav.profile')}
            </MenuItem>
            <MenuItem onClick={() => void handleLogout()}>
              <LogoutIcon fontSize="small" sx={{ mr: 1 }} />
              {t('nav.logout')}
            </MenuItem>
          </Menu>
        </Toolbar>
      </AppBar>

      <Drawer
        id="main-navigation-drawer"
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        aria-label={t('nav.mainMenu')}
      >
        <Box sx={{ width: 268 }}>
          <Box sx={{ p: 2, display: 'flex', gap: 1.5, alignItems: 'center' }}>
            <InitialsAvatar name={member?.name ?? '?'} avatarUrl={member?.avatarUrl} size={44} />
            <Box sx={{ minWidth: 0 }}>
              <Typography fontWeight={700} noWrap>
                {member?.name}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {member?.city} · {member?.state}
              </Typography>
            </Box>
          </Box>
          <Divider />
          <List>
            {items.map((item) => (
              <ListItemButton
                key={item.path}
                component={RouterLink}
                to={item.path}
                selected={isActive(item.path)}
                onClick={() => setDrawerOpen(false)}
              >
                <ListItemIcon>
                  <item.icon />
                </ListItemIcon>
                <ListItemText primary={t(`nav.${item.key}`)} />
              </ListItemButton>
            ))}
          </List>
          <Divider />
          <Box sx={{ p: 2 }}>
            <LanguageSelector label={t('language.change')} />
          </Box>
        </Box>
      </Drawer>

      <Container
        component="main"
        id="conteudo-principal"
        tabIndex={-1}
        maxWidth="lg"
        sx={{ py: 3, flex: 1, width: '100%' }}
      >
        <OfflineBanner />
        {pending > 0 ? (
          <Alert severity="info" sx={{ mb: 2 }}>
            {t('pwa.pendingActions', { count: pending })}
          </Alert>
        ) : null}
        <Outlet />
      </Container>

      <Box component="footer" sx={{ borderTop: 1, borderColor: 'divider', py: 2 }}>
        <Container maxWidth="lg">
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            spacing={1.5}
            alignItems={{ xs: 'flex-start', sm: 'center' }}
            flexWrap="wrap"
          >
            <Typography variant="caption" color="text.secondary">
              {t('app.name')} · {appConfig.partyName}
            </Typography>
            <Link
              href={appConfig.officialLinks.site}
              target="_blank"
              rel="noreferrer"
              color="inherit"
              variant="caption"
            >
              Site
            </Link>
            <Link
              href={appConfig.officialLinks.instagram}
              target="_blank"
              rel="noreferrer"
              color="inherit"
              variant="caption"
            >
              Instagram
            </Link>
            <Link
              href={appConfig.officialLinks.youtube}
              target="_blank"
              rel="noreferrer"
              color="inherit"
              variant="caption"
            >
              YouTube
            </Link>
            <Link
              href={appConfig.officialLinks.whatsapp}
              target="_blank"
              rel="noreferrer"
              color="inherit"
              variant="caption"
            >
              WhatsApp
            </Link>
          </Stack>
        </Container>
      </Box>
    </Box>
  )
}
