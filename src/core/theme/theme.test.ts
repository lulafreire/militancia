import { describe, expect, it } from 'vitest'
import { appConfig } from '@/core/config/appConfig'
import { createAppTheme } from './theme'

describe('createAppTheme', () => {
  it('cria o tema claro com as cores institucionais', () => {
    const theme = createAppTheme('light')

    expect(theme.palette.mode).toBe('light')
    expect(theme.palette.primary.main).toBe(appConfig.colors.primary)
    expect(theme.palette.secondary.main).toBe(appConfig.colors.secondary)
    expect(theme.palette.background.default).toBe('#f7f7f5')
  })

  it('cria o tema escuro com fundo escuro', () => {
    const theme = createAppTheme('dark')

    expect(theme.palette.mode).toBe('dark')
    expect(theme.palette.background.default).toBe('#121212')
    expect(theme.palette.primary.main).toBe(appConfig.colors.primary)
  })

  it('mantém a tipografia institucional', () => {
    const theme = createAppTheme('light')

    expect(theme.shape.borderRadius).toBe(12)
    expect(theme.typography.h4.fontWeight).toBe(700)
    expect(theme.typography.h5.fontWeight).toBe(700)
    expect(theme.typography.h6.fontWeight).toBe(700)
    expect(theme.typography.button.textTransform).toBe('none')
    expect(theme.typography.button.fontWeight).toBe(600)
    expect(theme.typography.fontFamily).toContain('system-ui')
  })

  it('configura os componentes do MUI', () => {
    const theme = createAppTheme('light')

    expect(theme.components?.MuiButton?.defaultProps?.disableElevation).toBe(true)
    expect(theme.components?.MuiAppBar?.defaultProps?.elevation).toBe(0)
    expect(theme.components?.MuiCard?.defaultProps?.elevation).toBe(0)
    expect(theme.components?.MuiTextField?.defaultProps?.size).toBe('small')
    expect(theme.components?.MuiTextField?.defaultProps?.fullWidth).toBe(true)
  })

  it('aplica o locale pt-BR nos componentes', () => {
    const theme = createAppTheme('light')

    expect(theme.components?.MuiAlert?.defaultProps?.closeText).toBe('Fechar')
    expect(theme.components?.MuiAutocomplete?.defaultProps?.closeText).toBe('Fechar')
  })
})
