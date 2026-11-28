import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ImageUploadError, MAX_IMAGE_BYTES, prepareImage } from './images'

type ImageMode = 'load' | 'error'

let imageMode: ImageMode = 'load'
let imageWidth = 100
let imageHeight = 100
let fileReaderMode: 'success' | 'error' = 'success'

class FakeFileReader {
  onload: (() => void) | null = null
  onerror: (() => void) | null = null
  result: string | null = null

  readAsDataURL() {
    if (fileReaderMode === 'error') {
      this.onerror?.()
      return
    }
    this.result = 'data:image/jpeg;base64,ORIGINAL'
    this.onload?.()
  }
}

class FakeImage {
  naturalWidth = imageWidth
  naturalHeight = imageHeight
  decoding = 'auto'
  onload: (() => void) | null = null
  onerror: (() => void) | null = null
  currentSrc = ''

  get src() {
    return this.currentSrc
  }

  set src(value: string) {
    this.currentSrc = value
    queueMicrotask(() => {
      if (imageMode === 'load') {
        this.onload?.()
      } else {
        this.onerror?.()
      }
    })
  }
}

const originalCreateObjectURL = URL.createObjectURL
const originalRevokeObjectURL = URL.revokeObjectURL

function imageFile(type = 'image/jpeg', size = 1024): File {
  const file = new File([new Uint8Array(8)], 'foto.jpg', { type })
  Object.defineProperty(file, 'size', { value: size })
  return file
}

function mockCanvas(withContext: boolean) {
  const drawImage = vi.fn()
  const toDataURL = vi.fn(() => 'data:image/webp;base64,WEBP')
  const canvas = {
    width: 0,
    height: 0,
    getContext: vi.fn(() => (withContext ? { drawImage } : null)),
    toDataURL,
  }
  vi.spyOn(document, 'createElement').mockReturnValue(canvas as unknown as HTMLCanvasElement)
  return { canvas, drawImage, toDataURL }
}

describe('prepareImage', () => {
  beforeEach(() => {
    imageMode = 'load'
    imageWidth = 100
    imageHeight = 100
    fileReaderMode = 'success'
    URL.createObjectURL = vi.fn(() => 'blob:mock')
    URL.revokeObjectURL = vi.fn()
    vi.stubGlobal('FileReader', FakeFileReader)
    vi.stubGlobal('Image', FakeImage)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    URL.createObjectURL = originalCreateObjectURL
    URL.revokeObjectURL = originalRevokeObjectURL
  })

  it('rejeita formato de imagem não suportado', async () => {
    await expect(prepareImage(imageFile('image/gif'))).rejects.toBeInstanceOf(ImageUploadError)
    await expect(prepareImage(imageFile('image/gif'))).rejects.toThrow('invalidType')
  })

  it('rejeita arquivo acima do limite de tamanho', async () => {
    await expect(prepareImage(imageFile('image/jpeg', MAX_IMAGE_BYTES + 1))).rejects.toThrow(
      'tooLarge',
    )
  })

  it('devolve o data URL original para imagens pequenas', async () => {
    const result = await prepareImage(imageFile('image/jpeg', 100 * 1024))

    expect(result).toBe('data:image/jpeg;base64,ORIGINAL')
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:mock')
  })

  it('redimensiona imagens grandes e converte para WebP', async () => {
    imageWidth = 3200
    imageHeight = 1600
    const { canvas, drawImage, toDataURL } = mockCanvas(true)

    const result = await prepareImage(imageFile('image/jpeg', 100 * 1024))

    expect(canvas.width).toBe(1600)
    expect(canvas.height).toBe(800)
    expect(drawImage).toHaveBeenCalled()
    expect(toDataURL).toHaveBeenCalledWith('image/webp', 0.82)
    expect(result).toBe('data:image/webp;base64,WEBP')
  })

  it('comprime imagens grandes sem alterar as dimensões', async () => {
    imageWidth = 800
    imageHeight = 600
    const { canvas, toDataURL } = mockCanvas(true)

    await prepareImage(imageFile('image/jpeg', 2 * 1024 * 1024))

    expect(canvas.width).toBe(800)
    expect(canvas.height).toBe(600)
    expect(toDataURL).toHaveBeenCalledWith('image/webp', 0.82)
  })

  it('usa o arquivo original quando o canvas não está disponível', async () => {
    const { toDataURL } = mockCanvas(false)

    const result = await prepareImage(imageFile('image/jpeg', 2 * 1024 * 1024))

    expect(toDataURL).not.toHaveBeenCalled()
    expect(result).toBe('data:image/jpeg;base64,ORIGINAL')
  })

  it('usa o arquivo original quando a criação do canvas falha', async () => {
    vi.spyOn(document, 'createElement').mockImplementation(() => {
      throw new Error('canvas indisponível')
    })

    const result = await prepareImage(imageFile('image/jpeg', 2 * 1024 * 1024))

    expect(result).toBe('data:image/jpeg;base64,ORIGINAL')
  })

  it('propaga o erro quando a imagem não pode ser decodificada', async () => {
    imageMode = 'error'

    await expect(prepareImage(imageFile())).rejects.toBeInstanceOf(ImageUploadError)
    await expect(prepareImage(imageFile())).rejects.toThrow('readFailed')
  })

  it('propaga a falha de leitura do arquivo', async () => {
    fileReaderMode = 'error'

    await expect(prepareImage(imageFile())).rejects.toThrow('readFailed')
  })
})
