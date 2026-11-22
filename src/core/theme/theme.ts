import { createTheme, type Theme } from '@mui/material/styles'
import { ptBR } from '@mui/material/locale'
import { appConfig } from '@/core/config/appConfig'

export type ThemeMode = 'light' | 'dark'

const fontFamily = [
  'system-ui',
  '-apple-system',
  'Segoe UI',
  'Roboto',
  'Helvetica Neue',
  'Arial',
  'sans-serif',
].join(',')

// Tema MUI com a identidade do partido (vermelho institucional + dourado).
export function createAppTheme(mode: ThemeMode): Theme {
  return createTheme(
    {
      palette: {
        mode,
        primary: { main: appConfig.colors.primary },
        secondary: { main: appConfig.colors.secondary },
        background: {
          default: mode === 'light' ? '#f7f7f5' : '#121212',
        },
      },
      shape: { borderRadius: 12 },
      typography: {
        fontFamily,
        h4: { fontWeight: 700 },
        h5: { fontWeight: 700 },
        h6: { fontWeight: 700 },
        button: { textTransform: 'none', fontWeight: 600 },
      },
      components: {
        MuiButton: {
          defaultProps: { disableElevation: true },
          styleOverrides: { root: { borderRadius: 999, paddingInline: 20 } },
        },
        MuiAppBar: {
          defaultProps: { color: 'default', elevation: 0 },
          styleOverrides: {
            root: ({ theme }) => ({
              borderBottom: `1px solid ${theme.palette.divider}`,
              backdropFilter: 'blur(8px)',
            }),
          },
        },
        MuiCard: {
          defaultProps: { elevation: 0 },
          styleOverrides: {
            root: ({ theme }) => ({
              border: `1px solid ${theme.palette.divider}`,
            }),
          },
        },
        MuiChip: { styleOverrides: { root: { fontWeight: 600 } } },
        MuiTextField: {
          defaultProps: { size: 'small', fullWidth: true },
        },
      },
    },
    ptBR,
  )
}
