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
export function InitialsAvatar({ name, avatarUrl, size = 40, sx }: InitialsAvatarProps) {
  return (
    <Avatar
      src={avatarUrl}
      alt={name}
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
      {initials(name)}
    </Avatar>
  )
}
