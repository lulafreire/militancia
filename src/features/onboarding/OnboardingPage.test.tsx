import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/core/i18n'
import { useAuthStore } from '@/core/stores/auth.store'
import type { Member } from '@/core/types/domain'
import { OnboardingPage } from './OnboardingPage'

const updateProfile = vi.hoisted(() => vi.fn())
const geocodeApi = vi.hoisted(() => ({
  search: vi.fn(async () => undefined),
  clear: vi.fn(),
  results: [{ label: 'Praça da Sé, São Paulo', lat: -23.5475, lng: -46.6388 }],
}))

vi.mock('@/features/map/components/MiniMap', async () => {
  const React = await import('react')
  return {
    MiniMap: ({ lat, lng }: { lat: number; lng: number }) =>
      React.createElement('div', { 'data-testid': 'mini-map' }, `${lat},${lng}`),
  }
})

vi.mock('@/core/hooks/useGeocodeSearch', async () => {
  const React = await import('react')
  return {
    useGeocodeSearch: () => {
      const [query, setQuery] = React.useState('')
      const [results, setResults] = React.useState<typeof geocodeApi.results>([])

      React.useEffect(() => {
        setResults(query.trim().length >= 3 ? geocodeApi.results : [])
      }, [query])

      const clear = React.useCallback(() => {
        geocodeApi.clear()
        setResults([])
      }, [])

      return {
        query,
        setQuery,
        results,
        isSearching: false,
        error: null,
        search: async () => {
          await geocodeApi.search()
        },
        clear,
      }
    },
  }
})

vi.mock('@/features/profile/services/profile.service', () => ({ updateProfile }))

const diego: Member = {
  id: 'm4',
  name: 'Diego Ferreira',
  email: 'diego.ferreira@militancia.org',
  role: 'militante',
  city: 'Rio de Janeiro',
  state: 'RJ',
  lat: -22.9519,
  lng: -43.2105,
  mapPrecision: 'exact',
  engagementPoints: 150,
  bio: 'Comunicação e redes sociais.',
  joinedAt: '2024-01-25T12:00:00.000Z',
  onboardingCompleted: false,
}

function renderOnboarding() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/onboarding']}>
        <Routes>
          <Route path="/onboarding" element={<OnboardingPage />} />
          <Route path="/feed" element={<div>FEED OK</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('OnboardingPage', () => {
  beforeEach(() => {
    updateProfile.mockReset()
    geocodeApi.search.mockClear()
    geocodeApi.clear.mockClear()
    useAuthStore.setState({
      token: 'test-token',
      member: diego,
      isAuthenticated: true,
      sessionExpired: false,
      isValidating: false,
    })
    localStorage.clear()
  })

  afterEach(() => {
    cleanup()
    useAuthStore.setState({
      token: null,
      member: null,
      isAuthenticated: false,
      sessionExpired: false,
      isValidating: false,
    })
  })

  it('impede o envio quando o formulário é inválido', async () => {
    const user = userEvent.setup({ delay: null })
    renderOnboarding()

    await user.clear(screen.getByLabelText(/^Nome/))
    await user.click(screen.getByRole('button', { name: 'Concluir cadastro' }))

    expect(await screen.findByText('Informe o nome completo')).toBeInTheDocument()
    expect(updateProfile).not.toHaveBeenCalled()
  }, 15_000)

  it('normaliza os dados, atualiza o perfil e navega para o feed', async () => {
    const user = userEvent.setup({ delay: null })
    updateProfile.mockResolvedValue({
      ...diego,
      name: 'Diego Atualizado',
      city: 'São Paulo',
      state: 'SP',
      mapPrecision: 'approx',
    })
    renderOnboarding()

    await user.clear(screen.getByLabelText(/^Nome/))
    await user.type(screen.getByLabelText(/^Nome/), 'Diego Atualizado')
    await user.clear(screen.getByLabelText(/^Bio/))
    await user.clear(screen.getByLabelText(/^URL da foto/))
    await user.clear(screen.getByLabelText(/^Cidade/))
    await user.type(screen.getByLabelText(/^Cidade/), 'São Paulo')
    await user.clear(screen.getByLabelText(/^UF/))
    await user.type(screen.getByLabelText(/^UF/), 'sp')
    await user.click(screen.getByLabelText('Aproximada'))
    // F2 — seleciona uma área de interesse (chips clicáveis).
    await user.click(screen.getByRole('button', { name: 'Cultura' }))
    await user.click(screen.getByRole('button', { name: 'Concluir cadastro' }))

    expect(await screen.findByText('FEED OK')).toBeInTheDocument()
    expect(updateProfile).toHaveBeenCalledTimes(1)

    const [memberId, input] = updateProfile.mock.calls[0]
    expect(memberId).toBe('m4')
    expect(input).toMatchObject({
      name: 'Diego Atualizado',
      city: 'São Paulo',
      state: 'SP',
      lat: diego.lat,
      lng: diego.lng,
      mapPrecision: 'approx',
    })
    expect(input.bio).toBeUndefined()
    expect(input.avatarUrl).toBeUndefined()
    // F2 — a área marcada no formulário vai no payload.
    expect(input.interests).toEqual(['cultura'])
    expect(useAuthStore.getState().member?.name).toBe('Diego Atualizado')
  }, 15_000)

  it('permite continuar editando ou descartar alterações sem salvar', async () => {
    const user = userEvent.setup({ delay: null })
    renderOnboarding()

    await user.clear(screen.getByLabelText(/^Nome/))
    await user.type(screen.getByLabelText(/^Nome/), 'Nome temporário')
    await user.click(screen.getByRole('button', { name: 'Descartar alterações' }))

    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent('Descartar alterações?')
    await user.click(within(dialog).getByRole('button', { name: 'Continuar editando' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

    await user.click(screen.getByRole('button', { name: 'Descartar alterações' }))
    const confirmation = await screen.findByRole('dialog')
    await user.click(within(confirmation).getByRole('button', { name: 'Descartar alterações' }))

    expect(await screen.findByText('FEED OK')).toBeInTheDocument()
    expect(updateProfile).not.toHaveBeenCalled()
  }, 15_000)

  it('aplica o endereço selecionado pela busca ao perfil', async () => {
    const user = userEvent.setup({ delay: null })
    updateProfile.mockResolvedValue(diego)
    renderOnboarding()

    await user.type(screen.getByLabelText('Endereço (busca)'), 'Praça')
    const result = await screen.findByRole('button', { name: 'Praça da Sé, São Paulo' })
    await user.click(result)

    expect(screen.getByTestId('mini-map')).toHaveTextContent('-23.5475,-46.6388')
    await user.click(screen.getByRole('button', { name: 'Concluir cadastro' }))

    await waitFor(() => expect(updateProfile).toHaveBeenCalledTimes(1))
    expect(updateProfile.mock.calls[0][1]).toMatchObject({
      lat: -23.5475,
      lng: -46.6388,
      addressLabel: 'Praça da Sé, São Paulo',
    })
  }, 15_000)

  it('informa quando o dispositivo não oferece geolocalização', async () => {
    const user = userEvent.setup({ delay: null })
    const originalDescriptor = Object.getOwnPropertyDescriptor(navigator, 'geolocation')
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: undefined,
    })
    renderOnboarding()

    try {
      await user.click(screen.getByRole('button', { name: 'Minha localização' }))
      expect(
        await screen.findByText('Este dispositivo não oferece localização.'),
      ).toBeInTheDocument()
    } finally {
      if (originalDescriptor) {
        Object.defineProperty(navigator, 'geolocation', originalDescriptor)
      } else {
        Reflect.deleteProperty(navigator, 'geolocation')
      }
    }
  }, 15_000)
})
