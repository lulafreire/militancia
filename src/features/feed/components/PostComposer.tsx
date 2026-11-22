import { useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Paper from '@mui/material/Paper'
import Stack from '@mui/material/Stack'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import SendIcon from '@mui/icons-material/Send'
import { useTranslation } from 'react-i18next'
import { useCreatePost } from '../hooks/useFeed'

const MAX_LENGTH = 1000

export function PostComposer() {
  const { t } = useTranslation()
  const createPost = useCreatePost()
  const [content, setContent] = useState('')

  const trimmed = content.trim()
  const canPublish = trimmed.length > 0 && !createPost.isPending

  const handlePublish = () => {
    if (!canPublish) return
    createPost.mutate(trimmed, {
      onSuccess: () => setContent(''),
    })
  }

  return (
    <Paper variant="outlined" sx={{ p: 2, mb: 3 }}>
      <TextField
        placeholder={t('feed.placeholder')}
        value={content}
        onChange={(event) => setContent(event.target.value.slice(0, MAX_LENGTH))}
        multiline
        minRows={2}
        maxRows={6}
        inputProps={{ 'aria-label': t('feed.placeholder') }}
      />
      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mt: 1.5 }}>
        <Typography variant="caption" color="text.secondary">
          {content.length}/{MAX_LENGTH}
        </Typography>
        <Box>
          {createPost.isError ? (
            <Typography variant="caption" color="error" sx={{ mr: 2 }}>
              {t('common.error')}
            </Typography>
          ) : null}
          <Button
            variant="contained"
            endIcon={<SendIcon />}
            onClick={handlePublish}
            disabled={!canPublish}
          >
            {createPost.isPending ? t('common.loading') : t('feed.publish')}
          </Button>
        </Box>
      </Stack>
    </Paper>
  )
}
