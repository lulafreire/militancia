import LanguageIcon from '@mui/icons-material/Language'
import MenuItem from '@mui/material/MenuItem'
import TextField from '@mui/material/TextField'
import { useTranslation } from 'react-i18next'
import {
  setLanguage,
  SUPPORTED_LANGUAGES,
  type SupportedLanguage,
} from '@/core/i18n'

interface LanguageSelectorProps {
  size?: 'small' | 'medium'
  label?: string
}

/** Seletor de idioma (persistido no navegador). */
export function LanguageSelector({ size = 'small', label }: LanguageSelectorProps) {
  const { t, i18n } = useTranslation()

  const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    void setLanguage(event.target.value as SupportedLanguage)
  }

  return (
    <TextField
      select
      size={size}
      label={label ?? t('language.change')}
      value={i18n.language}
      onChange={handleChange}
      sx={{ minWidth: 180 }}
      slotProps={{
        input: {
          startAdornment: <LanguageIcon sx={{ mr: 1, color: 'text.secondary' }} />,
        },
      }}
    >
      {SUPPORTED_LANGUAGES.map((language) => (
        <MenuItem key={language.code} value={language.code}>
          {language.label}
        </MenuItem>
      ))}
    </TextField>
  )
}
