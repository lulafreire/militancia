import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/core/i18n'
import { useAuthStore } from '@/core/stores/auth.store'
import type { Member } from '@/core/types/domain'
import { ChatPage } from './ChatPage'
import * as chatService from './services/chat.service'

vi.mock('./services/chat.service', () => ({
  fetchChatThreads: vi.fn(),
  createChatThread: vi.fn(),
  fetchChatMessages: vi.fn(),
  createChatMessage: vi.fn(),
}))

const militante = {
  id: 'm2',
  name: 'Bruno Militante',
  email: 'bruno@exemplo.com',
  role: 'militante' as const,
  city: 'Recife',
  state: 'PE',
  lat: -8.0476,
  lng: -34.877,
  mapPrecision: 'district' as const,
  engagementPoints: 0,
  joinedAt: '2026-12-01T10:00:00.000Z',
  onboardingCompleted: true,
} satisfies Member

function renderChat() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <MemoryRouter>
      <QueryClientProvider client={queryClient}>
        <ChatPage />
      </QueryClientProvider>
    </MemoryRouter>,
  )
}

describe('ChatPage (F4)', () => {
  beforeEach(() => {
    vi.mocked(chatService.fetchChatThreads).mockReset()
    vi.mocked(chatService.createChatThread).mockReset()
    vi.mocked(chatService.fetchChatMessages).mockReset()
    useAuthStore.setState({ member: militante })
  })

  afterEach(() => {
    cleanup()
  })

  it('sem conversa, oferece abrir o canal com a secretaria', async () => {
    vi.mocked(chatService.fetchChatThreads).mockResolvedValue([])
    vi.mocked(chatService.createChatThread).mockResolvedValue({
      id: 't1',
      memberId: 'm2',
      status: 'open',
      createdAt: '2026-12-17T10:00:00.000Z',
      updatedAt: '2026-12-17T10:00:00.000Z',
    })

    renderChat()
    expect(await screen.findByText('Nenhuma conversa ainda')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Abrir conversa' }))
    expect(chatService.createChatThread).toHaveBeenCalledTimes(1)
  })

  it('com conversa, mostra as mensagens e o campo de envio', async () => {
    vi.mocked(chatService.fetchChatThreads).mockResolvedValue([
      {
        id: 't1',
        memberId: 'm2',
        status: 'open',
        lastMessage: 'Olá, secretaria!',
        createdAt: '2026-12-17T10:00:00.000Z',
        updatedAt: '2026-12-17T10:05:00.000Z',
      },
    ])
    vi.mocked(chatService.fetchChatMessages).mockResolvedValue([
      {
        id: 'msg1',
        threadId: 't1',
        senderId: 'm2',
        senderName: 'Bruno Militante',
        senderRole: 'militante',
        content: 'Olá, secretaria!',
        createdAt: '2026-12-17T10:01:00.000Z',
      },
      {
        id: 'msg2',
        threadId: 't1',
        senderId: 'm1',
        senderName: 'Ada Admin',
        senderRole: 'admin',
        content: 'Olá, Bruno! Como podemos ajudar?',
        createdAt: '2026-12-17T10:05:00.000Z',
      },
    ])

    renderChat()
    expect(await screen.findByText('Olá, secretaria!')).toBeInTheDocument()
    expect(screen.getByText('Olá, Bruno! Como podemos ajudar?')).toBeInTheDocument()
    // O rótulo da organização aparece no balão dela.
    expect(screen.getByText(/Secretaria/)).toBeInTheDocument()
    expect(screen.getByLabelText('Escreva sua mensagem…')).toBeInTheDocument()
  })

  it('torna URLs das mensagens clicáveis com o aviso de saída', async () => {
    const openMock = vi.fn()
    vi.stubGlobal('open', openMock)
    try {
      vi.mocked(chatService.fetchChatThreads).mockResolvedValue([
        {
          id: 't1',
          memberId: 'm2',
          status: 'open',
          lastMessage: 'Material: https://exemplo.com/material',
          createdAt: '2026-12-17T10:00:00.000Z',
          updatedAt: '2026-12-17T10:05:00.000Z',
        },
      ])
      vi.mocked(chatService.fetchChatMessages).mockResolvedValue([
        {
          id: 'msg1',
          threadId: 't1',
          senderId: 'm1',
          senderName: 'Ada Admin',
          senderRole: 'admin',
          content: 'Material: https://exemplo.com/material',
          createdAt: '2026-12-17T10:05:00.000Z',
        },
      ])

      renderChat()
      const link = await screen.findByRole('link', { name: 'https://exemplo.com/material' })
      expect(link).toHaveAttribute('href', 'https://exemplo.com/material')

      // O clique mostra o aviso antifishing em vez de navegar direto.
      await userEvent.click(link)
      expect(openMock).not.toHaveBeenCalled()
      expect(screen.getByRole('dialog')).toBeInTheDocument()
      expect(
        within(screen.getByRole('dialog')).getByText('https://exemplo.com/material'),
      ).toBeInTheDocument()
    } finally {
      vi.unstubAllGlobals()
      vi.restoreAllMocks()
    }
  })
})
