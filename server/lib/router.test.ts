// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { matchPath, matchRoute, splitPath } from './router.js'
import type { Route } from './types.js'

const routes: Route[] = [
  { method: 'GET', path: '/members', operationId: 'listMembers', handler: () => new Response('') },
  {
    method: 'GET',
    path: '/members/map',
    operationId: 'getMapMembers',
    handler: () => new Response(''),
  },
  {
    method: 'GET',
    path: '/members/:memberId',
    operationId: 'getMember',
    handler: () => new Response(''),
  },
  {
    method: 'PUT',
    path: '/members/:memberId',
    operationId: 'updateMember',
    handler: () => new Response(''),
  },
  { method: 'GET', path: '/files/*', operationId: 'getFile', handler: () => new Response('') },
]

describe('splitPath', () => {
  it('ignora barras extras nas pontas', () => {
    expect(splitPath('/members/me/')).toEqual(['members', 'me'])
    expect(splitPath('//members//me//')).toEqual(['members', 'me'])
  })

  it('devolve lista vazia para a raiz', () => {
    expect(splitPath('/')).toEqual([])
  })
})

describe('matchPath', () => {
  it('casa caminhos estáticos', () => {
    expect(matchPath('/members', '/members')).toEqual({})
    expect(matchPath('/members', '/outros')).toBeNull()
  })

  it('casa segmentos nomeados', () => {
    expect(matchPath('/members/:memberId', '/members/m1')).toEqual({ memberId: 'm1' })
  })

  it('descodifica o valor do parâmetro', () => {
    expect(matchPath('/members/:memberId', '/members/ana%20maria')).toEqual({
      memberId: 'ana maria',
    })
  })

  it('rejeita caminhos com número de segmentos diferente', () => {
    expect(matchPath('/members/:memberId', '/members/m1/avatar')).toBeNull()
    expect(matchPath('/members', '/members/m1')).toBeNull()
  })

  it('casa curinga final', () => {
    expect(matchPath('/files/*', '/files/a/b/c.txt')).toEqual({ '*': 'a/b/c.txt' })
    expect(matchPath('/files/*', '/files')).toEqual({ '*': '' })
  })
})

describe('matchRoute', () => {
  it('encontra a rota do método pedido', () => {
    const result = matchRoute(routes, 'GET', '/members')
    expect(result.kind).toBe('match')
    if (result.kind === 'match') expect(result.route.operationId).toBe('listMembers')
  })

  it('é case-insensitive quanto ao método', () => {
    const result = matchRoute(routes, 'get', '/members')
    expect(result.kind).toBe('match')
  })

  it('devolve os métodos aceitos quando o caminho existe mas o método não', () => {
    const result = matchRoute(routes, 'DELETE', '/members')
    expect(result).toEqual({ kind: 'method-not-allowed', allowed: ['GET'] })
  })

  it('devolve not-found quando o caminho não existe', () => {
    expect(matchRoute(routes, 'GET', '/nao-existe')).toEqual({ kind: 'not-found' })
  })

  it('prefere a rota estática à rota com parâmetro', () => {
    const result = matchRoute(routes, 'GET', '/members/map')
    expect(result.kind).toBe('match')
    if (result.kind === 'match') expect(result.route.operationId).toBe('getMapMembers')
  })
})
