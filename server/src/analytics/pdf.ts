import type { ColumnType, ReportColumn, ReportRow } from './csv.ts'

/**
 * Minimal PDF 1.4 writer for report tables. It renders the same bounded report DTO as the CSV export:
 * no figure is recalculated here, values are only formatted. Text is real (selectable, searchable) text
 * in the standard Helvetica fonts with WinAnsi encoding; characters outside that set print as '?'.
 * The document is not a tagged PDF.
 */

export type PdfReport = {
  title: string
  /** Context lines under the title: period, scope, generation time. */
  lines: string[]
  columns: readonly ReportColumn[]
  rows: readonly ReportRow[]
  truncated: boolean
}

const PAGE_WIDTH = 842
const PAGE_HEIGHT = 595
const MARGIN = 36
const TABLE_WIDTH = PAGE_WIDTH - MARGIN * 2
const BODY_SIZE = 8
const ROW_HEIGHT = 13
const HEADER_LINE = 10
const CELL_PADDING = 4

// Advance widths (1/1000 em) for WinAnsi codes 32–126, from the standard Helvetica AFM files.
const REGULAR = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556,
  556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778,
  667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556,
  556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
]
const BOLD = [
  278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556,
  556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778,
  667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611,
  611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584,
]

const WIN_ANSI_EXTRA: Record<number, number> = {
  0x20ac: 0x80,
  0x2026: 0x85,
  0x2018: 0x91,
  0x2019: 0x92,
  0x201c: 0x93,
  0x201d: 0x94,
  0x2013: 0x96,
  0x2014: 0x97,
}

/** Unicode text to WinAnsi byte codes. Unsupported characters become '?', control characters a space. */
export function winAnsi(text: string): number[] {
  const codes: number[] = []
  for (const char of text) {
    const point = char.codePointAt(0) as number
    if (point < 32 || point === 127) codes.push(32)
    else if (point < 127 || (point >= 160 && point <= 255)) codes.push(point)
    else codes.push(WIN_ANSI_EXTRA[point] ?? 63)
  }
  return codes
}

function width(codes: readonly number[], size: number, bold: boolean): number {
  const table = bold ? BOLD : REGULAR
  let total = 0
  for (const code of codes) total += code >= 32 && code <= 126 ? table[code - 32] : 600
  return (total * size) / 1000
}

/** A PDF literal string. Delimiters are escaped and every byte above 126 is an octal escape, so the file stays ASCII. */
export function pdfString(codes: readonly number[]): string {
  let out = '('
  for (const code of codes) {
    if (code === 0x28 || code === 0x29 || code === 0x5c) out += `\\${String.fromCharCode(code)}`
    else if (code > 126) out += `\\${code.toString(8).padStart(3, '0')}`
    else out += String.fromCharCode(code)
  }
  return `${out})`
}

/** Codes for `text`, shortened with an ellipsis when wider than `maxWidth`. */
export function fit(text: string, maxWidth: number, size: number, bold: boolean): number[] {
  const codes = winAnsi(text)
  if (width(codes, size, bold) <= maxWidth) return codes
  const ellipsis = [0x85]
  const kept = [...codes]
  while (kept.length > 0 && width([...kept, ...ellipsis], size, bold) > maxWidth) kept.pop()
  return [...kept, ...ellipsis]
}

/** Header labels wrap by word onto at most `maxLines` lines; the last line is shortened if needed. */
function wrap(text: string, maxWidth: number, size: number, maxLines: number): number[][] {
  const lines: string[] = []
  let current = ''
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const candidate = current ? `${current} ${word}` : word
    if (width(winAnsi(candidate), size, true) <= maxWidth || !current) current = candidate
    else {
      lines.push(current)
      current = word
    }
  }
  if (current) lines.push(current)
  const kept = lines.length <= maxLines ? lines : [...lines.slice(0, maxLines - 1), lines.slice(maxLines - 1).join(' ')]
  return kept.map((label) => fit(label, maxWidth, size, true))
}

const grouped = (digits: string) => digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',')

/** Display text for one cell. Money stays a decimal string: it is regrouped, never converted to a float. */
export function formatCell(value: string | number | null | undefined, type: ColumnType, currency?: unknown): string {
  if (value === null || value === undefined || value === '') return '—'
  if (type === 'count') return typeof value === 'number' && Number.isSafeInteger(value) ? grouped(String(value)) : '—'
  if (type === 'money') {
    const match = typeof value === 'string' ? /^(\d{1,16})\.(\d{2})$/.exec(value) : null
    if (!match) return '—'
    const amount = `${grouped(match[1])}.${match[2]}`
    return typeof currency === 'string' && /^[A-Z]{3}$/.test(currency) ? `${currency} ${amount}` : amount
  }
  if (type === 'seconds') {
    if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) return '—'
    if (value < 60) return 'Under 1 minute'
    const minutes = Math.round(value / 60)
    const parts = [
      Math.floor(minutes / 1440) ? `${Math.floor(minutes / 1440)} d` : '',
      Math.floor((minutes % 1440) / 60) ? `${Math.floor((minutes % 1440) / 60)} h` : '',
      minutes % 60 ? `${minutes % 60} min` : '',
    ]
    return parts.filter(Boolean).join(' ')
  }
  return String(value)
}

function columnWidths(columns: readonly ReportColumn[]): number[] {
  const weights = columns.map((column) => (column.type === 'text' ? 2 : 1))
  const total = weights.reduce((sum, weight) => sum + weight, 0) || 1
  return weights.map((weight) => (TABLE_WIDTH * weight) / total)
}

function text(x: number, y: number, codes: readonly number[], size: number, bold: boolean): string {
  return `BT /${bold ? 'F2' : 'F1'} ${size} Tf 1 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)} Tm ${pdfString(codes)} Tj ET`
}

function line(y: number, weight: number, gray: number): string {
  return `${gray} G ${weight} w ${MARGIN} ${y.toFixed(2)} m ${PAGE_WIDTH - MARGIN} ${y.toFixed(2)} l S`
}

export function renderReportPdf(report: PdfReport): Buffer {
  const widths = columnWidths(report.columns)
  const headers = report.columns.map((column, index) => wrap(column.label, widths[index] - CELL_PADDING * 2, BODY_SIZE, 3))
  const headerLines = Math.max(1, ...headers.map((lines) => lines.length))
  const pages: string[][] = []
  let ops: string[] = []
  let y = 0

  const tableHeader = () => {
    let x = MARGIN
    report.columns.forEach((column, index) => {
      headers[index].forEach((codes, lineIndex) => {
        const lineY = y - BODY_SIZE - lineIndex * HEADER_LINE
        const cellX = column.type === 'text' ? x + CELL_PADDING : x + widths[index] - CELL_PADDING - width(codes, BODY_SIZE, true)
        ops.push(text(cellX, lineY, codes, BODY_SIZE, true))
      })
      x += widths[index]
    })
    y -= headerLines * HEADER_LINE + 4
    ops.push(line(y, 0.75, 0))
    y -= 2
  }

  const newPage = (first: boolean) => {
    if (!first) pages.push(ops)
    ops = []
    y = PAGE_HEIGHT - MARGIN
    ops.push(text(MARGIN, y - 14, fit(report.title, TABLE_WIDTH, 14, true), 14, true))
    y -= 22
    for (const context of report.lines) {
      ops.push(text(MARGIN, y - 9, fit(context, TABLE_WIDTH, 9, false), 9, false))
      y -= 12
    }
    y -= 8
    if (report.columns.length > 0) tableHeader()
  }

  newPage(true)
  if (report.columns.length === 0 || report.rows.length === 0) {
    ops.push(text(MARGIN, y - 12, winAnsi('No rows for this report in the selected scope.'), 10, false))
  }
  for (const row of report.rows) {
    if (y - ROW_HEIGHT < MARGIN + 24) newPage(false)
    let x = MARGIN
    const baseline = y - ROW_HEIGHT + 4
    report.columns.forEach((column, index) => {
      const codes = fit(formatCell(row[column.key], column.type, row.currency), widths[index] - CELL_PADDING * 2, BODY_SIZE, false)
      const cellX = column.type === 'text' ? x + CELL_PADDING : x + widths[index] - CELL_PADDING - width(codes, BODY_SIZE, false)
      ops.push(text(cellX, baseline, codes, BODY_SIZE, false))
      x += widths[index]
    })
    y -= ROW_HEIGHT
    ops.push(line(y, 0.25, 0.8))
  }
  if (report.truncated) {
    if (y - 20 < MARGIN + 24) newPage(false)
    ops.push(text(MARGIN, y - 14, winAnsi(`Only the first ${report.rows.length} rows are included. Narrow the scope to see the rest.`), 9, false))
  }
  pages.push(ops)

  // Objects: 1 catalog, 2 page tree, 3–4 fonts, 5 info, then a page and its content stream per page.
  const objects: string[] = []
  const pageIds = pages.map((_, index) => 6 + index * 2)
  objects[1] = `<< /Type /Catalog /Pages 2 0 R /Lang (en) >>`
  objects[2] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>`
  objects[3] = `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>`
  objects[4] = `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>`
  objects[5] = `<< /Title ${pdfString(winAnsi(report.title))} /Producer (Super Science and Tech analytics) >>`
  pages.forEach((pageOps, index) => {
    const footer = text(MARGIN, MARGIN - 12, winAnsi(`Page ${index + 1} of ${pages.length}`), 8, false)
    const content = [...pageOps, footer].join('\n')
    objects[pageIds[index]] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] ` +
      `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${pageIds[index] + 1} 0 R >>`
    objects[pageIds[index] + 1] = `<< /Length ${content.length} >>\nstream\n${content}\nendstream`
  })

  let out = '%PDF-1.4\n'
  const offsets: number[] = []
  for (let id = 1; id < objects.length; id += 1) {
    offsets[id] = out.length
    out += `${id} 0 obj\n${objects[id]}\nendobj\n`
  }
  const xref = out.length
  out += `xref\n0 ${objects.length}\n0000000000 65535 f \n`
  for (let id = 1; id < objects.length; id += 1) out += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`
  out += `trailer\n<< /Size ${objects.length} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return Buffer.from(out, 'latin1')
}
