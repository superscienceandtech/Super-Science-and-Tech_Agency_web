import type { ReportColumn, ReportRow } from './csv.ts'
import type { RangeView } from './dateRange.ts'
import { renderReportPdf } from './pdf.ts'
import type { ScopeView } from './scope.ts'
import type { ReportKey } from './validation.ts'

/** Version of the report JSON contract (report endpoint, stored runs, BI consumers). */
export const REPORT_SCHEMA_VERSION = 1

export type ExportFormat = 'csv' | 'pdf'

export type ReportDocument = {
  key: ReportKey
  title: string
  columns: ReportColumn[]
  rows: ReportRow[]
  truncated: boolean
  range: RangeView
  scope: ScopeView
  generatedAt: string
}

/** Built only from validated values (report key enum, YYYY-MM-DD days), so it is always header-safe. */
export function exportFilename(key: ReportKey, range: Pick<RangeView, 'from' | 'to'>, format: ExportFormat): string {
  return `sst-${key}-report-${range.from}-to-${range.to}.${format}`
}

function scopeLine(scope: ScopeView): string {
  if (scope.kind === 'UNASSIGNED') return 'Scope: unassigned CRM intake'
  if (scope.kind === 'ALL') return 'Scope: all organizations you are authorized for'
  return `Scope: ${scope.organization?.name ?? 'organization'}`
}

export function reportPdf(document: ReportDocument): Buffer {
  const generated = document.generatedAt.replace('T', ' ').slice(0, 16)
  return renderReportPdf({
    title: document.title,
    lines: [
      `Period: ${document.range.from} to ${document.range.to} (${document.range.timezone})`,
      scopeLine(document.scope),
      `Generated: ${generated} UTC`,
    ],
    columns: document.columns,
    rows: document.rows,
    truncated: document.truncated,
  })
}
