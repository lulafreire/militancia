import { useEffect, useMemo, useRef } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import CircularProgress from '@mui/material/CircularProgress'
import Paper from '@mui/material/Paper'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import { useTranslation } from 'react-i18next'
import { PageHeader } from '@/core/components/PageHeader'
import { LoadingState } from '@/core/components/LoadingState'
import { ErrorState } from '@/core/components/ErrorState'
import { useMemberSummaries } from '@/features/directory/hooks/useDirectory'
import { useAuthStore } from '@/core/stores/auth.store'
import { PostCard } from './components/PostCard'
import { PostComposer } from './components/PostComposer'
import { flattenFeedPages, useFeed } from './hooks/useFeed'

export function FeedPage() {
  const { t } = useTranslation()
  const feed = useFeed()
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
      <PostComposer />

      {feed.isLoading ? <LoadingState variant="content" /> : null}
      {feed.isError ? <ErrorState onRetry={() => void feed.refetch()} /> : null}

      {feed.data ? (
        posts.length === 0 ? (
          <Paper variant="outlined" sx={{ p: 4, textAlign: 'center' }}>
            <Typography color="text.secondary">{t('feed.empty')}</Typography>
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
