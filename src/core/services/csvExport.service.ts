/** Exportação de dados tabulares para CSV (RFC 4180). */

export interface CsvColumn<T> {
  header: string
  value: (row: T) => string | number | boolean | undefined | null
}

function escapeCell(value: string | number | boolean | undefined | null): string {
  if (value === undefined || value === null) return ''
  const text = String(value)
  if (/[",;\n\r]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`
  }
  return text
}

/**
 * Gera o conteúdo CSV a partir das linhas e colunas informadas.
 * O separador é `;` (padrão do Excel em pt-BR) e o BOM UTF-8 é adicionado
 * pelo chamador ao baixar o arquivo.
 */
export function buildCsv<T>(rows: T[], columns: Array<CsvColumn<T>>): string {
  const header = columns.map((column) => escapeCell(column.header)).join(';')
  const body = rows.map((row) =>
    columns.map((column) => escapeCell(column.value(row))).join(';'),
  )
  return [header, ...body].join('\r\n')
}

/** Dispara o download de um arquivo texto no navegador. */
export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  if (typeof document === 'undefined') return
  const blob = new Blob([content], { type: `${mimeType};charset=utf-8` })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.rel = 'noopener'
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

/** Baixa um CSV (com BOM UTF-8 para o Excel reconhecer os acentos). */
export function downloadCsv(filename: string, content: string): void {
  downloadTextFile(filename, `\uFEFF${content}`, 'text/csv')
}
