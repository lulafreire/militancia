// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { buildPaginationMeta, parsePagination } from './pagination.js'

const OPTIONS = { defaultPageSize: 12, maxPageSize: 100 }

describe('paginação', () => {
  describe('parsePagination', () => {
    it('usa a primeira página e o tamanho padrão quando nada é informado', () => {
      const result = parsePagination(new URLSearchParams(), OPTIONS)

      expect(result).toEqual({ page: 1, pageSize: 12, offset: 0 })
    })

    it('calcula o deslocamento a partir da página', () => {
      const result = parsePagination(new URLSearchParams('page=3&pageSize=10'), OPTIONS)

      expect(result).toEqual({ page: 3, pageSize: 10, offset: 20 })
    })

    it('limita o tamanho da página ao teto', () => {
      const result = parsePagination(new URLSearchParams('pageSize=9999'), OPTIONS)

      expect(result.pageSize).toBe(100)
    })

    it('ignora valores inválidos e volta ao padrão', () => {
      const result = parsePagination(new URLSearchParams('page=0&pageSize=-5'), OPTIONS)

      expect(result).toEqual({ page: 1, pageSize: 12, offset: 0 })
    })

    it('ignora valores não inteiros', () => {
      const result = parsePagination(new URLSearchParams('page=1.5&pageSize=abc'), OPTIONS)

      expect(result).toEqual({ page: 1, pageSize: 12, offset: 0 })
    })

    it('trata a string vazia como ausente', () => {
      const result = parsePagination(new URLSearchParams('page=&pageSize='), OPTIONS)

      expect(result).toEqual({ page: 1, pageSize: 12, offset: 0 })
    })
  })

  describe('buildPaginationMeta', () => {
    it('calcula o total de páginas', () => {
      expect(buildPaginationMeta(1, 10, 25)).toEqual({
        page: 1,
        pageSize: 10,
        total: 25,
        totalPages: 3,
      })
    })

    it('arredonda para cima quando o total não é múltiplo do tamanho', () => {
      expect(buildPaginationMeta(1, 10, 21).totalPages).toBe(3)
    })

    it('nunca devolve menos de uma página', () => {
      // Uma lista vazia ainda tem a página atual: o front usa isso para decidir
      // se existe próxima página.
      expect(buildPaginationMeta(1, 10, 0).totalPages).toBe(1)
    })
  })
})
