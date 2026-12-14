import { describe, expect, it } from 'vitest'
import { fetchMapMembers } from './memberMap.service'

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
})
