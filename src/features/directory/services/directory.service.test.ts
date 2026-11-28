import { describe, expect, it } from 'vitest'
import { fetchDirectoryMembers, toMemberSummary } from './directory.service'

describe('directory.service — modo mock', () => {
  it('retorna uma página do diretório com metadados de paginação', async () => {
    const response = await fetchDirectoryMembers()

    expect(response.items).toHaveLength(12)
    expect(response.pagination).toEqual({
      page: 1,
      pageSize: 12,
      total: 20,
      totalPages: 2,
    })
    expect(response.facets.cities.length).toBeGreaterThan(1)
    expect(response.facets.cities.every((facet) => facet.count > 0)).toBe(true)
  })

  it('não duplica itens entre páginas', async () => {
    const firstPage = await fetchDirectoryMembers({ page: 1, pageSize: 12 })
    const secondPage = await fetchDirectoryMembers({ page: 2, pageSize: 12 })

    const firstIds = new Set(firstPage.items.map((member) => member.id))
    expect(secondPage.items).toHaveLength(8)
    expect(secondPage.items.some((member) => firstIds.has(member.id))).toBe(false)
  })

  it('filtra por busca, cidade e papel antes de paginar', async () => {
    const byName = await fetchDirectoryMembers({ q: 'Ana Souza' })
    const byCity = await fetchDirectoryMembers({ city: 'São Paulo' })
    const byRole = await fetchDirectoryMembers({ role: 'admin' })

    expect(byName.items.map((member) => member.name)).toEqual(['Ana Souza'])
    expect(byCity.items.every((member) => member.city === 'São Paulo')).toBe(true)
    expect(byRole.items.map((member) => member.name)).toEqual(['Elisa Rocha'])
    expect(byRole.pagination.total).toBe(1)
  })

  it('usa somente a projeção pública MemberSummary', async () => {
    const response = await fetchDirectoryMembers({ q: 'Ana Souza' })
    const member = response.items[0]

    expect(member).toMatchObject({
      id: 'm1',
      name: 'Ana Souza',
      role: 'coordenador',
      city: 'São Paulo',
      state: 'SP',
    })
    expect(member).not.toHaveProperty('email')
    expect(member).not.toHaveProperty('lat')
    expect(member).not.toHaveProperty('lng')
    expect(member).not.toHaveProperty('joinedAt')
    expect(member).not.toHaveProperty('onboardingCompleted')
  })

  it('normaliza um membro completo para MemberSummary', () => {
    const summary = toMemberSummary({
      id: 'member-1',
      name: 'Militante Teste',
      email: 'privado@example.org',
      role: 'militante',
      city: 'Recife',
      state: 'PE',
      lat: -8.0476,
      lng: -34.877,
      mapPrecision: 'district',
      engagementPoints: 42,
      bio: 'Bio pública',
      joinedAt: '2026-01-01T12:00:00.000Z',
      onboardingCompleted: true,
    })

    expect(summary).toEqual({
      id: 'member-1',
      name: 'Militante Teste',
      role: 'militante',
      city: 'Recife',
      state: 'PE',
      mapPrecision: 'district',
      engagementPoints: 42,
      bio: 'Bio pública',
    })
  })
})
