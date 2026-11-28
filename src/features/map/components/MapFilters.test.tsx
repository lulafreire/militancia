import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/core/i18n'
import { useMapFiltersStore } from '@/core/stores/mapFilters.store'
import { MapFilters } from './MapFilters'

function renderFilters(overrides: Partial<Parameters<typeof MapFilters>[0]> = {}) {
  const props = {
    cities: ['São Paulo', 'Recife'],
    locating: false,
    performanceMode: false,
    onLocate: vi.fn(),
    onTogglePerformance: vi.fn(),
    ...overrides,
  }

  render(<MapFilters {...props} />)

  return props
}

describe('MapFilters', () => {
  beforeEach(() => {
    useMapFiltersStore.getState().reset()
  })

  afterEach(() => {
    cleanup()
    useMapFiltersStore.getState().reset()
  })

  it('seleciona e remove cidades pelo filtro', async () => {
    const user = userEvent.setup()
    renderFilters()

    const input = screen.getByRole('combobox', { name: 'Cidades' })
    await user.click(input)

    await user.click(await screen.findByRole('option', { name: 'São Paulo' }))

    expect(useMapFiltersStore.getState().cities).toEqual(['São Paulo'])

    await user.click(screen.getByRole('combobox', { name: 'Cidades' }))
    await user.click(await screen.findByRole('option', { name: 'São Paulo' }))

    expect(useMapFiltersStore.getState().cities).toEqual([])
  })

  it('alterna os papéis selecionados', async () => {
    const user = userEvent.setup()
    renderFilters()

    const militante = screen.getByRole('button', { name: 'Militante' })
    await user.click(militante)

    expect(useMapFiltersStore.getState().roles).toEqual(['militante'])

    await user.click(militante)

    expect(useMapFiltersStore.getState().roles).toEqual([])
  })

  it('seleciona a precisão exibida no mapa', async () => {
    const user = userEvent.setup()
    renderFilters()

    await user.click(screen.getByRole('combobox', { name: 'Precisão' }))
    await user.click(await screen.findByRole('option', { name: 'Exata' }))

    expect(useMapFiltersStore.getState().precision).toBe('exact')
  })

  it('limpa todos os filtros aplicados', async () => {
    const user = userEvent.setup()
    useMapFiltersStore.getState().toggleCity('Recife')
    useMapFiltersStore.getState().toggleRole('coordenador')
    useMapFiltersStore.getState().setPrecision('district')
    useMapFiltersStore.getState().setQuery('ana')

    renderFilters()

    await user.click(screen.getByRole('button', { name: 'Limpar' }))

    const state = useMapFiltersStore.getState()
    expect(state.cities).toEqual([])
    expect(state.roles).toEqual([])
    expect(state.precision).toBe('all')
    expect(state.query).toBe('')
  })

  it('pede a localização do usuário e o modo de teste', async () => {
    const user = userEvent.setup()
    const props = renderFilters()

    await user.click(screen.getByRole('button', { name: 'Minha localização' }))
    expect(props.onLocate).toHaveBeenCalledTimes(1)

    await user.click(
      screen.getByRole('switch', { name: 'Simular 500 pontos (teste de performance)' }),
    )
    expect(props.onTogglePerformance).toHaveBeenCalledTimes(1)
  })

  it('desabilita o botão de localização enquanto a busca acontece', () => {
    renderFilters({ locating: true })

    expect(screen.getByRole('button', { name: 'Minha localização' })).toBeDisabled()
  })

  it('marca o modo de teste como ativo', () => {
    renderFilters({ performanceMode: true })

    expect(
      screen.getByRole('switch', { name: 'Simular 500 pontos (teste de performance)' }),
    ).toBeChecked()
  })
})
