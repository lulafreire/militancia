import { appConfig } from '@/core/config/appConfig'
import { apiClient, delay } from '@/core/services/api.client'

/**
 * Armazenamento de mídias (fotos do feed e avatares).
 *
 * - Na API real: o arquivo é enviado para `POST /media` e a resposta traz a
 *   URL pública (persistida no storage do backend).
 * - No modo mock: o arquivo é guardado no IndexedDB do navegador e referenciado
 *   por `mock-media://<id>`. Assim as fotos continuam disponíveis depois de
 *   recarregar a página (persistência entre sessões).
 */

const MEDIA_REF_PREFIX = 'mock-media://'
const DB_NAME = 'militancia-media'
const DB_VERSION = 1
const STORE_NAME = 'files'

export function isMediaRef(value: string): boolean {
  return value.startsWith(MEDIA_REF_PREFIX)
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB indisponível'))
      return
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = () => {
      const database = request.result
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME, { keyPath: 'id' })
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('Falha ao abrir o banco local'))
  })
}

async function withStore<T>(
  mode: IDBTransactionMode,
  handler: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const database = await openDatabase()
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, mode)
      const request = handler(transaction.objectStore(STORE_NAME))
          request.onsuccess = () => resolve(request.result)
          request.onerror = () => reject(request.error ?? new Error('Falha na operação local'))
    })
  } finally {
    database.close()
  }
}

interface StoredMedia {
  id: string
  dataUrl: string
  createdAt: string
}

/** Salva a imagem no armazenamento local (mock) e devolve a referência. */
export async function saveMediaLocally(dataUrl: string): Promise<string> {
  const id = `media-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
  const record: StoredMedia = { id, dataUrl, createdAt: new Date().toISOString() }
  await withStore('readwrite', (store) => store.put(record))
  return `${MEDIA_REF_PREFIX}${id}`
}

/** Recupera a URL de exibição (object URL) de uma referência local. */
export async function resolveMediaUrl(reference: string): Promise<string | null> {
  if (!isMediaRef(reference)) return reference
  const id = reference.slice(MEDIA_REF_PREFIX.length)
  const record = await withStore<StoredMedia | undefined>('readonly', (store) => store.get(id))
  if (!record) return null
  return record.dataUrl
}

/** Remove a mídia local. */
export async function deleteMediaLocally(reference: string): Promise<void> {
  if (!isMediaRef(reference)) return
  const id = reference.slice(MEDIA_REF_PREFIX.length)
  await withStore('readwrite', (store) => store.delete(id))
}

/**
 * Envia uma imagem para o storage do backend (modo API real).
 * Em modo mock, a imagem é persistida localmente.
 */
export async function uploadImage(dataUrl: string, fileName = 'foto.jpg'): Promise<string> {
  if (!appConfig.useMocks) {
    const { data } = await apiClient.post('/media', {
      fileName,
      contentType: dataUrl.slice(5, dataUrl.indexOf(';')),
      data: dataUrl,
    })
    const url = (data as { url?: string })?.url
    if (!url) throw new Error('Resposta inválida do upload')
    return url
  }

  await delay(220)
  try {
    return await saveMediaLocally(dataUrl)
  } catch {
    // Sem IndexedDB (navegador restrito), mantém o data URL para não perder a foto.
    return dataUrl
  }
}
