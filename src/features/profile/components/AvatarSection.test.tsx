import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/core/i18n'
import { ImageUploadError } from '@/features/feed/utils/images'
import type * as feedImages from '@/features/feed/utils/images'
import { AvatarSection } from './AvatarSection'

const updateAvatar = vi.hoisted(() => vi.fn())
const updateProfile = vi.hoisted(() => vi.fn())
const changePassword = vi.hoisted(() => vi.fn())
const deleteAccount = vi.hoisted(() => vi.fn())
const exportPersonalData = vi.hoisted(() => vi.fn())
const fetchNotificationPreferences = vi.hoisted(() => vi.fn())
const setNotificationPreferences = vi.hoisted(() => vi.fn())
const prepareImage = vi.hoisted(() => vi.fn())

vi.mock('../services/profile.service', () => ({
  updateProfile,
  updateAvatar,
  changePassword,
  deleteAccount,
  exportPersonalData,
  fetchNotificationPreferences,
  setNotificationPreferences,
}))

vi.mock('@/features/feed/utils/images', async (importOriginal) => {
  const actual = await importOriginal<typeof feedImages>()
  return {
    ...actual,
    prepareImage,
  }
})

function imageFile(type: string, name = 'foto.png', size = 1024): File {
  const file = new File([new Uint8Array(8)], name, { type })
  Object.defineProperty(file, 'size', { value: size })
  return file
}

function renderAvatar(avatarUrl?: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })

  const utils = render(
    <QueryClientProvider client={queryClient}>
      <AvatarSection memberId="m1" name="Ana Souza" avatarUrl={avatarUrl} />
    </QueryClientProvider>,
  )

  const input = utils.container.querySelector('input[type="file"]')
  if (!input) throw new Error('input de arquivo não encontrado')

  return { ...utils, input: input as HTMLInputElement }
}

describe('AvatarSection', () => {
  beforeEach(() => {
    updateAvatar.mockReset()
    updateProfile.mockReset()
    changePassword.mockReset()
    deleteAccount.mockReset()
    exportPersonalData.mockReset()
    fetchNotificationPreferences.mockReset()
    setNotificationPreferences.mockReset()
    prepareImage.mockReset()
    prepareImage.mockResolvedValue('data:image/png;base64,AAA')
    updateAvatar.mockResolvedValue({ id: 'm1' })
  })

  afterEach(() => {
    cleanup()
  })

  it('envia a foto escolhida e confirma a atualização', async () => {
    const user = userEvent.setup()
    const { input } = renderAvatar()

    await user.upload(input, imageFile('image/png'))

    expect(await screen.findByText('Foto atualizada.')).toBeInTheDocument()
    expect(updateAvatar).toHaveBeenCalledTimes(1)
    expect(updateAvatar).toHaveBeenCalledWith('m1', 'data:image/png;base64,AAA')
  })

  it('recusa formatos de imagem não suportados', async () => {
    const user = userEvent.setup({ applyAccept: false })
    const { input } = renderAvatar()

    await user.upload(input, imageFile('image/gif', 'foto.gif'))

    expect(
      await screen.findByText('Formato não suportado. Use JPEG, PNG ou WebP.'),
    ).toBeInTheDocument()
    expect(updateAvatar).not.toHaveBeenCalled()
  })

  it('recusa imagens acima do limite de tamanho', async () => {
    const user = userEvent.setup({ applyAccept: false })
    const { input } = renderAvatar()

    await user.upload(input, imageFile('image/png', 'grande.png', 5 * 1024 * 1024 + 1))

    expect(await screen.findByText(/Cada foto pode ter no máximo/)).toBeInTheDocument()
    expect(updateAvatar).not.toHaveBeenCalled()
  })

  it('mostra o botão de remover apenas quando já existe foto', async () => {
    const { unmount } = renderAvatar()
    expect(screen.queryByRole('button', { name: 'Remover foto' })).not.toBeInTheDocument()
    unmount()

    renderAvatar('https://example.org/ana.png')
    expect(screen.getByRole('button', { name: 'Remover foto' })).toBeInTheDocument()
  })

  it('remove a foto do perfil', async () => {
    const user = userEvent.setup()
    const { input } = renderAvatar('https://example.org/ana.png')
    expect(input).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Remover foto' }))

    expect(await screen.findByText('Foto removida.')).toBeInTheDocument()
    expect(updateAvatar).toHaveBeenCalledWith('m1', undefined)
  })

  it('mostra o erro devolvido pela atualização da foto', async () => {
    const user = userEvent.setup()
    updateAvatar.mockRejectedValue(new Error('Não foi possível salvar a foto'))
    const { input } = renderAvatar()

    await user.upload(input, imageFile('image/jpeg', 'foto.jpg'))

    expect(await screen.findByText('Não foi possível salvar a foto')).toBeInTheDocument()
  })

  it('mostra erro quando a leitura da imagem falha', async () => {
    const user = userEvent.setup()
    prepareImage.mockRejectedValue(new ImageUploadError('readFailed'))
    const { input } = renderAvatar()

    await user.upload(input, imageFile('image/webp', 'foto.webp'))

    expect(
      await screen.findByText('Não foi possível ler a foto. Tente novamente.'),
    ).toBeInTheDocument()
    expect(updateAvatar).not.toHaveBeenCalled()
  })

  it('trata falhas inesperadas na leitura como erro de leitura', async () => {
    const user = userEvent.setup()
    prepareImage.mockRejectedValue(new Error('falha inesperada'))
    const { input } = renderAvatar()

    await user.upload(input, imageFile('image/png'))

    expect(
      await screen.findByText('Não foi possível ler a foto. Tente novamente.'),
    ).toBeInTheDocument()
  })
})
