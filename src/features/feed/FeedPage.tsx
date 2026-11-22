import { useMemo } from 'react'
import Box from '@mui/material/Box'
import Paper from '@mui/material/Paper'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import { useTranslation } from 'react-i18next'
import { PageHeader } from '@/core/components/PageHeader'
import { LoadingState } from '@/core/components/LoadingState'
import { ErrorState } from '@/core/components/ErrorState'
import { useDirectoryMembers } from '@/features/directory/hooks/useDirectory'
import { PostCard } from './components/PostCard'
import { PostComposer } from './components/PostComposer'
import { useFeed } from './hooks/useFeed'

export function FeedPage() {
  const { t } = useTranslation()
  const feed = useFeed()
  const directory = useDirectoryMembers()

  const membersById = useMemo(
    () => new Map((directory.data ?? []).map((member) => [member.id, member])),
    [directory.data],
  )
  const memberNames = useMemo(
    () => new Map((directory.data ?? []).map((member) => [member.id, member.name])),
    [directory.data],
  )

  return (
    <Box>
      <PageHeader title={t('feed.title')} subtitle={t('app.tagline')} />
      <PostComposer />

      {feed.isLoading ? <LoadingState /> : null}
      {feed.isError ? <ErrorState onRetry={() => void feed.refetch()} /> : null}

      {feed.data ? (
        feed.data.length === 0 ? (
          <Paper variant="outlined" sx={{ p: 4, textAlign: 'center' }}>
            <Typography color="text.secondary">{t('feed.empty')}</Typography>
          </Paper>
        ) : (
          <Stack spacing={2}>
            {feed.data.map((post) => (
              <PostCard
                key={post.id}
                post={post}
                author={membersById.get(post.authorId)}
                memberNames={memberNames}
              />
            ))}
          </Stack>
        )
      ) : null}
    </Box>
  )
}
