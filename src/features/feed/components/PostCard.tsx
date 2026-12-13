import { useRef, useState } from 'react'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import ButtonBase from '@mui/material/ButtonBase'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import IconButton from '@mui/material/IconButton'
import Menu from '@mui/material/Menu'
import MenuItem from '@mui/material/MenuItem'
import Paper from '@mui/material/Paper'
import Stack from '@mui/material/Stack'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import AddPhotoAlternateIcon from '@mui/icons-material/AddPhotoAlternate'
import ChatBubbleOutlineIcon from '@mui/icons-material/ChatBubbleOutline'
import CloseIcon from '@mui/icons-material/Close'
import DeleteIcon from '@mui/icons-material/Delete'
import EditIcon from '@mui/icons-material/Edit'
import FavoriteIcon from '@mui/icons-material/Favorite'
import FavoriteBorderIcon from '@mui/icons-material/FavoriteBorder'
import FlagIcon from '@mui/icons-material/Flag'
import MoreVertIcon from '@mui/icons-material/MoreVert'
import SendIcon from '@mui/icons-material/Send'
import { useTranslation } from 'react-i18next'
import { InitialsAvatar } from '@/core/components/InitialsAvatar'
import { FeedbackSnackbar } from '@/core/components/FeedbackSnackbar'
import { useMediaUrl } from '@/core/hooks/useMediaUrl'
import { formatRelativeTime } from '@/core/utils/format'
import type { MemberSummary, Post, ReportReason } from '@/core/types/domain'
import { MAX_POST_IMAGES, prepareImage, validateImageFile, validateImageSelection } from '../utils/images'
import { uploadPostImages } from '../services/feed.service'
import { AuthorProfileModal } from './AuthorProfileModal'
import {
  useAddComment,
  useDeletePost,
  useReportPost,
  useToggleLike,
  useUpdatePost,
} from '../hooks/useFeed'

interface PostCardProps {
  post: Post
  author?: MemberSummary
  memberNames: Map<string, string>
  /** Id do usuário logado (para exibir ações de autor). */
  currentMemberId?: string
}

const REPORT_REASONS: ReportReason[] = [
  'spam',
  'violence',
  'misinformation',
  'privacy',
  'other',
]

export function PostCard({ post, author, memberNames, currentMemberId }: PostCardProps) {
  const { t } = useTranslation()
  const toggleLike = useToggleLike()
  const addComment = useAddComment()
  const updatePost = useUpdatePost()
  const deletePost = useDeletePost()
  const reportPost = useReportPost()

  const [showComments, setShowComments] = useState(false)
  const [comment, setComment] = useState('')
  const [preview, setPreview] = useState<{ src: string; index: number } | null>(null)
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null)
  const [editing, setEditing] = useState(false)
  const [editContent, setEditContent] = useState(post.content)
  const [editImages, setEditImages] = useState<string[]>([])
  const [editPreparando, setEditPreparando] = useState(false)
  const editFileInputRef = useRef<HTMLInputElement>(null)
  const [authorModalOpen, setAuthorModalOpen] = useState(false)
  const [orientations, setOrientations] = useState<Record<number, 'retrato' | 'paisagem'>>({})
  const [deleting, setDeleting] = useState(false)
  const [reporting, setReporting] = useState(false)
  const [reportReason, setReportReason] = useState<ReportReason>('spam')
  const [reportDetails, setReportDetails] = useState('')
  const [feedback, setFeedback] = useState<{
    message: string
    severity: 'success' | 'error'
    actionLabel?: string
    onAction?: () => void
  } | null>(null)

  const images = post.imageUrls ?? []
  const authorName = author?.name ?? t('common.unknownMember')
  const isAuthor = Boolean(currentMemberId && currentMemberId === post.authorId)

  // E9 — colunas da grade: máx. 3 com retrato, 2 se houver paisagem
  // (antes de as imagens carregarem, assume 3).
  const orientacoes = images.map((_, index) => orientations[index]).filter(Boolean)
  const colunas = images.length <= 1 ? 1 : orientacoes.includes('paisagem') ? 2 : 3

  const handleOrientation = (index: number, orientacao: 'retrato' | 'paisagem') => {
    setOrientations((current) =>
      current[index] === orientacao ? current : { ...current, [index]: orientacao },
    )
  }

  const handleComment = () => {
    const value = comment.trim()
    if (!value) return
    addComment.mutate(
      { postId: post.id, content: value },
      {
        onSuccess: () => setComment(''),
        onError: (error) =>
          setFeedback({
            message: error instanceof Error ? error.message : t('feed.commentError'),
            severity: 'error',
            actionLabel: t('common.retry'),
            onAction: handleComment,
          }),
      },
    )
  }

  const handleSaveEdit = () => {
    const value = editContent.trim()
    if (!value && editImages.length === 0) return
    updatePost.mutate(
      { postId: post.id, content: value, imageUrls: editImages },
      {
        onSuccess: () => {
          setEditing(false)
          setFeedback({ message: t('common.saveChanges'), severity: 'success' })
        },
        onError: (error) =>
          setFeedback({
            message: error instanceof Error ? error.message : t('common.error'),
            severity: 'error',
          }),
      },
    )
  }

  /** E3 — inclusão de fotos na edição (mesmo fluxo da criação). */
  const handleEditFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return

    const files = Array.from(fileList)
    const selectionError = validateImageSelection(files, editImages.length)
    if (selectionError) {
      setFeedback({
        message: t(`feed.imageErrors.${selectionError}`, { max: MAX_POST_IMAGES }),
        severity: 'error',
      })
    }

    const remaining = Math.max(0, MAX_POST_IMAGES - editImages.length)
    const selected = files.slice(0, remaining)
    if (selected.length === 0) return

    setEditPreparando(true)
    try {
      const preparadas: string[] = []
      for (const file of selected) {
        const validation = validateImageFile(file)
        if (validation) {
          setFeedback({
            message: t(`feed.imageErrors.${validation}`, { size: 5 }),
            severity: 'error',
          })
          continue
        }
        preparadas.push(await prepareImage(file))
      }
      if (preparadas.length > 0) {
        const urls = await uploadPostImages(preparadas)
        setEditImages((current) => [...current, ...urls].slice(0, MAX_POST_IMAGES))
      }
    } catch {
      setFeedback({ message: t('common.error'), severity: 'error' })
    } finally {
      setEditPreparando(false)
    }
  }

  const handleDelete = () => {
    deletePost.mutate(post.id, {
      onSuccess: () => {
        setDeleting(false)
        setFeedback({ message: t('feed.delete'), severity: 'success' })
      },
      onError: (error) =>
        setFeedback({
          message: error instanceof Error ? error.message : t('common.error'),
          severity: 'error',
        }),
    })
  }

  const handleReport = () => {
    reportPost.mutate(
      { postId: post.id, reason: reportReason, details: reportDetails.trim() || undefined },
      {
        onSuccess: () => {
          setReporting(false)
          setReportDetails('')
          setFeedback({ message: t('feed.reportDone'), severity: 'success' })
        },
        onError: (error) =>
          setFeedback({
            message: error instanceof Error ? error.message : t('common.error'),
            severity: 'error',
          }),
      },
    )
  }

  return (
    <Paper variant="outlined" sx={{ p: 2 }}>
      <Stack direction="row" spacing={1.5} alignItems="center">
        <ButtonBase
          onClick={() => (post.authorId ? setAuthorModalOpen(true) : undefined)}
          disabled={!post.authorId}
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 1.5,
            minWidth: 0,
            flex: 1,
            textAlign: 'left',
            borderRadius: 1,
            p: 0.5,
            mr: -0.5,
          }}
          aria-label={t('feed.viewAuthorProfile', { name: authorName })}
        >
          <InitialsAvatar name={authorName} avatarUrl={author?.avatarUrl} size={40} />
          <Box sx={{ minWidth: 0, flex: 1 }}>
            <Typography variant="subtitle2" noWrap>
              {authorName}
            </Typography>
            <Typography variant="caption" color="text.secondary" noWrap>
              {author ? `${author.city} · ` : ''}
              {formatRelativeTime(post.createdAt)}
              {post.editedAt ? ` · ${t('feed.editedAt')}` : ''}
            </Typography>
          </Box>
        </ButtonBase>
        <IconButton
          aria-label={t('feed.authorMenu')}
          aria-haspopup="menu"
          onClick={(event) => setMenuAnchor(event.currentTarget)}
          size="small"
        >
          <MoreVertIcon fontSize="small" />
        </IconButton>
      </Stack>

      {post.content ? (
        <Typography sx={{ mt: 1.5, whiteSpace: 'pre-wrap' }}>{post.content}</Typography>
      ) : null}

      {images.length > 0 ? (
        <Box
          sx={{
            mt: 1.5,
            display: 'grid',
            gridTemplateColumns: `repeat(${colunas}, minmax(0, 1fr))`,
            gap: 1,
          }}
        >
          {images.map((src, index) => (
            <PostImage
              key={`${post.id}-image-${index}`}
              src={src}
              index={index}
              authorName={authorName}
              onOpen={(resolved) => setPreview({ src: resolved, index })}
              onOrientation={(orientacao) => handleOrientation(index, orientacao)}
            />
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
          aria-label={`${t('feed.like')} ${post.likes}`}
        >
          {post.likes}
        </Button>
        <Button
          size="small"
          color="inherit"
          startIcon={<ChatBubbleOutlineIcon />}
          onClick={() => setShowComments((current) => !current)}
          aria-label={`${t('feed.comments')} ${post.comments.length}`}
        >
          {post.comments.length}
        </Button>
      </Stack>

      {toggleLike.isError ? (
        <Alert
          severity="error"
          sx={{ mt: 1 }}
          action={
            <Button color="inherit" size="small" onClick={() => toggleLike.mutate(post.id)}>
              {t('common.retry')}
            </Button>
          }
        >
          {t('feed.likeError')}
        </Alert>
      ) : null}
      {addComment.isError ? (
        <Alert
          severity="error"
          sx={{ mt: 1 }}
          action={
            <Button
              color="inherit"
              size="small"
              onClick={() => addComment.mutate({ postId: post.id, content: comment.trim() })}
              disabled={!comment.trim()}
            >
              {t('common.retry')}
            </Button>
          }
        >
          {t('feed.commentError')}
        </Alert>
      ) : null}

      {showComments ? (
        <Box sx={{ mt: 1.5, borderTop: 1, borderColor: 'divider', pt: 1.5 }}>
          <Stack spacing={1.5}>
            {post.comments.map((item) => (
              <Box key={item.id} sx={{ display: 'flex', gap: 1.2 }}>
                <InitialsAvatar name={memberNames.get(item.authorId) ?? t('common.unknownInitials')} size={28} />
                <Box>
                  <Typography variant="caption" fontWeight={700}>
                    {memberNames.get(item.authorId) ?? t('common.unknownMember')}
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
                slotProps={{ htmlInput: { maxLength: 500, 'aria-label': t('feed.writeComment') } }}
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

      <Menu
        anchorEl={menuAnchor}
        open={Boolean(menuAnchor)}
        onClose={() => setMenuAnchor(null)}
      >
        {isAuthor ? (
          <MenuItem
            onClick={() => {
              setMenuAnchor(null)
              setEditContent(post.content)
              setEditImages(post.imageUrls ?? [])
              setEditing(true)
            }}
          >
            <EditIcon fontSize="small" sx={{ mr: 1 }} />
            {t('feed.edit')}
          </MenuItem>
        ) : null}
        {isAuthor ? (
          <MenuItem
            onClick={() => {
              setMenuAnchor(null)
              setDeleting(true)
            }}
          >
            <DeleteIcon fontSize="small" sx={{ mr: 1 }} />
            {t('feed.delete')}
          </MenuItem>
        ) : null}
        <MenuItem
          onClick={() => {
            setMenuAnchor(null)
            setReporting(true)
          }}
        >
          <FlagIcon fontSize="small" sx={{ mr: 1 }} />
          {t('feed.report')}
        </MenuItem>
      </Menu>

      <Dialog open={editing} onClose={() => setEditing(false)} fullWidth maxWidth="sm">
        <DialogTitle>{t('feed.editTitle')}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <Typography variant="body2" color="text.secondary">
              {t('feed.editHint')}
            </Typography>
            <TextField
              multiline
              minRows={3}
              value={editContent}
              onChange={(event) => setEditContent(event.target.value)}
              slotProps={{ htmlInput: { maxLength: 1000 } }}
            />

            {/* E3 — edição com imagens: mantém as existentes, permite remover e incluir. */}
            {editImages.length > 0 ? (
              <Box
                sx={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(88px, 1fr))',
                  gap: 1,
                }}
              >
                {editImages.map((src, index) => (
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
                      sx={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    />
                    <IconButton
                      size="small"
                      aria-label={t('feed.removePhoto')}
                      onClick={() =>
                        setEditImages((current) => current.filter((_, imageIndex) => imageIndex !== index))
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

            <Button
              startIcon={<AddPhotoAlternateIcon />}
              onClick={() => editFileInputRef.current?.click()}
              disabled={editPreparando || updatePost.isPending || editImages.length >= MAX_POST_IMAGES}
            >
              {editPreparando ? t('common.loading') : t('feed.addPhotos')}
            </Button>
            <input
              ref={editFileInputRef}
              type="file"
              hidden
              multiple
              accept="image/jpeg,image/png,image/webp"
              onChange={(event) => {
                void handleEditFiles(event.target.files)
                event.target.value = ''
              }}
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setEditing(false)}>{t('common.cancel')}</Button>
          <Button variant="contained" onClick={handleSaveEdit} disabled={updatePost.isPending}>
            {t('common.save')}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={deleting} onClose={() => setDeleting(false)}>
        <DialogTitle>{t('feed.deleteTitle')}</DialogTitle>
        <DialogContent>
          <Typography>{t('feed.deleteBody')}</Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDeleting(false)}>{t('common.cancel')}</Button>
          <Button color="error" onClick={handleDelete} disabled={deletePost.isPending}>
            {t('feed.deleteConfirm')}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={reporting} onClose={() => setReporting(false)} fullWidth maxWidth="sm">
        <DialogTitle>{t('feed.reportTitle')}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <TextField
              select
              label={t('feed.reportReason')}
              value={reportReason}
              onChange={(event) => setReportReason(event.target.value as ReportReason)}
            >
              {REPORT_REASONS.map((reason) => (
                <MenuItem key={reason} value={reason}>
                  {t(`feed.reportReasons.${reason}`)}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              label={t('feed.reportDetails')}
              multiline
              minRows={2}
              value={reportDetails}
              onChange={(event) => setReportDetails(event.target.value)}
              slotProps={{ htmlInput: { maxLength: 500 } }}
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setReporting(false)}>{t('common.cancel')}</Button>
          <Button variant="contained" onClick={handleReport} disabled={reportPost.isPending}>
            {t('feed.report')}
          </Button>
        </DialogActions>
      </Dialog>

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
              alt={t('feed.photoAlt', { name: authorName, index: preview.index + 1 })}
              sx={{ display: 'block', width: '100%', maxHeight: '85vh', objectFit: 'contain' }}
            />
          ) : null}
        </Box>
      </Dialog>

      <FeedbackSnackbar
        open={Boolean(feedback)}
        message={feedback?.message ?? null}
        severity={feedback?.severity}
        actionLabel={feedback?.actionLabel}
        onAction={feedback?.onAction}
        onClose={() => setFeedback(null)}
      />

      <AuthorProfileModal
        open={authorModalOpen}
        memberId={post.authorId}
        fallbackName={authorName}
        onClose={() => setAuthorModalOpen(false)}
      />
    </Paper>
  )
}

interface PostImageProps {
  src: string
  index: number
  authorName: string
  onOpen: (resolvedSrc: string) => void
  onOrientation: (orientacao: 'retrato' | 'paisagem') => void
}

/**
 * E9 — imagem do post **completa**, sem corte: altura natural (aspect ratio
 * original). Reporta a orientação para o cálculo das colunas da grade.
 */
function PostImage({ src, index, authorName, onOpen, onOrientation }: PostImageProps) {
  const { t } = useTranslation()
  const resolved = useMediaUrl(src)

  if (!resolved) return null

  return (
    <ButtonBase
      onClick={() => onOpen(resolved)}
      aria-label={t('feed.openPhoto', { index: index + 1 })}
      sx={{ display: 'block', width: '100%', borderRadius: 2, overflow: 'hidden' }}
    >
      <Box
        component="img"
        src={resolved}
        alt={t('feed.photoAlt', { name: authorName, index: index + 1 })}
        data-testid="post-image"
        loading="lazy"
        onLoad={(event) => {
          const imagem = event.currentTarget
          onOrientation(imagem.naturalWidth > imagem.naturalHeight ? 'paisagem' : 'retrato')
        }}
        sx={{ display: 'block', width: '100%', height: 'auto' }}
      />
    </ButtonBase>
  )
}
