// Regras de imagens do feed. O upload real para storage será feito pelo backend;
// no modo mock as fotos ficam como data URL em memória (resetam ao recarregar).
export const MAX_POST_IMAGES = 4
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024
export const ACCEPTED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const

// Limite de dimensão para reduzir o peso antes de enviar/salvar.
const MAX_IMAGE_DIMENSION = 1600
const COMPRESS_ABOVE_BYTES = 1024 * 1024
const OUTPUT_QUALITY = 0.82

export type ImageErrorCode = 'invalidType' | 'tooLarge' | 'tooMany' | 'readFailed'

export class ImageUploadError extends Error {
  constructor(readonly code: ImageErrorCode) {
    super(code)
    this.name = 'ImageUploadError'
  }
}

export function validateImageFile(file: File): ImageErrorCode | null {
  if (!ACCEPTED_IMAGE_TYPES.includes(file.type as (typeof ACCEPTED_IMAGE_TYPES)[number])) {
    return 'invalidType'
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return 'tooLarge'
  }
  return null
}

export function validateImageSelection(
  files: File[],
  currentCount: number,
): ImageErrorCode | null {
  if (currentCount + files.length > MAX_POST_IMAGES) {
    return 'tooMany'
  }
  return null
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new ImageUploadError('readFailed'))
    reader.readAsDataURL(file)
  })
}

async function loadImage(file: File): Promise<HTMLImageElement> {
  const objectUrl = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.decoding = 'async'
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve()
      image.onerror = () => reject(new ImageUploadError('readFailed'))
      image.src = objectUrl
    })
    return image
  } finally {
    URL.revokeObjectURL(objectUrl)
  }
}

// Redimensiona e converte para WebP para não guardar fotos de celular com vários MB.
export async function prepareImage(file: File): Promise<string> {
  const validation = validateImageFile(file)
  if (validation) throw new ImageUploadError(validation)

  try {
    const image = await loadImage(file)
    const largestSide = Math.max(image.naturalWidth, image.naturalHeight)
    const scale = largestSide > MAX_IMAGE_DIMENSION ? MAX_IMAGE_DIMENSION / largestSide : 1

    if (scale === 1 && file.size <= COMPRESS_ABOVE_BYTES) {
      return readAsDataUrl(file)
    }

    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
    const context = canvas.getContext('2d')
    if (!context) return readAsDataUrl(file)

    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/webp', OUTPUT_QUALITY)
  } catch (error) {
    if (error instanceof ImageUploadError) throw error
    // Se o canvas/decodificação falhar, ainda tentamos publicar a imagem original.
    return readAsDataUrl(file)
  }
}
