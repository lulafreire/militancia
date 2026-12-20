import { Fragment, useState } from 'react'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogContentText from '@mui/material/DialogContentText'
import DialogTitle from '@mui/material/DialogTitle'
import Link from '@mui/material/Link'
import Typography, { type TypographyProps } from '@mui/material/Typography'
import { useTranslation } from 'react-i18next'
import { linkifyTexto } from '@/core/utils/linkify'

interface LinkifiedTextProps extends TypographyProps {
  /** Texto digitado por usuários (post, comentário ou mensagem de chat). */
  texto: string
}

/**
 * Texto com URLs automaticamente clicáveis (feed, comentários e chat).
 *
 * Segurança:
 *  - só `http`/`https`/`www.` viram link (`javascript:` etc. ficam como texto);
 *  - o clique NUNCA navega direto: abre um aviso "sair do app" exibindo o
 *    endereço completo (antifishing) e só então `window.open` com
 *    `noopener,noreferrer` — a aba aberta não recebe acesso a `window.opener`
 *    (tabnabbing) nem o referrer completo.
 *  - a renderização é feita com componentes React (texto escapado), sem HTML
 *    injetado — o modelo anti-XSS do app não muda.
 */
export function LinkifiedText({ texto, ...tipografia }: LinkifiedTextProps) {
  const { t } = useTranslation()
  const [pendente, setPendente] = useState<string | null>(null)
  const segmentos = linkifyTexto(texto)

  const abrir = (href: string) => {
    window.open(href, '_blank', 'noopener,noreferrer')
    setPendente(null)
  }

  return (
    <>
      <Typography {...tipografia}>
        {segmentos.map((segmento, indice) =>
          segmento.tipo === 'texto' ? (
            <Fragment key={indice}>{segmento.valor}</Fragment>
          ) : (
            <Link
              key={indice}
              href={segmento.href}
              onClick={(event) => {
                event.preventDefault()
                setPendente(segmento.href ?? null)
              }}
              // Redundância defensiva: o caminho real de abertura é o diálogo.
              target="_blank"
              rel="noopener noreferrer nofollow"
            >
              {segmento.valor}
            </Link>
          ),
        )}
      </Typography>
      <Dialog
        open={pendente !== null}
        onClose={() => setPendente(null)}
        aria-labelledby="linkified-leaving-title"
        aria-describedby="linkified-leaving-description"
      >
        <DialogTitle id="linkified-leaving-title">
          {t('security.leavingTitle')}
        </DialogTitle>
        <DialogContent>
          <DialogContentText id="linkified-leaving-description" sx={{ mb: 1.5 }}>
            {t('security.leavingBody')}
          </DialogContentText>
          {/* O endereço completo em destaque: o usuário confere para onde vai. */}
          <Typography variant="body2" sx={{ wordBreak: 'break-all', fontWeight: 700 }}>
            {pendente}
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setPendente(null)}>{t('security.stayButton')}</Button>
          <Button
            variant="contained"
            onClick={() => {
              if (pendente) abrir(pendente)
            }}
          >
            {t('security.leaveButton')}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  )
}
