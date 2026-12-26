import { useEffect, useMemo, useRef, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import CircularProgress from '@mui/material/CircularProgress'
import InputAdornment from '@mui/material/InputAdornment'
import Paper from '@mui/material/Paper'
import Stack from '@mui/material/Stack'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import CloseIcon from '@mui/icons-material/Close'
import SearchIcon from '@mui/icons-material/Search'
import { useTranslation } from 'react-i18next'
import { PageHeader } from '@/core/components/PageHeader'
import { LoadingState } from '@/core/components/LoadingState'
import { ErrorState } from '@/core/components/ErrorState'
import { useDebouncedValue } from '@/core/hooks/useDebouncedValue'
import { useMemberSummaries } from '@/features/directory/hooks/useDirectory'
import { useAuthStore } from '@/core/stores/auth.store'
import { DEFAULT_FEED_PAGE_SIZE } from './services/feed.service'
import { PostCard } from './components/PostCard'
import { PostComposer } from './components/PostComposer'
import { flattenFeedPages, useFeed } from './hooks/useFeed'

export function FeedPage() {
  const { t } = useTranslation()
  const [termoDigitado, setTermoDigitado] = useState('')
  // Busca por palavra-chave: só dispara com 2+ caracteres (após o debounce);
  // abaixo disso o feed volta ao estado normal (sem filtro).
  const termo = useDebouncedValue(termoDigitado.trim(), 350)
  const buscaAtiva = termo.length >= 2 ? termo : ''
  const feed = useFeed(DEFAULT_FEED_PAGE_SIZE, buscaAtiva)
  const directory = useMemberSummaries()
  const currentMemberId = useAuthStore((state) => state.member?.id)
  const loadMoreRef = useRef<HTMLDivElement | null>(null)

  const membersById = useMemo(
    () => new Map((directory.data?.items ?? []).map((member) => [member.id, member])),
    [directory.data?.items],
  )
  const memberNames = useMemo(
    () => new Map((directory.data?.items ?? []).map((member) => [member.id, member.name])),
    [directory.data?.items],
  )

  const posts = useMemo(() => flattenFeedPages(feed.data), [feed.data])

  // Scroll infinito: carrega a próxima página quando o sentinel entra na tela.
  useEffect(() => {
    const node = loadMoreRef.current
    if (!node || !feed.hasNextPage) return

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting) && !feed.isFetchingNextPage) {
          void feed.fetchNextPage()
        }
      },
      { rootMargin: '320px' },
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [feed])

  return (
    <Box>
      <PageHeader title={t('feed.title')} subtitle={t('app.tagline')} />

      {/* Busca por palavra-chave no conteúdo das publicações — acima do quadro
          de publicação e com fundo branco para se destacar no fundo da página. */}
      <TextField
        value={termoDigitado}
        onChange={(event) => setTermoDigitado(event.target.value)}
        placeholder={t('feed.searchPlaceholder')}
        size="small"
        fullWidth
        slotProps={{
          htmlInput: { 'aria-label': t('feed.searchLabel') },
          input: {
            startAdornment: (
              <InputAdornment position="start">
                <SearchIcon fontSize="small" />
              </InputAdornment>
            ),
            endAdornment:
              termoDigitado !== '' ? (
                <InputAdornment position="end">
                  <Button
                    aria-label={t('feed.searchClear')}
                    onClick={() => setTermoDigitado('')}
                    sx={{ minWidth: 0, p: 0.5 }}
                  >
                    <CloseIcon fontSize="small" />
                  </Button>
                </InputAdornment>
              ) : null,
          },
        }}
        sx={{ mb: 2, bgcolor: 'background.paper' }}
      />

      <PostComposer />

      {feed.isLoading ? <LoadingState variant="content" /> : null}
      {feed.isError ? <ErrorState onRetry={() => void feed.refetch()} /> : null}

      {feed.data ? (
        posts.length === 0 ? (
          <Paper variant="outlined" sx={{ p: 4, textAlign: 'center' }}>
            <Typography color="text.secondary">
              {buscaAtiva !== ''
                ? t('feed.searchEmpty', { termo: buscaAtiva })
                : t('feed.empty')}
            </Typography>
          </Paper>
        ) : (
          <Stack spacing={2}>
            {posts.map((post) => (
              <PostCard
                key={post.id}
                post={post}
                author={membersById.get(post.authorId)}
                memberNames={memberNames}
                currentMemberId={currentMemberId}
              />
            ))}
          </Stack>
        )
      ) : null}

      {feed.hasNextPage ? (
        <Box ref={loadMoreRef} sx={{ display: 'flex', justifyContent: 'center', mt: 3 }}>
          <Button
            onClick={() => void feed.fetchNextPage()}
            disabled={feed.isFetchingNextPage}
            startIcon={feed.isFetchingNextPage ? <CircularProgress size={16} /> : null}
          >
            {feed.isFetchingNextPage ? t('feed.loadingMore') : t('feed.loadMore')}
          </Button>
        </Box>
      ) : null}

      {feed.data && !feed.hasNextPage && posts.length > 0 ? (
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 3, textAlign: 'center' }}>
          {t('feed.endOfFeed')}
        </Typography>
      ) : null}
    </Box>
  )
}
