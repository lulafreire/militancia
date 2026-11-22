import type { Post } from '@/core/types/domain'

function hoursAgo(hours: number): string {
  return new Date(Date.now() - hours * 60 * 60 * 1000).toISOString()
}

// Publicações de exemplo do feed (12).
export const postsSeed: Post[] = [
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
  },
  {
    id: 'p2',
    authorId: 'm3',
    content: 'Ato no Rio pela saúde pública reuniu mais de mil pessoas. A luta não para! ✊',
    likes: 52,
    likedByMe: false,
    comments: [],
    createdAt: hoursAgo(26),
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
  },
  {
    id: 'p8',
    authorId: 'm18',
    content: 'Brasília: hoje foi dia de articulação com parlamentares pela pauta da educação.',
    likes: 9,
    likedByMe: false,
    comments: [],
    createdAt: hoursAgo(8),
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
  },
  {
    id: 'p10',
    authorId: 'm12',
    content: 'Fortaleza: assembleia dos trabalhadores da educação aprovou estado de mobilização.',
    likes: 12,
    likedByMe: false,
    comments: [],
    createdAt: hoursAgo(4),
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
  },
]
