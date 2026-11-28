import { useEffect, useState } from 'react'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import CircularProgress from '@mui/material/CircularProgress'
import Typography from '@mui/material/Typography'
import { useTranslation } from 'react-i18next'
import { generateQrCodeDataUrl } from '@/core/services/qrcode.service'

interface QrCodeProps {
  /** Conteúdo codificado no QR (URL de check-in ou código do evento). */
  value: string
  size?: number
  /** Texto auxiliar exibido abaixo do QR. */
  label?: string
}

/** Exibe o QR code gerado sob demanda. */
export function QrCode({ value, size = 240, label }: QrCodeProps) {
  const { t } = useTranslation()
  const [dataUrl, setDataUrl] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    setDataUrl(null)
    setError(null)

    void generateQrCodeDataUrl(value, { size })
      .then((url) => {
        if (active) setDataUrl(url)
      })
      .catch(() => {
        if (active) setError(t('common.error'))
      })

    return () => {
      active = false
    }
  }, [value, size, t])

  if (error) {
    return (
      <Alert severity="error" sx={{ maxWidth: size + 32 }}>
        {error}
      </Alert>
    )
  }

  if (!dataUrl) {
    return (
      <Box
        sx={{
          width: size,
          height: size,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <CircularProgress aria-label={t('common.loading')} />
      </Box>
    )
  }

  return (
    <Box sx={{ textAlign: 'center' }}>
      <Box
        component="img"
        src={dataUrl}
        alt={label ?? t('events.qrTitle')}
        data-testid="qr-code"
        sx={{ width: size, height: size, borderRadius: 2, bgcolor: 'background.paper' }}
      />
      {label ? (
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
          {label}
        </Typography>
      ) : null}
    </Box>
  )
}
