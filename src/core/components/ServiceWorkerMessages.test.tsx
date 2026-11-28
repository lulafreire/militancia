import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/core/i18n'
import { ServiceWorkerMessages } from './ServiceWorkerMessages'

const addBreadcrumb = vi.hoisted(() => vi.fn())

vi.mock('@/core/services/errorReporter', () => ({ addBreadcrumb }))

interface MessageListener {
  (event: MessageEvent): void
}

const serviceWorkerMock = vi.hoisted(() => ({
  listeners: [] as MessageListener[],
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
}))

function installServiceWorkerMock() {
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: {
      addEventListener: serviceWorkerMock.addEventListener,
      removeEventListener: serviceWorkerMock.removeEventListener,
    },
  })

  serviceWorkerMock.addEventListener.mockImplementation((_type: string, listener: MessageListener) => {
    serviceWorkerMock.listeners.push(listener)
  })
  serviceWorkerMock.removeEventListener.mockImplementation((_type: string, listener: MessageListener) => {
    serviceWorkerMock.listeners = serviceWorkerMock.listeners.filter((item) => item !== listener)
  })
}

function renderMessages() {
  return render(
    <MemoryRouter initialEntries={['/feed']}>
      <ServiceWorkerMessages />
      <Routes>
        <Route path="/feed" element={<div>Feed</div>} />
        <Route path="/mapa" element={<div>Mapa</div>} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('ServiceWorkerMessages', () => {
  beforeEach(() => {
    addBreadcrumb.mockReset()
    serviceWorkerMock.listeners = []
    serviceWorkerMock.addEventListener.mockReset()
    serviceWorkerMock.removeEventListener.mockReset()
    installServiceWorkerMock()
  })

  afterEach(() => {
    cleanup()
    Reflect.deleteProperty(navigator, 'serviceWorker')
  })

  it('navega para a URL recebida na mensagem do service worker', async () => {
    renderMessages()

    const listener = serviceWorkerMock.listeners[0]
    expect(listener).toBeDefined()

    listener({ data: { type: 'navigate', url: '/mapa' } } as MessageEvent)

    expect(await screen.findByText('Mapa')).toBeInTheDocument()
    expect(addBreadcrumb).toHaveBeenCalledWith({
      category: 'pwa',
      message: 'push navigation: /mapa',
    })
  })

  it('ignora mensagens sem tipo ou sem URL', () => {
    renderMessages()

    const listener = serviceWorkerMock.listeners[0]

    listener({ data: undefined } as MessageEvent)
    listener({ data: { type: 'flush-offline-queue' } } as MessageEvent)
    listener({ data: { type: 'navigate' } } as MessageEvent)

    expect(addBreadcrumb).not.toHaveBeenCalled()
    expect(screen.getByText('Feed')).toBeInTheDocument()
  })

  it('remove o ouvinte ao desmontar', () => {
    const { unmount } = renderMessages()

    expect(serviceWorkerMock.addEventListener).toHaveBeenCalledTimes(1)

    unmount()

    expect(serviceWorkerMock.removeEventListener).toHaveBeenCalledTimes(1)
    expect(serviceWorkerMock.listeners).toHaveLength(0)
  })

  it('não registra ouvinte quando o navegador não suporta service worker', () => {
    Reflect.deleteProperty(navigator, 'serviceWorker')

    renderMessages()

    expect(serviceWorkerMock.addEventListener).not.toHaveBeenCalled()
  })
})
