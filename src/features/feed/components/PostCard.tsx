import { useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Paper from '@mui/material/Paper'
import Stack from '@mui/material/Stack'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import ChatBubbleOutlineIcon from '@mui/icons-material/ChatBubbleOutline'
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

      <Typography sx={{ mt: 1.5, whiteSpace: 'pre-wrap' }}>{post.content}</Typography>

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
    </Paper>
  )
}
