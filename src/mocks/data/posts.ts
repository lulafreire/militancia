import type { Post } from '@/core/types/domain'

function hoursAgo(hours: number): string {
  return new Date(Date.now() - hours * 60 * 60 * 1000).toISOString()
}

// Publicações de exemplo do feed (12).
// `status` e `reportsCount` refletem o estado de moderação de cada publicação.
export type PostSeed = Post

export const postsSeed: PostSeed[] = [
  {
    id: 'p1',
    authorId: 'm1',
    content:
      'Hoje o comitê de SP fechou mais uma rodada de formação política. 40 companheiros presentes, energia renovada!',
    likes: 34,
    likedByMe: false,
    comments: [
      {
        id: 'c1',
        authorId: 'm2',
        content: 'Foi lindo demais! Já quero a próxima.',
        createdAt: hoursAgo(30),
      },
      {
        id: 'c2',
        authorId: 'm13',
        content: 'Parabéns pela organização, Ana!',
        createdAt: hoursAgo(28),
      },
    ],
    createdAt: hoursAgo(32),
    updatedAt: hoursAgo(32),
    status: 'published',
    reportsCount: 0,
  },
  {
    id: 'p2',
    authorId: 'm3',
    content: 'Ato no Rio pela saúde pública reuniu mais de mil pessoas. A luta não para! ✊',
    likes: 52,
    likedByMe: false,
    comments: [],
    createdAt: hoursAgo(26),
    updatedAt: hoursAgo(26),
    status: 'published',
    reportsCount: 0,
  },
  {
    id: 'p3',
    authorId: 'm7',
    content:
      'Roda de conversa sobre direitos das mulheres em Salvador: quinta-feira, 19h, no centro cultural. Todos são bem-vindos.',
    likes: 21,
    likedByMe: false,
    comments: [
      {
        id: 'c3',
        authorId: 'm8',
        content: 'Vou estar lá!',
        createdAt: hoursAgo(20),
      },
    ],
    createdAt: hoursAgo(22),
    updatedAt: hoursAgo(22),
    status: 'published',
    reportsCount: 0,
  },
  {
    id: 'p4',
    authorId: 'm9',
    content:
      'Recife: mutirão de comunicação popular no fim de semana. Precisamos de fotógrafos e redatores voluntários.',
    likes: 18,
    likedByMe: false,
    comments: [],
    createdAt: hoursAgo(20),
    updatedAt: hoursAgo(20),
    status: 'published',
    reportsCount: 0,
  },
  {
    id: 'p5',
    authorId: 'm13',
    content:
      'Curitiba aprovou o projeto que amplia o conselho de saúde! Uma vitória da participação popular.',
    likes: 40,
    likedByMe: false,
    comments: [],
    createdAt: hoursAgo(16),
    updatedAt: hoursAgo(16),
    status: 'published',
    reportsCount: 0,
  },
  {
    id: 'p6',
    authorId: 'm15',
    content:
      'Porto Alegre: seminário sobre o SUS na próxima semana. Inscrições abertas para militantes de todo o estado.',
    likes: 27,
    likedByMe: false,
    comments: [],
    createdAt: hoursAgo(13),
    updatedAt: hoursAgo(13),
    status: 'published',
    reportsCount: 0,
  },
  {
    id: 'p7',
    authorId: 'm5',
    content:
      'Transparência e organização: o painel de mobilização agora mostra o ranking de engajamento em tempo real.',
    likes: 15,
    likedByMe: false,
    comments: [
      {
        id: 'c4',
        authorId: 'm15',
        content: 'Excelente iniciativa!',
        createdAt: hoursAgo(10),
      },
    ],
    createdAt: hoursAgo(11),
    updatedAt: hoursAgo(11),
    status: 'published',
    reportsCount: 0,
  },
  {
    id: 'p8',
    authorId: 'm18',
    content: 'Brasília: hoje foi dia de articulação com parlamentares pela pauta da educação.',
    likes: 9,
    likedByMe: false,
    comments: [],
    createdAt: hoursAgo(8),
    updatedAt: hoursAgo(8),
    status: 'published',
    reportsCount: 0,
  },
  {
    id: 'p9',
    authorId: 'm20',
    content:
      'Belém: encontro das juventudes ribeirinhas na orla. Cultura e política caminham juntas.',
    likes: 31,
    likedByMe: false,
    comments: [],
    createdAt: hoursAgo(6),
    updatedAt: hoursAgo(6),
    status: 'published',
    reportsCount: 0,
  },
  {
    id: 'p10',
    authorId: 'm12',
    content: 'Fortaleza: assembleia dos trabalhadores da educação aprovou estado de mobilização.',
    likes: 12,
    likedByMe: false,
    comments: [],
    createdAt: hoursAgo(4),
    updatedAt: hoursAgo(4),
    status: 'published',
    reportsCount: 0,
  },
  {
    id: 'p11',
    authorId: 'm2',
    content:
      'A horta comunitária da zona sul produziu sua primeira colheita. Agroecologia é política!',
    likes: 23,
    likedByMe: false,
    comments: [],
    createdAt: hoursAgo(2),
    updatedAt: hoursAgo(2),
    status: 'published',
    reportsCount: 0,
  },
  {
    id: 'p12',
    authorId: 'm17',
    content:
      'Amanhã tem plenária de formação em Brasília. Quem vai? Comente aqui para organizarmos caronas.',
    likes: 7,
    likedByMe: false,
    comments: [],
    createdAt: hoursAgo(1),
    updatedAt: hoursAgo(1),
    status: 'published',
    reportsCount: 0,
  },
]
