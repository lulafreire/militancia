import { useRef, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import Paper from '@mui/material/Paper'
import Stack from '@mui/material/Stack'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import AddPhotoAlternateIcon from '@mui/icons-material/AddPhotoAlternate'
import CloseIcon from '@mui/icons-material/Close'
import SendIcon from '@mui/icons-material/Send'
import { useTranslation } from 'react-i18next'
import { uploadPostImages } from '../services/feed.service'
import { useCreatePost } from '../hooks/useFeed'
import {
  ImageUploadError,
  MAX_IMAGE_BYTES,
  MAX_POST_IMAGES,
  prepareImage,
  validateImageFile,
  validateImageSelection,
} from '../utils/images'

const MAX_LENGTH = 1000

export function PostComposer() {
  const { t } = useTranslation()
  const createPost = useCreatePost()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [content, setContent] = useState('')
  const [images, setImages] = useState<string[]>([])
  const [imageError, setImageError] = useState<string | null>(null)
  const [preparing, setPreparing] = useState(false)

  const trimmed = content.trim()
  const canPublish =
    (trimmed.length > 0 || images.length > 0) && !createPost.isPending && !preparing

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return

    const files = Array.from(fileList)
    setImageError(null)

    const selectionError = validateImageSelection(files, images.length)
    if (selectionError) {
      setImageError(t(`feed.imageErrors.${selectionError}`, { max: MAX_POST_IMAGES }))
    }

    const remaining = Math.max(0, MAX_POST_IMAGES - images.length)
    const selected = files.slice(0, remaining)
    if (selected.length === 0) return

    setPreparing(true)
    const prepared: string[] = []

    for (const file of selected) {
      const validation = validateImageFile(file)
      if (validation) {
        setImageError(
          t(`feed.imageErrors.${validation}`, { size: MAX_IMAGE_BYTES / (1024 * 1024) }),
        )
        continue
      }

      try {
        prepared.push(await prepareImage(file))
      } catch (error) {
        const code = error instanceof ImageUploadError ? error.code : 'readFailed'
        setImageError(t(`feed.imageErrors.${code}`))
      }
    }

    if (prepared.length > 0) {
      setImages((current) => [...current, ...prepared].slice(0, MAX_POST_IMAGES))
    }
    setPreparing(false)
  }

  const handlePublish = () => {
    if (!canPublish) return
    // As fotos são enviadas ao storage antes da publicação: no modo real isso
    // vira `POST /media`; no mock, ficam persistidas no IndexedDB do navegador
    // (disponíveis depois de recarregar a página).
    setPreparing(true)
    void uploadPostImages(images)
      .then((urls) => {
        createPost.mutate(
          { content: trimmed, imageUrls: urls },
          {
            onSuccess: () => {
              setContent('')
              setImages([])
              setImageError(null)
            },
            onError: () => setImageError(t('common.error')),
          },
        )
      })
      .catch(() => setImageError(t('common.error')))
      .finally(() => setPreparing(false))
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

      {images.length > 0 ? (
        <Box
          sx={{
            mt: 1.5,
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(88px, 1fr))',
            gap: 1,
          }}
        >
          {images.map((src, index) => (
            <Box
              key={`${index}-${src.slice(0, 32)}`}
              sx={{
                position: 'relative',
                aspectRatio: '1',
                borderRadius: 2,
                overflow: 'hidden',
                border: 1,
                borderColor: 'divider',
              }}
            >
              <Box
                component="img"
                src={src}
                alt={t('feed.photoPreviewAlt', { index: index + 1 })}
                data-testid="post-image-preview"
                sx={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
              <IconButton
                size="small"
                aria-label={t('feed.removePhoto')}
                onClick={() =>
                  setImages((current) => current.filter((_, imageIndex) => imageIndex !== index))
                }
                sx={{
                  position: 'absolute',
                  top: 2,
                  right: 2,
                  bgcolor: 'rgba(0, 0, 0, 0.55)',
                  color: 'common.white',
                  '&:hover': { bgcolor: 'rgba(0, 0, 0, 0.75)' },
                }}
              >
                <CloseIcon fontSize="small" />
              </IconButton>
            </Box>
          ))}
        </Box>
      ) : null}

      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
        {t('feed.photoHint', {
          max: MAX_POST_IMAGES,
          size: MAX_IMAGE_BYTES / (1024 * 1024),
        })}
      </Typography>

      {imageError ? (
        <Typography variant="caption" color="error" sx={{ display: 'block', mt: 0.5 }}>
          {imageError}
        </Typography>
      ) : null}

      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        spacing={1}
        justifyContent="space-between"
        alignItems={{ xs: 'stretch', sm: 'center' }}
        sx={{ mt: 1.5 }}
      >
        <Stack direction="row" spacing={1} alignItems="center">
          <Button
            startIcon={<AddPhotoAlternateIcon />}
            onClick={() => fileInputRef.current?.click()}
            disabled={preparing || createPost.isPending || images.length >= MAX_POST_IMAGES}
          >
            {preparing ? t('common.loading') : t('feed.addPhotos')}
          </Button>
          <input
            ref={fileInputRef}
            type="file"
            hidden
            multiple
            accept="image/jpeg,image/png,image/webp"
            onChange={(event) => {
              void handleFiles(event.target.files)
              event.target.value = ''
            }}
          />
          <Typography variant="caption" color="text.secondary">
            {content.length}/{MAX_LENGTH} ·{' '}
            {t('feed.photoCounter', { current: images.length, max: MAX_POST_IMAGES })}
          </Typography>
        </Stack>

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
