import { Component, type ErrorInfo, type ReactNode } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Paper from '@mui/material/Paper'
import Typography from '@mui/material/Typography'
import { captureException } from '@/core/services/errorReporter'
import i18n from '@/core/i18n'

interface ErrorBoundaryProps {
  children: ReactNode
}

interface ErrorBoundaryState {
  error: Error | null
}

/**
 * Captura erros de renderização e os envia para o painel de observabilidade,
 * exibindo uma mensagem amigável em vez de uma tela branca.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error }
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    void captureException(error, {
      componentStack: errorInfo.componentStack ?? undefined,
      route: typeof window !== 'undefined' ? window.location.pathname : undefined,
    })
  }

  private handleReload = (): void => {
    if (typeof window !== 'undefined') window.location.reload()
  }

  render(): ReactNode {
    if (!this.state.error) return this.props.children

    return (
      <Box sx={{ p: 3 }}>
        <Paper variant="outlined" sx={{ p: 3, maxWidth: 560 }}>
          <Typography variant="h6" gutterBottom>
            {i18n.t('errors.boundaryTitle')}
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            {i18n.t('errors.boundaryBody')}
          </Typography>
          <Button variant="contained" onClick={this.handleReload}>
            {i18n.t('errors.reload')}
          </Button>
        </Paper>
      </Box>
    )
  }
}
