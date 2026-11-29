import Avatar from '@mui/material/Avatar'
import type { SxProps, Theme } from '@mui/material/styles'
import { initials } from '@/core/utils/format'

interface InitialsAvatarProps {
  name: string
  avatarUrl?: string
  size?: number
  sx?: SxProps<Theme>
}

// Avatar com foto (quando houver URL) e fallback para iniciais.
//
// A foto é exposta com o nome da pessoa (`alt`), porque em telas como o perfil
// do militante ela é a imagem principal. Já as iniciais são decorativas
// (`aria-hidden`): o nome sempre aparece ao lado e, quando o avatar está
// dentro de um botão, o nome acessível já inclui as iniciais — do contrário a
// regra "Label in Name" (WCAG 2.5.3) reprovaria o controle.
export function InitialsAvatar({ name, avatarUrl, size = 40, sx }: InitialsAvatarProps) {
  return (
    <Avatar
      src={avatarUrl}
      alt={avatarUrl ? name : ''}
      sx={[
        {
          width: size,
          height: size,
          bgcolor: 'primary.main',
          fontSize: Math.round(size * 0.4),
          fontWeight: 700,
        },
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
    >
      <span aria-hidden="true">{initials(name)}</span>
    </Avatar>
  )
}
