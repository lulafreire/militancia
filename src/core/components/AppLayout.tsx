import { useState } from 'react'
import AppBar from '@mui/material/AppBar'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Container from '@mui/material/Container'
import Divider from '@mui/material/Divider'
import Drawer from '@mui/material/Drawer'
import IconButton from '@mui/material/IconButton'
import Link from '@mui/material/Link'
import List from '@mui/material/List'
import ListItemButton from '@mui/material/ListItemButton'
import ListItemIcon from '@mui/material/ListItemIcon'
import ListItemText from '@mui/material/ListItemText'
import Menu from '@mui/material/Menu'
import MenuItem from '@mui/material/MenuItem'
import Toolbar from '@mui/material/Toolbar'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import AdminPanelSettingsIcon from '@mui/icons-material/AdminPanelSettings'
import DarkModeIcon from '@mui/icons-material/DarkMode'
import EventIcon from '@mui/icons-material/Event'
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
import { InstallBanner } from '@/core/components/InstallBanner'
import { OfflineBanner } from '@/core/components/OfflineBanner'

const NAV_ITEMS = [
  { key: 'feed', path: '/feed', icon: RssFeedIcon },
  { key: 'events', path: '/eventos', icon: EventIcon },
  { key: 'directory', path: '/diretorio', icon: PeopleIcon },
  { key: 'map', path: '/mapa', icon: MapIcon },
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
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null)

  const items = NAV_ITEMS.filter(
    (item) => !('adminOnly' in item && item.adminOnly) || member?.role === 'admin',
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
      <AppBar position="sticky" sx={{ bgcolor: 'background.paper', color: 'text.primary' }}>
        <Toolbar sx={{ gap: 1 }}>
          <IconButton
            edge="start"
            sx={{ display: { md: 'none' } }}
            onClick={() => setDrawerOpen(true)}
            aria-label={t('nav.feed')}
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
          <Tooltip title={t('profile.theme')}>
            <IconButton onClick={toggleTheme} aria-label={t('profile.theme')}>
              {themeMode === 'light' ? <DarkModeIcon /> : <LightModeIcon />}
            </IconButton>
          </Tooltip>
          <IconButton
            onClick={(event) => setMenuAnchor(event.currentTarget)}
            aria-label={t('nav.profile')}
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

      <Drawer open={drawerOpen} onClose={() => setDrawerOpen(false)}>
        <Box sx={{ width: 268 }} role="presentation" onClick={() => setDrawerOpen(false)}>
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
              >
                <ListItemIcon>
                  <item.icon />
                </ListItemIcon>
                <ListItemText primary={t(`nav.${item.key}`)} />
              </ListItemButton>
            ))}
          </List>
        </Box>
      </Drawer>

      <Container maxWidth="lg" sx={{ py: 3, flex: 1, width: '100%' }}>
        <OfflineBanner />
        <InstallBanner />
        <Outlet />
      </Container>

      <Box component="footer" sx={{ borderTop: 1, borderColor: 'divider', py: 2 }}>
        <Container maxWidth="lg">
          <Typography variant="caption" color="text.secondary">
            {t('app.name')} · {appConfig.partyName} ·{' '}
            <Link
              href={appConfig.officialLinks.site}
              target="_blank"
              rel="noreferrer"
              color="inherit"
            >
              {appConfig.officialLinks.site.replace('https://', '')}
            </Link>
          </Typography>
        </Container>
      </Box>
    </Box>
  )
}
