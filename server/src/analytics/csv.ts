/**
 * RFC 4180 CSV built on the server. Text cells are always quoted, and text that a spreadsheet
 * could run as a formula (leading = + - @, tab, or carriage return) is prefixed with an apostrophe.
 */
export type ColumnType = 'text' | 'count' | 'money' | 'seconds'
export type ReportColumn = { key: string; label: string; type: ColumnType }
export type ReportRow = Record<string, string | number | null>

const FORMULA_START = /^[=+\-@\t\r]/
const MONEY = /^\d{1,16}\.\d{2}$/

export function csvText(value: string): string {
  const safe = FORMULA_START.test(value) ? `'${value}` : value
  return `"${safe.replace(/"/g, '""')}"`
}

export function csvCell(value: string | number | null, type: ColumnType): string {
  if (value === null) return ''
  if (type === 'count' || type === 'seconds') {
    return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? String(value) : ''
  }
  if (type === 'money') return typeof value === 'string' && MONEY.test(value) ? value : ''
  return csvText(String(value))
}

export function toCsv(columns: readonly ReportColumn[], rows: readonly ReportRow[]): string {
  const lines = [columns.map((column) => csvText(column.label)).join(',')]
  for (const row of rows) lines.push(columns.map((column) => csvCell(row[column.key] ?? null, column.type)).join(','))
  return `${lines.join('\r\n')}\r\n`
}
