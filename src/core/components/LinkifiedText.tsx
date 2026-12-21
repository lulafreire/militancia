import { Fragment, useState } from 'react'
import { useNavigate } from 'react-router-dom'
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
 * Resolve a rota interna de um link do PRÓPRIO site (mesma origem) — ex.:
 * `https://militancia.lulafreire.com.br/eventos/…/publico` → `/eventos/…/publico`.
 * Retorna `null` para links externos (outras origens). URL relativa (`/…`) é
 * sempre interna; a comparação por origem também cobre deploys de preview.
 */
function rotaInterna(href: string): string | null {
  try {
    const url = new URL(href, window.location.href)
    if (url.origin !== window.location.origin) return null
    return url.pathname + url.search + url.hash
  } catch {
    return null
  }
}

/**
 * Texto com URLs automaticamente clicáveis (feed, comentários e chat).
 *
 * Segurança e navegação:
 *  - link do PRÓPRIO site (mesma origem): navega dentro do app (mesma aba,
 *    sessão preservada), sem aviso — é o caso dos links de eventos do site;
 *  - link externo: o clique NUNCA navega direto — abre o aviso "sair do app"
 *    com o endereço completo (antifishing) e só então `window.open` com
 *    `noopener,noreferrer` (a aba aberta não recebe acesso a `window.opener`
 *    nem o referrer completo);
 *  - só `http`/`https`/`www.` viram link (`javascript:` etc. ficam como texto);
 *  - a renderização é feita com componentes React (texto escapado), sem HTML
 *    injetado — o modelo anti-XSS do app não muda.
 */
export function LinkifiedText({ texto, ...tipografia }: LinkifiedTextProps) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [pendente, setPendente] = useState<string | null>(null)
  const segmentos = linkifyTexto(texto)
  const { sx: sxDoUsuario, ...restante } = tipografia

  const abrir = (href: string) => {
    window.open(href, '_blank', 'noopener,noreferrer')
    setPendente(null)
  }

  const clicar = (event: { preventDefault: () => void }, href: string) => {
    event.preventDefault()
    const rota = rotaInterna(href)
    if (rota !== null) {
      navigate(rota)
      return
    }
    setPendente(href)
  }

  return (
    <>
      {/* overflow-wrap: anywhere — URLs longas (sem espaços) quebram dentro do
          quadro da publicação em vez de estourar; é herdada pelos <a> internos. */}
      <Typography
        {...restante}
        sx={[
          { overflowWrap: 'anywhere' },
          ...(Array.isArray(sxDoUsuario)
            ? sxDoUsuario
            : sxDoUsuario
              ? [sxDoUsuario]
              : []),
        ]}
      >
        {segmentos.map((segmento, indice) =>
          segmento.tipo === 'texto' ? (
            <Fragment key={indice}>{segmento.valor}</Fragment>
          ) : (
            (() => {
              const externo = rotaInterna(segmento.href ?? '') === null
              return (
                <Link
                  key={indice}
                  href={segmento.href}
                  onClick={(event) => clicar(event, segmento.href ?? '')}
                  // Externo abre em nova aba (com proteções); interno navega no app.
                  target={externo ? '_blank' : undefined}
                  rel={externo ? 'noopener noreferrer nofollow' : undefined}
                  sx={{ overflowWrap: 'anywhere' }}
                >
                  {segmento.valor}
                </Link>
              )
            })()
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
