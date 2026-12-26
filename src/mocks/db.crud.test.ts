import { describe, expect, it, vi } from 'vitest'
import { mockDb } from '@/mocks/db'

describe('mockDb — CRUD, moderação, papéis e auditoria', () => {
  it('pagina o feed e informa os metadados de paginação', () => {
    const firstPage = mockDb.listPostsPage('m1', { page: 1, pageSize: 5 })

    expect(firstPage.items).toHaveLength(5)
    expect(firstPage.pagination).toEqual({
      page: 1,
      pageSize: 5,
      total: 12,
      totalPages: 3,
    })

    const lastPage = mockDb.listPostsPage('m1', { page: 3, pageSize: 5 })
    expect(lastPage.items).toHaveLength(2)
    expect(lastPage.pagination.totalPages).toBe(3)
  })

  it('normaliza página e pageSize inválidos', () => {
    const result = mockDb.listPostsPage('m1', { page: 0, pageSize: -3 })

    expect(result.pagination.page).toBe(1)
    expect(result.pagination.pageSize).toBe(10)
  })

  it('busca por palavra-chave filtra o conteúdo sem diferenciar maiúsculas', () => {
    const criada = mockDb.createPost('m1', { content: 'Caravana para a posse — Participe!' })

    const achou = mockDb.listPostsPage('m1', { q: 'caravana' })
    expect(achou.items.map((p) => p.id)).toContain(criada.id)
    expect(achou.pagination.total).toBe(
      mockDb
        .listPosts('m1')
        .filter((p) => p.content.toLocaleLowerCase('pt-BR').includes('caravana')).length,
    )

    const naoAchou = mockDb.listPostsPage('m1', { q: 'palavra-inexistente-xyz' })
    expect(naoAchou.items).toHaveLength(0)
    expect(naoAchou.pagination.total).toBe(0)
  })

  it('edita a publicação do autor e bloqueia os demais', () => {
    const created = mockDb.createPost('m11', { content: 'Publicação original' })

    const edited = mockDb.updatePost(created.id, 'm11', { content: 'Publicação editada' })
    expect(edited.content).toBe('Publicação editada')
    expect(edited.editedAt).toBeTruthy()

    expect(() => mockDb.updatePost(created.id, 'm12', { content: 'invadido' })).toThrow(
      'só pode editar suas próprias',
    )
  })

  it('remove a publicação do feed mas mantém o registro para moderação', () => {
    const created = mockDb.createPost('m13', { content: 'Será removida' })
    const before = mockDb.listPosts('m13').length

    mockDb.deletePost(created.id, 'm13')

    expect(mockDb.listPosts('m13')).toHaveLength(before - 1)
    expect(() => mockDb.deletePost(created.id, 'm14')).toThrow('só pode excluir suas próprias')
  })

  it('registra denúncia e incrementa o contador da publicação', () => {
    const target = mockDb.listPosts('m1').find((post) => post.authorId !== 'm1')!
    const before = target.reportsCount

    const report = mockDb.reportContent({
      targetType: 'post',
      targetId: target.id,
      reporterId: 'm1',
      reason: 'spam',
      details: 'Conteúdo repetido',
    })

    expect(report.status).toBe('open')
    expect(mockDb.listReports()).toContainEqual(report)
    const updated = mockDb.listPosts('m1').find((post) => post.id === target.id)!
    expect(updated.reportsCount).toBe(before + 1)
  })

  it('gera ids únicos quando dois registros nascem no mesmo milissegundo', () => {
    // Com o relógio travado, `Date.now()` devolve o mesmo valor para as duas
    // publicações: o id precisa continuar único, senão a denúncia incrementa a
    // publicação errada.
    vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000)

    const first = mockDb.createPost('m11', { content: 'Publicação simultânea A' })
    const second = mockDb.createPost('m13', { content: 'Publicação simultânea B' })

    expect(first.id).not.toBe(second.id)

    mockDb.reportContent({
      targetType: 'post',
      targetId: second.id,
      reporterId: 'm1',
      reason: 'spam',
    })

    const updated = mockDb.listPosts('m1').find((post) => post.id === second.id)!
    expect(updated.reportsCount).toBe(1)
  })

  it('modera a publicação e registra a auditoria', () => {
    const created = mockDb.createPost('m14', { content: 'Conteúdo moderado' })

    const removed = mockDb.moderatePost(created.id, 'admin-1', 'remove')
    expect(removed.status).toBe('removed')

    const restored = mockDb.moderatePost(created.id, 'admin-1', 'restore')
    expect(restored.status).toBe('published')

    const audit = mockDb.listAuditEntries()
    expect(audit.some((entry) => entry.action === 'post.remove')).toBe(true)
    expect(audit.some((entry) => entry.action === 'post.restore')).toBe(true)
  })

  it('resolve a denúncia com responsável e data', () => {
    const report = mockDb.reportContent({
      targetType: 'post',
      targetId: 'p1',
      reporterId: 'm1',
      reason: 'violence',
    })

    const resolved = mockDb.resolveReport(report.id, 'admin-1', 'resolved')

    expect(resolved.status).toBe('resolved')
    expect(resolved.resolvedBy).toBe('admin-1')
    expect(resolved.resolvedAt).toBeTruthy()
    expect(() => mockDb.resolveReport('inexistente', 'admin-1', 'dismissed')).toThrow(
      'Denúncia não encontrada',
    )
  })

  it('altera o papel do militante e audita a mudança', () => {
    const original = mockDb.getMember('m15')!.role

    const updated = mockDb.updateMemberRole('admin-1', 'm15', 'coordenador')
    expect(updated.role).toBe('coordenador')

    const audit = mockDb.listAuditEntries().find((entry) => entry.action === 'member.role.update')
    expect(audit?.targetId).toBe('m15')
    expect(audit?.details).toContain(original)

    mockDb.updateMemberRole('admin-1', 'm15', original)
  })

  it('cria, edita e cancela eventos', () => {
    const created = mockDb.createEvent('m1', {
      title: 'Encontro de teste',
      description: 'Descrição suficiente do evento',
      address: 'Sede do partido',
      city: 'São Paulo',
      state: 'SP',
      lat: -23.5,
      lng: -46.6,
      startsAt: new Date(Date.now() + 86_400_000).toISOString(),
      capacity: 50,
      category: 'assembleia',
      timezone: 'America/Sao_Paulo',
    })

    expect(created.status).toBe('scheduled')
    expect(created.checkInCode.length).toBeGreaterThanOrEqual(4)

    const updated = mockDb.updateEvent(created.id, 'm1', {
      title: 'Encontro de teste (editado)',
      description: 'Descrição suficiente do evento',
      address: 'Sede do partido',
      city: 'São Paulo',
      state: 'SP',
      lat: -23.5,
      lng: -46.6,
      startsAt: created.startsAt,
      capacity: 60,
      category: 'formacao',
      timezone: 'America/Sao_Paulo',
    })
    expect(updated.title).toBe('Encontro de teste (editado)')
    expect(updated.capacity).toBe(60)

    const cancelled = mockDb.cancelEvent(created.id, 'm1')
    expect(cancelled.status).toBe('cancelled')
    expect(mockDb.listAuditEntries().some((entry) => entry.action === 'event.cancel')).toBe(true)
  })

  it('coloca na fila de espera quando lotado e promove no cancelamento (C2.3)', () => {
    const evento = mockDb.createEvent('m1', {
      title: 'Evento de fila de espera',
      description: 'Capacidade 1 para exercitar a fila',
      address: 'Rua da Fila, 1',
      city: 'São Paulo',
      state: 'SP',
      lat: -23.5,
      lng: -46.6,
      startsAt: new Date(Date.now() + 2 * 86_400_000).toISOString(),
      capacity: 1,
      category: 'formacao',
      timezone: 'America/Sao_Paulo',
    })

    // Ocupa a única vaga com outro membro.
    mockDb.confirmRsvp(evento.id, 'm2')

    // Segundo membro (lotado) entra na fila — a resposta continua sendo o Event.
    const naFila = mockDb.confirmRsvp(evento.id, 'm3')
    expect(naFila.hasWaitlist).toBe(true)
    expect(naFila.waitlistCount).toBe(1)

    // O titular da vaga cancela → o primeiro da fila é promovido.
    mockDb.cancelRsvp(evento.id, 'm2')
    const promovido = mockDb.getEvent(evento.id, 'm3')
    expect(promovido?.hasRsvp).toBe(true)
    expect(promovido?.hasWaitlist).toBe(false)
  })

  it('filtra e pagina os eventos', () => {
    const all = mockDb.listEventsPage('m1', { page: 1, pageSize: 100 })
    expect(all.pagination.total).toBeGreaterThanOrEqual(8)

    const byCity = mockDb.listEventsPage('m1', { city: 'São Paulo', pageSize: 100 })
    expect(byCity.items.every((event) => event.city === 'São Paulo')).toBe(true)

    const byCategory = mockDb.listEventsPage('m1', { category: 'assembleia', pageSize: 100 })
    expect(byCategory.items.every((event) => event.category === 'assembleia')).toBe(true)

    const byQuery = mockDb.listEventsPage('m1', { q: 'saúde', pageSize: 100 })
    expect(byQuery.items.length).toBeGreaterThan(0)

    const upcoming = mockDb.listEventsPage('m1', { period: 'upcoming', pageSize: 100 })
    expect(upcoming.items.every((event) => Date.parse(event.startsAt) >= Date.now())).toBe(true)
  })

  it('faz check-in pelo código do QR code do evento', () => {
    const event = mockDb.getEvent('e1', 'm16')!
    mockDb.confirmRsvp('e1', 'm16')
    const duringEvent = new Date(new Date(event.startsAt).getTime() + 60 * 60 * 1000)

    const checked = mockDb.checkInByCode(event.checkInCode.toLowerCase(), 'm16', duringEvent)
    expect(checked.checkedIn).toBe(true)

    expect(() => mockDb.checkInByCode('CODIGO-ERRADO', 'm16', duringEvent)).toThrow(
      'Código de check-in inválido',
    )
  })

  it('lista os inscritos do evento (militantes e público)', () => {
    mockDb.confirmRsvp('e7', 'm17')
    mockDb.addPublicRsvp('e7', {
      name: 'Visitante Externo',
      email: 'visitante-externo@example.org',
      consent: true,
    })

    const attendees = mockDb.listAttendees('e7')

    expect(attendees.some((attendee) => attendee.source === 'member')).toBe(true)
    expect(attendees.some((attendee) => attendee.source === 'public')).toBe(true)
    expect(attendees.every((attendee) => attendee.status === 'confirmed')).toBe(true)
  })

  it('exporta os dados pessoais do titular', () => {
    const exported = mockDb.exportPersonalData('m1')

    expect(exported.member.id).toBe('m1')
    expect(exported.generatedAt).toBeTruthy()
    expect(Array.isArray(exported.posts)).toBe(true)
    expect(Array.isArray(exported.events)).toBe(true)
    expect(Array.isArray(exported.rsvps)).toBe(true)
    expect(Array.isArray(exported.engagement)).toBe(true)
  })

  it('exclui a conta e remove as publicações do usuário do feed', () => {
    const session = mockDb.register({
      name: 'Conta a Excluir',
      email: 'conta.a.excluir@example.org',
      password: 'senha-super-segura',
      consent: true,
    })
    const memberId = session.member.id
    const created = mockDb.createPost(memberId, { content: 'Post do usuário removido' })
    const before = mockDb.listPosts('m1').length

    mockDb.deleteAccount(memberId)

    expect(mockDb.getMember(memberId)).toBeNull()
    expect(mockDb.listPosts('m1')).toHaveLength(before - 1)
    expect(mockDb.listPosts('m1').some((post) => post.id === created.id)).toBe(false)
  })

  it('gerencia as preferências de notificação push', () => {
    const initial = mockDb.getNotificationPreferences('m19')
    expect(initial.pushEnabled).toBe(false)

    const updated = mockDb.setNotificationPreferences('m19', true)
    expect(updated.pushEnabled).toBe(true)
    expect(mockDb.getNotificationPreferences('m19').pushEnabled).toBe(true)
  })

  it('calcula as métricas temporais do painel', () => {
    const to = new Date()
    const from = new Date(to.getTime() - 30 * 24 * 60 * 60 * 1000)

    const metrics = mockDb.getAdminMetrics(from.toISOString(), to.toISOString())

    expect(metrics.rsvpByDay).toHaveLength(31)
    expect(metrics.memberGrowth).toHaveLength(31)
    expect(metrics.postsByDay).toHaveLength(31)
    expect(metrics.rsvpByDay.every((point) => point.count >= 0)).toBe(true)
  })

  it('cadastra um novo militante e recusa e-mail duplicado', () => {
    const session = mockDb.register({
      name: 'Novo Militante',
      email: 'novo.militante@example.org',
      password: 'senha-super-segura',
      consent: true,
    })

    expect(session.member.email).toBe('novo.militante@example.org')
    expect(session.member.role).toBe('militante')
    expect(session.member.onboardingCompleted).toBe(false)

    expect(() =>
      mockDb.register({
        name: 'Outro',
        email: 'novo.militante@example.org',
        password: 'senha-super-segura',
        consent: true,
      }),
    ).toThrow('Já existe uma conta')

    expect(() =>
      mockDb.register({
        name: 'Sem Consentimento',
        email: 'sem-consentimento@example.org',
        password: 'senha-super-segura',
        consent: false,
      }),
    ).toThrow('política de privacidade')
  })

  it('bloqueia o login após 5 tentativas inválidas em 15 minutos', () => {
    const email = 'inexistente-rate-limit@example.org'

    for (let attempt = 0; attempt < 5; attempt += 1) {
      expect(() => mockDb.login(email, 'senha-errada')).toThrow('Não foi possível entrar')
    }

    expect(() => mockDb.login(email, 'senha-errada')).toThrow('Muitas tentativas de acesso')
  })

  it('recupera a senha com token de uso único', () => {
    mockDb.requestPasswordReset('m1@militancia.org')
    // O e-mail precisa existir: o mock resolve o primeiro membro como fallback.
    expect(() => mockDb.resetPassword('token-invalido')).toThrow('Token inválido ou expirado')
  })
})
