import { z } from 'zod'

// Schemas de validação (fonte de verdade dos contratos de dados).
// Usados em formulários, respostas de API e nos testes.

export const memberRoleSchema = z.enum(['militante', 'dirigente', 'admin'])
export const mapPrecisionSchema = z.enum(['exact', 'approx', 'district'])

/** F2 — áreas de interesse (mesmo catálogo da migration 007 e do servidor). */
export const interestAreaSchema = z.enum([
  'cultura',
  'esportes',
  'formacao',
  'mulheres',
  'negro',
  'sindical',
  'juventude',
  'lgbtqia',
])

export const engagementEventTypeSchema = z.enum([
  'check-in',
  'rsvp',
  'post',
  'interaction',
  'no-show',
])

export const isoDateTimeSchema = z.string().datetime({ offset: true })

/** F3 — interações da organização com o militante. */
export const interactionTypeSchema = z.enum(['ligacao', 'encontro', 'reuniao'])

export const memberInteractionSchema = z.object({
  id: z.string(),
  adminId: z.string().optional(),
  adminName: z.string().min(1),
  memberId: z.string(),
  type: interactionTypeSchema,
  notes: z.string().max(1000).optional(),
  occurredAt: isoDateTimeSchema,
})

export const interactionFormSchema = z.object({
  type: interactionTypeSchema,
  notes: z.string().max(1000).optional(),
  occurredAt: isoDateTimeSchema.optional(),
})

/** F4 — chat militante ↔ secretaria. */
export const chatThreadSchema = z.object({
  id: z.string(),
  memberId: z.string(),
  memberName: z.string().optional(),
  status: z.enum(['open', 'closed']),
  lastMessage: z.string().optional(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
})

export const chatMessageSchema = z.object({
  id: z.string(),
  threadId: z.string(),
  senderId: z.string().optional(),
  senderName: z.string().min(1),
  senderRole: memberRoleSchema,
  content: z.string().min(1).max(1000),
  createdAt: isoDateTimeSchema,
})

export const chatMessageFormSchema = z.object({
  content: z.string().trim().min(1, 'Escreva a mensagem antes de enviar').max(1000),
})
export const memberSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(3, 'Informe o nome completo'),
  email: z.string().email('E-mail inválido'),
  role: memberRoleSchema,
  // `city` sem `min`: o contrato (`Member.city: string`) não exige comprimento e um
  // registro recém-criado vem com `''` até o onboarding — mesmo valor do mock.
  // Exigir 2+ caracteres aqui quebraria o parse de `register`/`login`/`/auth/me` e
  // do diretório (que lista quem ainda não fez onboarding) em modo API.
  city: z.string(),
  state: z.string().length(2, 'Use a sigla da UF (ex.: SP)'),
  avatarUrl: z.string().url().optional(),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  mapPrecision: mapPrecisionSchema,
  engagementPoints: z.number().int().min(0),
  bio: z.string().max(280).optional(),
  joinedAt: isoDateTimeSchema,
  onboardingCompleted: z.boolean(),
  socialLinks: z
    .object({
      instagram: z.string().url().nullable().optional(),
      facebook: z.string().url().nullable().optional(),
      x: z.string().url().nullable().optional(),
      linkedin: z.string().url().nullable().optional(),
    })
    .optional(),
  interests: z.array(interestAreaSchema).optional(),
})

export const memberSummarySchema = memberSchema.pick({
  id: true,
  name: true,
  role: true,
  city: true,
  state: true,
  avatarUrl: true,
  mapPrecision: true,
  engagementPoints: true,
  bio: true,
})

export const paginationMetaSchema = z.object({
  page: z.number().int().positive(),
  pageSize: z.number().int().positive(),
  total: z.number().int().nonnegative(),
  totalPages: z.number().int().nonnegative(),
})

export const memberCityFacetSchema = z.object({
  city: z.string(),
  state: z.string().length(2),
  count: z.number().int().positive(),
})

export const directoryMembersResponseSchema = z.object({
  items: z.array(memberSummarySchema),
  pagination: paginationMetaSchema,
  facets: z.object({
    cities: z.array(memberCityFacetSchema),
  }),
})

export const postCommentSchema = z.object({
  id: z.string(),
  authorId: z.string(),
  content: z.string().min(1).max(500),
  createdAt: isoDateTimeSchema,
})

export const contentStatusSchema = z.enum(['published', 'removed'])

export const postSchema = z
  .object({
    id: z.string(),
    authorId: z.string(),
    content: z.string().max(1000),
    imageUrls: z.array(z.string().url()).max(4).optional(),
    likes: z.number().int().min(0),
    likedByMe: z.boolean(),
    comments: z.array(postCommentSchema),
    createdAt: isoDateTimeSchema,
    updatedAt: isoDateTimeSchema,
    editedAt: isoDateTimeSchema.optional(),
    status: contentStatusSchema,
    reportsCount: z.number().int().min(0),
  })
  .refine((post) => post.content.trim().length > 0 || (post.imageUrls?.length ?? 0) > 0, {
    message: 'A publicação precisa de texto ou foto',
    path: ['content'],
  })
  .refine((post) => Date.parse(post.updatedAt) >= Date.parse(post.createdAt), {
    message: 'A atualização deve ser posterior à criação',
    path: ['updatedAt'],
  })

export const eventCategorySchema = z.enum(['assembleia', 'panfletagem', 'formacao', 'ato', 'outro'])
export const eventStatusSchema = z.enum(['scheduled', 'cancelled'])

export const eventRecurrenceSchema = z.object({
  frequency: z.enum(['weekly', 'biweekly', 'monthly']),
  until: isoDateTimeSchema.optional(),
})

export const eventSchema = z
  .object({
    id: z.string(),
    title: z.string().min(3),
    description: z.string(),
    address: z.string(),
    city: z.string(),
    state: z.string().length(2),
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
    startsAt: isoDateTimeSchema,
    endsAt: isoDateTimeSchema.optional(),
    createdAt: isoDateTimeSchema,
    updatedAt: isoDateTimeSchema,
    capacity: z.number().int().positive(),
    rsvpCount: z.number().int().min(0),
    waitlistCount: z.number().int().min(0),
    publicToken: z.string().min(8),
    checkedIn: z.boolean(),
    hasRsvp: z.boolean(),
    hasWaitlist: z.boolean(),
    organizerId: z.string().optional(),
    category: eventCategorySchema,
    area: interestAreaSchema.optional(),
    imageUrl: z.string().url().optional(),
    timezone: z.string().min(1),
    recurrence: eventRecurrenceSchema.optional(),
    status: eventStatusSchema,
    checkInCode: z.string().min(4),
  })
  .refine((event) => !event.endsAt || Date.parse(event.endsAt) >= Date.parse(event.startsAt), {
    message: 'O encerramento deve ser posterior ao início',
    path: ['endsAt'],
  })
  .refine((event) => Date.parse(event.updatedAt) >= Date.parse(event.createdAt), {
    message: 'A atualização deve ser posterior à criação',
    path: ['updatedAt'],
  })

export const paginatedItemsSchema = <T extends z.ZodTypeAny>(item: T) =>
  z.object({ items: z.array(item), pagination: paginationMetaSchema })

export const reportReasonSchema = z.enum([
  'spam',
  'violence',
  'misinformation',
  'privacy',
  'other',
])
export const reportStatusSchema = z.enum(['open', 'resolved', 'dismissed'])

export const contentReportSchema = z.object({
  id: z.string(),
  targetType: z.enum(['post', 'comment']),
  targetId: z.string(),
  reporterId: z.string(),
  reason: reportReasonSchema,
  details: z.string().max(500).optional(),
  status: reportStatusSchema,
  createdAt: isoDateTimeSchema,
  resolvedAt: isoDateTimeSchema.optional(),
  resolvedBy: z.string().optional(),
})

export const auditEntrySchema = z.object({
  id: z.string(),
  actorId: z.string(),
  actorName: z.string(),
  action: z.string(),
  targetType: z.string(),
  targetId: z.string(),
  createdAt: isoDateTimeSchema,
  details: z.string().optional(),
})

export const eventAttendeeSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string().email().optional(),
  phone: z.string().optional(),
  source: z.enum(['member', 'public']),
  status: z.enum(['confirmed', 'cancelled']),
  registeredAt: isoDateTimeSchema,
  checkedInAt: isoDateTimeSchema.optional(),
})

export const notificationPreferencesSchema = z.object({
  pushEnabled: z.boolean(),
  updatedAt: isoDateTimeSchema,
})

export const memberProfileSchema = memberSummarySchema
  .extend({
    joinedAt: isoDateTimeSchema,
    contact: z.string().optional(),
    socialLinks: z
      .object({
        instagram: z.string().url().nullable().optional(),
        facebook: z.string().url().nullable().optional(),
        x: z.string().url().nullable().optional(),
        linkedin: z.string().url().nullable().optional(),
      })
      .optional(),
    interests: z.array(interestAreaSchema).optional(),
  })
  // Hierarquia: o servidor OMITE `mapPrecision` na visualização do militante
  // (perfil reduzido, sem dados de localização de terceiros).
  .extend({ mapPrecision: mapPrecisionSchema.optional() })

export const adminMetricsSchema = z.object({
  from: isoDateTimeSchema,
  to: isoDateTimeSchema,
  rsvpByDay: z.array(z.object({ date: z.string(), count: z.number().int().nonnegative() })),
  memberGrowth: z.array(z.object({ date: z.string(), count: z.number().int().nonnegative() })),
  postsByDay: z.array(z.object({ date: z.string(), count: z.number().int().nonnegative() })),
})

export const publicRsvpSchema = z.object({
  id: z.string(),
  eventId: z.string(),
  name: z.string().min(3, 'Informe seu nome'),
  email: z.string().email('E-mail inválido'),
  phone: z.string().optional(),
  createdAt: isoDateTimeSchema,
  consentGivenAt: isoDateTimeSchema,
  consentVersion: z.string().min(1),
})

export const geocodingResultSchema = z.object({
  label: z.string().min(1),
  lat: z.number().finite().min(-90).max(90),
  lng: z.number().finite().min(-180).max(180),
  // Componentes estruturados do endereço (opcionais — o provedor nem sempre
  // resolve bairro/cidade/UF para cidades do interior).
  district: z.string().min(1).optional(),
  city: z.string().min(1).optional(),
  state: z
    .string()
    .regex(/^[A-Z]{2}$/)
    .optional(),
})

export const geocodingResultListSchema = z.array(geocodingResultSchema)

/** E6 — resposta da geocodificação reversa (endereço textual). */
export const geocodeReverseSchema = z.object({ label: z.string().min(1) })

/** F5 — item da área de notificações (contrato `NotificationItem`). */
export const notificationItemSchema = z.object({
  id: z.string().min(1),
  type: z.enum([
    'comentario',
    'curtida',
    'evento_interesse',
    'evento_proximidade',
    'chat',
    'interacao',
  ]),
  payload: z.record(z.string(), z.unknown()),
  url: z.string(),
  readAt: isoDateTimeSchema.optional(),
  createdAt: isoDateTimeSchema,
})

export const notificationsPageSchema = z.object({
  items: z.array(notificationItemSchema),
  unreadCount: z.number().int().min(0),
  pagination: paginationMetaSchema,
})

export const rsvpSchema = z.object({
  id: z.string().min(1),
  eventId: z.string().min(1),
  memberId: z.string().min(1),
  status: z.enum(['confirmed', 'cancelled']),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
  cancelledAt: isoDateTimeSchema.optional(),
  checkedInAt: isoDateTimeSchema.optional(),
})

export const engagementEventSchema = z.object({
  id: z.string(),
  memberId: z.string(),
  type: engagementEventTypeSchema,
  occurredAt: isoDateTimeSchema,
  quantity: z.number().int().positive().optional(),
  referenceId: z.string().optional(),
})

export const sessionSchema = z.object({
  token: z.string().min(1),
  member: memberSchema,
})

export const loginSchema = z.object({
  email: z.string().email('Informe um e-mail válido'),
  password: z.string().min(6, 'A senha precisa de ao menos 6 caracteres'),
})

export const onboardingSchema = z.object({
  name: z.string().min(3, 'Informe o nome completo'),
  avatarUrl: z.string().url('Informe uma URL válida').optional(),
  bio: z.string().max(280, 'Máximo de 280 caracteres').optional(),
  city: z.string().min(2, 'Informe a cidade'),
  state: z.string().length(2, 'Use a sigla da UF (ex.: SP)'),
  addressLabel: z.string().optional(),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  mapPrecision: mapPrecisionSchema,
  socialLinks: z
    .object({
      instagram: z.string().url('Informe uma URL válida').optional(),
      facebook: z.string().url('Informe uma URL válida').optional(),
      x: z.string().url('Informe uma URL válida').optional(),
      linkedin: z.string().url('Informe uma URL válida').optional(),
    })
    .optional(),
  interests: z.array(interestAreaSchema).max(8).optional(),
})

export const publicRsvpFormSchema = z.object({
  name: z.string().min(3, 'Informe seu nome'),
  email: z.string().email('E-mail inválido'),
  phone: z.string().optional(),
  consent: z
    .boolean({
      error: 'É necessário aceitar a política de privacidade',
    })
    .refine((value) => value, {
      message: 'É necessário aceitar a política de privacidade',
    }),
})

// ---------------------------------------------------------------------------
// Formulários de autenticação (P1-07)
// ---------------------------------------------------------------------------

export const registerSchema = z
  .object({
    name: z.string().min(3, 'Informe o nome completo'),
    email: z.string().email('Informe um e-mail válido'),
    password: z.string().min(8, 'A senha precisa de ao menos 8 caracteres'),
    confirmPassword: z.string(),
    consent: z
      .boolean({ error: 'É necessário aceitar a política de privacidade' })
      .refine((value) => value, {
        message: 'É necessário aceitar a política de privacidade',
      }),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'As senhas não conferem',
    path: ['confirmPassword'],
  })

export const forgotPasswordSchema = z.object({
  email: z.string().email('Informe um e-mail válido'),
})

export const resetPasswordSchema = z
  .object({
    token: z.string().min(10, 'Token inválido'),
    password: z.string().min(8, 'A senha precisa de ao menos 8 caracteres'),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'As senhas não conferem',
    path: ['confirmPassword'],
  })

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Informe a senha atual'),
    password: z.string().min(8, 'A senha precisa de ao menos 8 caracteres'),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'As senhas não conferem',
    path: ['confirmPassword'],
  })

// ---------------------------------------------------------------------------
// Formulários de conteúdo (feed, eventos e moderação)
// ---------------------------------------------------------------------------

export const editPostSchema = z.object({
  content: z.string().max(1000),
  imageUrls: z.array(z.string().url()).max(4).optional(),
})

export const reportSchema = z.object({
  reason: reportReasonSchema,
  details: z.string().max(500).optional(),
})

export const eventFormSchema = z
  .object({
    title: z.string().min(3, 'Informe o título do evento'),
    description: z.string().min(10, 'Descreva o evento'),
    address: z.string().min(3, 'Informe o endereço'),
    city: z.string().min(2, 'Informe a cidade'),
    state: z.string().length(2, 'Use a sigla da UF (ex.: SP)'),
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
    startsAt: isoDateTimeSchema,
    endsAt: isoDateTimeSchema.optional(),
    capacity: z.number().int().positive(),
    category: eventCategorySchema,
    timezone: z.string().min(1),
    imageUrl: z.string().url().optional(),
    recurrence: eventRecurrenceSchema.optional(),
    area: interestAreaSchema.optional(),
  })
  .refine((data) => !data.endsAt || Date.parse(data.endsAt) >= Date.parse(data.startsAt), {
    message: 'O encerramento deve ser posterior ao início',
    path: ['endsAt'],
  })

export const avatarSchema = z.object({
  avatarUrl: z.string().url('Informe uma URL válida').optional(),
})

export const memberRoleUpdateSchema = z.object({
  role: memberRoleSchema,
})

export type MemberSchema = z.infer<typeof memberSchema>
export type PostSchema = z.infer<typeof postSchema>
export type EventSchema = z.infer<typeof eventSchema>
export type LoginSchema = z.infer<typeof loginSchema>
export type OnboardingSchema = z.infer<typeof onboardingSchema>
export type PublicRsvpFormSchema = z.infer<typeof publicRsvpFormSchema>
export type RegisterSchema = z.infer<typeof registerSchema>
export type ForgotPasswordSchema = z.infer<typeof forgotPasswordSchema>
export type ResetPasswordSchema = z.infer<typeof resetPasswordSchema>
export type ChangePasswordSchema = z.infer<typeof changePasswordSchema>
export type EditPostSchema = z.infer<typeof editPostSchema>
export type ReportSchema = z.infer<typeof reportSchema>
export type EventFormSchema = z.infer<typeof eventFormSchema>
