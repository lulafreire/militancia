import { useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import ButtonBase from '@mui/material/ButtonBase'
import Dialog from '@mui/material/Dialog'
import IconButton from '@mui/material/IconButton'
import Paper from '@mui/material/Paper'
import Stack from '@mui/material/Stack'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import ChatBubbleOutlineIcon from '@mui/icons-material/ChatBubbleOutline'
import CloseIcon from '@mui/icons-material/Close'
import FavoriteIcon from '@mui/icons-material/Favorite'
import FavoriteBorderIcon from '@mui/icons-material/FavoriteBorder'
import SendIcon from '@mui/icons-material/Send'
import { useTranslation } from 'react-i18next'
import { InitialsAvatar } from '@/core/components/InitialsAvatar'
import { formatRelativeTime } from '@/core/utils/format'
import type { Member, Post } from '@/core/types/domain'
import { useAddComment, useToggleLike } from '../hooks/useFeed'

interface PostCardProps {
  post: Post
  author?: Member
  memberNames: Map<string, string>
}

export function PostCard({ post, author, memberNames }: PostCardProps) {
  const { t } = useTranslation()
  const toggleLike = useToggleLike()
  const addComment = useAddComment()
  const [showComments, setShowComments] = useState(false)
  const [comment, setComment] = useState('')
  const [preview, setPreview] = useState<{ src: string; index: number } | null>(null)
  const images = post.imageUrls ?? []

  const handleComment = () => {
    const value = comment.trim()
    if (!value) return
    addComment.mutate({ postId: post.id, content: value }, { onSuccess: () => setComment('') })
  }

  return (
    <Paper variant="outlined" sx={{ p: 2 }}>
      <Stack direction="row" spacing={1.5} alignItems="center">
        <InitialsAvatar name={author?.name ?? 'Militante'} avatarUrl={author?.avatarUrl} size={40} />
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="subtitle2" noWrap>
            {author?.name ?? 'Militante'}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {author ? `${author.city} · ` : ''}
            {formatRelativeTime(post.createdAt)}
          </Typography>
        </Box>
      </Stack>

      {post.content ? (
        <Typography sx={{ mt: 1.5, whiteSpace: 'pre-wrap' }}>{post.content}</Typography>
      ) : null}

      {images.length > 0 ? (
        <Box
          sx={{
            mt: 1.5,
            display: 'grid',
            gridTemplateColumns: images.length === 1 ? '1fr' : 'repeat(2, minmax(0, 1fr))',
            gap: 1,
          }}
        >
          {images.map((src, index) => (
            <ButtonBase
              key={`${post.id}-image-${index}`}
              onClick={() => setPreview({ src, index })}
              aria-label={t('feed.openPhoto', { index: index + 1 })}
              sx={{ display: 'block', width: '100%', borderRadius: 2, overflow: 'hidden' }}
            >
              <Box
                component="img"
                src={src}
                alt={t('feed.photoAlt', {
                  name: author?.name ?? 'Militante',
                  index: index + 1,
                })}
                data-testid="post-image"
                loading="lazy"
                sx={{
                  display: 'block',
                  width: '100%',
                  height: images.length === 1 ? { xs: 240, sm: 320 } : 160,
                  objectFit: 'cover',
                }}
              />
            </ButtonBase>
          ))}
        </Box>
      ) : null}

      <Stack direction="row" spacing={1} sx={{ mt: 1.5 }}>
        <Button
          size="small"
          color={post.likedByMe ? 'error' : 'inherit'}
          startIcon={post.likedByMe ? <FavoriteIcon /> : <FavoriteBorderIcon />}
          onClick={() => toggleLike.mutate(post.id)}
          disabled={toggleLike.isPending}
          aria-pressed={post.likedByMe}
        >
          {post.likes}
        </Button>
        <Button
          size="small"
          color="inherit"
          startIcon={<ChatBubbleOutlineIcon />}
          onClick={() => setShowComments((current) => !current)}
        >
          {post.comments.length}
        </Button>
      </Stack>

      {showComments ? (
        <Box sx={{ mt: 1.5, borderTop: 1, borderColor: 'divider', pt: 1.5 }}>
          <Stack spacing={1.5}>
            {post.comments.map((item) => (
              <Box key={item.id} sx={{ display: 'flex', gap: 1.2 }}>
                <InitialsAvatar name={memberNames.get(item.authorId) ?? 'M'} size={28} />
                <Box>
                  <Typography variant="caption" fontWeight={700}>
                    {memberNames.get(item.authorId) ?? 'Militante'}
                    {' · '}
                    <Typography component="span" variant="caption" color="text.secondary">
                      {formatRelativeTime(item.createdAt)}
                    </Typography>
                  </Typography>
                  <Typography variant="body2">{item.content}</Typography>
                </Box>
              </Box>
            ))}
            <Stack direction="row" spacing={1}>
              <TextField
                placeholder={t('feed.writeComment')}
                value={comment}
                onChange={(event) => setComment(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.shiftKey) {
                    event.preventDefault()
                    handleComment()
                  }
                }}
                inputProps={{ maxLength: 500, 'aria-label': t('feed.writeComment') }}
              />
              <Button
                aria-label={t('feed.send')}
                onClick={handleComment}
                disabled={!comment.trim() || addComment.isPending}
              >
                <SendIcon fontSize="small" />
              </Button>
            </Stack>
          </Stack>
        </Box>
      ) : null}

      <Dialog
        open={Boolean(preview)}
        onClose={() => setPreview(null)}
        maxWidth="lg"
        fullWidth
        aria-label={t('feed.photoViewer')}
      >
        <Box sx={{ position: 'relative', bgcolor: 'black' }}>
          <IconButton
            aria-label={t('common.close')}
            onClick={() => setPreview(null)}
            sx={{
              position: 'absolute',
              top: 8,
              right: 8,
              color: 'common.white',
              bgcolor: 'rgba(0, 0, 0, 0.55)',
              '&:hover': { bgcolor: 'rgba(0, 0, 0, 0.75)' },
            }}
          >
            <CloseIcon />
          </IconButton>
          {preview ? (
            <Box
              component="img"
              src={preview.src}
              alt={t('feed.photoAlt', {
                name: author?.name ?? 'Militante',
                index: preview.index + 1,
              })}
              sx={{ display: 'block', width: '100%', maxHeight: '85vh', objectFit: 'contain' }}
            />
          ) : null}
        </Box>
      </Dialog>
    </Paper>
  )
}
