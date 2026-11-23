import { z } from 'zod'

// Schemas de validação (fonte de verdade dos contratos de dados).
// Usados em formulários, respostas de API e nos testes.

export const memberRoleSchema = z.enum(['militante', 'coordenador', 'admin'])
export const mapPrecisionSchema = z.enum(['exact', 'approx', 'district'])
export const engagementEventTypeSchema = z.enum([
  'check-in',
  'rsvp',
  'post',
  'interaction',
  'no-show',
])

export const memberSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(3, 'Informe o nome completo'),
  email: z.string().email('E-mail inválido'),
  role: memberRoleSchema,
  city: z.string().min(2),
  state: z.string().length(2, 'Use a sigla da UF (ex.: SP)'),
  avatarUrl: z.string().url().optional(),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  mapPrecision: mapPrecisionSchema,
  engagementPoints: z.number().int().min(0),
  bio: z.string().max(280).optional(),
  joinedAt: z.string(),
  onboardingCompleted: z.boolean(),
})

export const postCommentSchema = z.object({
  id: z.string(),
  authorId: z.string(),
  content: z.string().min(1).max(500),
  createdAt: z.string(),
})

export const postSchema = z
  .object({
    id: z.string(),
    authorId: z.string(),
    content: z.string().max(1000),
    imageUrls: z.array(z.string().url()).max(4).optional(),
    likes: z.number().int().min(0),
    likedByMe: z.boolean(),
    comments: z.array(postCommentSchema),
    createdAt: z.string(),
  })
  .refine((post) => post.content.trim().length > 0 || (post.imageUrls?.length ?? 0) > 0, {
    message: 'A publicação precisa de texto ou foto',
    path: ['content'],
  })

export const eventSchema = z.object({
  id: z.string(),
  title: z.string().min(3),
  description: z.string(),
  address: z.string(),
  city: z.string(),
  state: z.string().length(2),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  startsAt: z.string(),
  endsAt: z.string().optional(),
  capacity: z.number().int().positive(),
  rsvpCount: z.number().int().min(0),
  publicToken: z.string().min(8),
  checkedIn: z.boolean(),
  hasRsvp: z.boolean(),
})

export const publicRsvpSchema = z.object({
  id: z.string(),
  eventId: z.string(),
  name: z.string().min(3, 'Informe seu nome'),
  email: z.string().email('E-mail inválido'),
  phone: z.string().optional(),
  createdAt: z.string(),
  consentGivenAt: z.string(),
  consentVersion: z.string().min(1),
})

export const engagementEventSchema = z.object({
  id: z.string(),
  memberId: z.string(),
  type: engagementEventTypeSchema,
  occurredAt: z.string(),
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
})

export const publicRsvpFormSchema = z.object({
  name: z.string().min(3, 'Informe seu nome'),
  email: z.string().email('E-mail inválido'),
  phone: z.string().optional(),
  consent: z
    .boolean({
      required_error: 'É necessário aceitar a política de privacidade',
      invalid_type_error: 'É necessário aceitar a política de privacidade',
    })
    .refine((value) => value, {
      message: 'É necessário aceitar a política de privacidade',
    }),
})

export type MemberSchema = z.infer<typeof memberSchema>
export type PostSchema = z.infer<typeof postSchema>
export type EventSchema = z.infer<typeof eventSchema>
export type LoginSchema = z.infer<typeof loginSchema>
export type OnboardingSchema = z.infer<typeof onboardingSchema>
export type PublicRsvpFormSchema = z.infer<typeof publicRsvpFormSchema>
