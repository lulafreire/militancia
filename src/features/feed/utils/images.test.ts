import { describe, expect, it } from 'vitest'
import {
  MAX_IMAGE_BYTES,
  MAX_POST_IMAGES,
  validateImageFile,
  validateImageSelection,
} from './images'

function imageFile(type: string, size = 1024): File {
  const file = new File([new Uint8Array(8)], 'foto', { type })
  Object.defineProperty(file, 'size', { value: size })
  return file
}

describe('validateImageFile', () => {
  it('aceita JPEG, PNG e WebP dentro do limite', () => {
    for (const type of ['image/jpeg', 'image/png', 'image/webp']) {
      expect(validateImageFile(imageFile(type)), type).toBeNull()
    }
  })

  it('rejeita formatos não suportados, incluindo SVG', () => {
    for (const type of ['image/svg+xml', 'image/gif', 'application/pdf']) {
      expect(validateImageFile(imageFile(type)), type).toBe('invalidType')
    }
  })

  it('aceita exatamente o limite de 5 MB', () => {
    expect(validateImageFile(imageFile('image/jpeg', MAX_IMAGE_BYTES))).toBeNull()
  })

  it('rejeita arquivo acima de 5 MB', () => {
    expect(validateImageFile(imageFile('image/jpeg', MAX_IMAGE_BYTES + 1))).toBe('tooLarge')
  })
})

describe('validateImageSelection', () => {
  it('permite até o limite total de fotos', () => {
    const files = Array.from({ length: MAX_POST_IMAGES }, () => imageFile('image/jpeg'))
    expect(validateImageSelection(files, 0)).toBeNull()
  })

  it('rejeita quando a seleção ultrapassa o limite', () => {
    const files = Array.from({ length: 2 }, () => imageFile('image/jpeg'))
    expect(validateImageSelection(files, MAX_POST_IMAGES - 1)).toBe('tooMany')
  })
})
