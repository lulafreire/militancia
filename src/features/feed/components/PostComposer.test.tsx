import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/core/i18n'
import type * as imagesUtils from '../utils/images'
import { PostComposer } from './PostComposer'

const uploadPostImages = vi.hoisted(() => vi.fn())
const useCreatePost = vi.hoisted(() => vi.fn())
const prepareImage = vi.hoisted(() => vi.fn())

vi.mock('../services/feed.service', () => ({ uploadPostImages }))
vi.mock('../hooks/useFeed', () => ({ useCreatePost }))
vi.mock('../utils/images', async (importOriginal) => {
  const actual = await importOriginal<typeof imagesUtils>()
  return { ...actual, prepareImage }
})

interface MutationOptions {
  onSuccess?: (data: unknown) => void
  onError?: (error: unknown) => void
}

interface FakeMutation {
  mutate: ReturnType<typeof vi.fn<(variables: unknown, options?: MutationOptions) => void>>
  isPending: boolean
  isError: boolean
}

function createMutation(): FakeMutation {
  return {
    mutate: vi.fn<(variables: unknown, options?: MutationOptions) => void>(),
    isPending: false,
    isError: false,
  }
}

const createPost = createMutation()

function renderComposer() {
  const utils = render(<PostComposer />)
  const fileInput = utils.container.querySelector('input[type="file"]')
  if (!(fileInput instanceof HTMLInputElement)) {
    throw new Error('Campo de arquivo não encontrado')
  }
  return { ...utils, fileInput }
}

function imageFile(name = 'foto.jpg', type = 'image/jpeg', size?: number): File {
  const file = new File([new Uint8Array(8)], name, { type })
  if (size !== undefined) {
    Object.defineProperty(file, 'size', { value: size })
  }
  return file
}

describe('PostComposer', () => {
  beforeEach(() => {
    createPost.mutate.mockReset()
    createPost.isPending = false
    createPost.isError = false
    useCreatePost.mockReset()
    useCreatePost.mockReturnValue(createPost)

    uploadPostImages.mockReset()
    uploadPostImages.mockResolvedValue([])

    prepareImage.mockReset()
    prepareImage.mockResolvedValue('data:image/webp;base64,PREVIA')
  })

  afterEach(() => {
    cleanup()
  })

  it('mantém o botão de publicar desabilitado sem conteúdo', () => {
    renderComposer()

    expect(screen.getByRole('button', { name: 'Publicar' })).toBeDisabled()
  })

  it('publica o texto digitado', async () => {
    const user = userEvent.setup()
    renderComposer()

    await user.type(screen.getByLabelText('Compartilhe uma atualização com a militância…'), 'Olá militância')
    await user.click(screen.getByRole('button', { name: 'Publicar' }))

    await waitFor(() => expect(uploadPostImages).toHaveBeenCalledWith([]))
    expect(createPost.mutate).toHaveBeenCalledWith(
      { content: 'Olá militância', imageUrls: [] },
      expect.anything(),
    )
  })

  it('limpa o campo depois de publicar com sucesso', async () => {
    const user = userEvent.setup()
    createPost.mutate.mockImplementation((_variables, options) => options?.onSuccess?.(undefined))
    renderComposer()

    const textarea = screen.getByLabelText('Compartilhe uma atualização com a militância…')
    await user.type(textarea, 'Olá militância')
    await user.click(screen.getByRole('button', { name: 'Publicar' }))

    await waitFor(() => expect(textarea).toHaveValue(''))
  })

  it('mostra o erro quando a publicação falha', async () => {
    const user = userEvent.setup()
    createPost.mutate.mockImplementation((_variables, options) => options?.onError?.(undefined))
    renderComposer()

    await user.type(screen.getByLabelText('Compartilhe uma atualização com a militância…'), 'Olá')
    await user.click(screen.getByRole('button', { name: 'Publicar' }))

    expect(await screen.findByText('Algo deu errado. Tente novamente.')).toBeInTheDocument()
  })

  it('mostra o erro quando o envio das fotos falha', async () => {
    const user = userEvent.setup()
    uploadPostImages.mockRejectedValue(new Error('storage indisponível'))
    renderComposer()

    await user.type(screen.getByLabelText('Compartilhe uma atualização com a militância…'), 'Olá')
    await user.click(screen.getByRole('button', { name: 'Publicar' }))

    expect(await screen.findByText('Algo deu errado. Tente novamente.')).toBeInTheDocument()
    expect(createPost.mutate).not.toHaveBeenCalled()
  })

  it('recusa formato de imagem não suportado', async () => {
    const user = userEvent.setup({ applyAccept: false })
    const { fileInput } = renderComposer()

    await user.upload(fileInput, imageFile('desenho.gif', 'image/gif'))

    expect(
      await screen.findByText('Formato não suportado. Use JPEG, PNG ou WebP.'),
    ).toBeInTheDocument()
    expect(screen.queryByTestId('post-image-preview')).not.toBeInTheDocument()
  })

  it('recusa foto acima do limite de tamanho', async () => {
    const user = userEvent.setup()
    const { fileInput } = renderComposer()

    await user.upload(fileInput, imageFile('grande.jpg', 'image/jpeg', 5 * 1024 * 1024 + 1))

    expect(await screen.findByText('Cada foto pode ter no máximo 5 MB.')).toBeInTheDocument()
    expect(screen.queryByTestId('post-image-preview')).not.toBeInTheDocument()
  })

  it('recusa mais de quatro fotos na mesma publicação', async () => {
    const user = userEvent.setup()
    const { fileInput } = renderComposer()

    await user.upload(
      fileInput,
      Array.from({ length: 5 }, (_, index) => imageFile(`foto-${index}.jpg`)),
    )

    expect(
      await screen.findByText('Você pode anexar no máximo 4 fotos por publicação.'),
    ).toBeInTheDocument()
    expect(await screen.findAllByTestId('post-image-preview')).toHaveLength(4)
  })

  it('mostra o erro quando a foto não pode ser lida', async () => {
    const user = userEvent.setup()
    const { fileInput } = renderComposer()
    const { ImageUploadError } = await import('../utils/images')
    prepareImage.mockRejectedValue(new ImageUploadError('readFailed'))

    await user.upload(fileInput, imageFile())

    expect(await screen.findByText('Não foi possível ler a foto. Tente novamente.')).toBeInTheDocument()
    expect(screen.queryByTestId('post-image-preview')).not.toBeInTheDocument()
  })

  it('mostra a prévia da foto anexada', async () => {
    const user = userEvent.setup()
    const { fileInput } = renderComposer()

    await user.upload(fileInput, imageFile())

    const preview = await screen.findByTestId('post-image-preview')
    expect(preview).toHaveAttribute('src', 'data:image/webp;base64,PREVIA')
    expect(preview).toHaveAttribute('alt', 'Prévia da foto 1')
  })

  it('permite remover a foto anexada', async () => {
    const user = userEvent.setup()
    const { fileInput } = renderComposer()

    await user.upload(fileInput, imageFile())
    await screen.findByTestId('post-image-preview')

    await user.click(screen.getByRole('button', { name: 'Remover foto' }))

    await waitFor(() => expect(screen.queryByTestId('post-image-preview')).not.toBeInTheDocument())
  })

  it('envia as fotos junto com o texto da publicação', async () => {
    const user = userEvent.setup()
    uploadPostImages.mockResolvedValue(['https://cdn.example.org/foto.webp'])
    const { fileInput } = renderComposer()

    await user.upload(fileInput, imageFile())
    await screen.findByTestId('post-image-preview')
    await user.type(screen.getByLabelText('Compartilhe uma atualização com a militância…'), 'Com foto')
    await user.click(screen.getByRole('button', { name: 'Publicar' }))

    await waitFor(() => expect(uploadPostImages).toHaveBeenCalledWith(['data:image/webp;base64,PREVIA']))
    expect(createPost.mutate).toHaveBeenCalledWith(
      { content: 'Com foto', imageUrls: ['https://cdn.example.org/foto.webp'] },
      expect.anything(),
    )
  })

  it('bloqueia a publicação enquanto a foto está sendo preparada', async () => {
    const user = userEvent.setup()
    prepareImage.mockReturnValue(new Promise(() => undefined))
    const { fileInput } = renderComposer()

    await user.upload(fileInput, imageFile())

    expect(await screen.findByRole('button', { name: 'Carregando…' })).toBeDisabled()
  })
})
