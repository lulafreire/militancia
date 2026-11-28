import { describe, expect, it, vi } from 'vitest'
import { buildCsv, downloadCsv, downloadTextFile } from './csvExport.service'

describe('csvExport.service', () => {
  it('gera cabeçalho e linhas separadas por ponto e vírgula', () => {
    const csv = buildCsv(
      [
        { nome: 'Ana Souza', pontos: 42 },
        { nome: 'Bruno Lima', pontos: 10 },
      ],
      [
        { header: 'Nome', value: (row) => row.nome },
        { header: 'Pontos', value: (row) => row.pontos },
      ],
    )

    expect(csv).toBe('Nome;Pontos\r\nAna Souza;42\r\nBruno Lima;10')
  })

  it('usa CRLF como separador de linhas', () => {
    const csv = buildCsv([{ a: 1 }], [{ header: 'A', value: (row) => row.a }])

    expect(csv.split('\r\n')).toHaveLength(2)
  })

  it('escapa aspas, separadores e quebras de linha', () => {
    const csv = buildCsv(
      [{ texto: 'Souza; Ana "Ana"\nsegunda linha' }],
      [{ header: 'Texto', value: (row) => row.texto }],
    )

    expect(csv).toContain('"Souza; Ana ""Ana""\nsegunda linha"')
  })

  it('escapa o cabeçalho quando necessário', () => {
    const csv = buildCsv([], [{ header: 'Nome; completo', value: () => '' }])

    expect(csv).toBe('"Nome; completo"')
  })

  it('converte valores nulos e indefinidos em células vazias', () => {
    const csv = buildCsv(
      [{ a: null, b: undefined, c: false }],
      [
        { header: 'A', value: (row) => row.a },
        { header: 'B', value: (row) => row.b },
        { header: 'C', value: (row) => row.c },
      ],
    )

    expect(csv).toBe('A;B;C\r\n;;false')
  })

  it('gera apenas o cabeçalho quando não há linhas', () => {
    expect(buildCsv([], [{ header: 'Nome', value: () => '' }])).toBe('Nome')
  })

  it('dispara o download de um arquivo texto', () => {
    const createObjectURL = vi.fn(() => 'blob:mock')
    const revokeObjectURL = vi.fn()
    vi.stubGlobal('URL', { ...URL, createObjectURL, revokeObjectURL })
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)

    downloadTextFile('lista.txt', 'conteúdo', 'text/plain')

    expect(createObjectURL).toHaveBeenCalledTimes(1)
    expect(click).toHaveBeenCalledTimes(1)
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:mock')
    expect(document.querySelector('a[download="lista.txt"]')).toBeNull()

    click.mockRestore()
    vi.unstubAllGlobals()
  })

  it('prefixa o CSV com BOM UTF-8 para o Excel', async () => {
    const holder: { blob: Blob | null } = { blob: null }
    const createObjectURL = vi.fn((blob: Blob) => {
      holder.blob = blob
      return 'blob:mock'
    })
    const revokeObjectURL = vi.fn()
    vi.stubGlobal('URL', { ...URL, createObjectURL, revokeObjectURL })
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)

    downloadCsv('inscritos.csv', 'Nome;Ponto')

    expect(holder.blob).not.toBeNull()
    expect(holder.blob?.type).toBe('text/csv;charset=utf-8')
    // BOM (3 bytes) + "Nome;Ponto" (10 bytes).
    expect(holder.blob?.size).toBe(13)

    click.mockRestore()
    vi.unstubAllGlobals()
  })
})
