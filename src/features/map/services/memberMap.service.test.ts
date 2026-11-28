import { describe, expect, it } from 'vitest'
import { fetchMapMembers, generatePerformanceMembers } from './memberMap.service'

describe('memberMap.service — modo mock', () => {
  it('retorna membros com a proteção de coordenadas aplicada', async () => {
    const members = await fetchMapMembers()

    expect(members).toHaveLength(20)
    expect(
      members
        .filter((member) => member.mapPrecision !== 'exact')
        .every((member) => member.coordinatesObfuscated),
    ).toBe(true)
  })

  it('gera a quantidade solicitada de pontos sintéticos', () => {
    const members = generatePerformanceMembers(480)

    expect(members).toHaveLength(480)
    expect(new Set(members.map((member) => member.id)).size).toBe(480)
    expect(members[0].coordinatesObfuscated).toBe(false)
  })
})
