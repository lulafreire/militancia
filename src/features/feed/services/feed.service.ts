import { appConfig } from '@/core/config/appConfig'
import { apiClient, delay } from '@/core/services/api.client'
import { postSchema } from '@/core/schemas'
import { z } from 'zod'
import type { Post } from '@/core/types/domain'
import { mockDb } from '@/mocks/db'

const postListSchema = z.array(postSchema)

export async function fetchFeed(memberId: string): Promise<Post[]> {
  if (appConfig.useMocks) {
    await delay(180)
    return mockDb.listPosts(memberId)
  }
  const { data } = await apiClient.get('/posts')
  return postListSchema.parse(data)
}

export async function createPost(memberId: string, content: string): Promise<Post> {
  if (appConfig.useMocks) {
    await delay(220)
    return mockDb.createPost(memberId, content)
  }
  const { data } = await apiClient.post('/posts', { content })
  return postSchema.parse(data)
}

export async function toggleLike(postId: string, memberId: string): Promise<Post> {
  if (appConfig.useMocks) {
    await delay(120)
    return mockDb.toggleLike(postId, memberId)
  }
  const { data } = await apiClient.post(`/posts/${postId}/likes`, {})
  return postSchema.parse(data)
}

export async function addComment(postId: string, memberId: string, content: string): Promise<Post> {
  if (appConfig.useMocks) {
    await delay(160)
    return mockDb.addComment(postId, memberId, content)
  }
  const { data } = await apiClient.post(`/posts/${postId}/comments`, { content })
  return postSchema.parse(data)
}
