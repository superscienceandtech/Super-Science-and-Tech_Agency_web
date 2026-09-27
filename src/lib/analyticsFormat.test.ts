import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  barPercent,
  bucketLabel,
  countEntries,
  customRangeProblem,
  formatAmounts,
  formatDuration,
  formatRate,
  latestCalendarDay,
  rangeLabel,
  rangeParams,
  rateDetail,
  countLabel,
  readRange,
  seriesTotal,
  utcToday,
} from './analyticsFormat.ts'

test('range selection is read from the URL and falls back to the default', () => {
  assert.deepEqual(readRange(new URLSearchParams('')), { preset: 'LAST_30_DAYS' })
  assert.deepEqual(readRange(new URLSearchParams('preset=THIS_YEAR&from=2020-01-01')), { preset: 'THIS_YEAR' })
  assert.deepEqual(readRange(new URLSearchParams('preset=FOREVER')), { preset: 'LAST_30_DAYS' })
  assert.deepEqual(readRange(new URLSearchParams('preset=CUSTOM&from=2025-03-01&to=2025-03-31')), {
    preset: 'CUSTOM',
    from: '2025-03-01',
    to: '2025-03-31',
  })
})

test('from and to are only sent with CUSTOM', () => {
  assert.deepEqual(rangeParams({ preset: 'LAST_7_DAYS', from: '2025-01-01', to: '2025-01-02' }), { preset: 'LAST_7_DAYS' })
  assert.deepEqual(rangeParams({ preset: 'CUSTOM', from: '2025-01-01', to: '' }), {
    preset: 'CUSTOM',
    from: '2025-01-01',
    to: undefined,
  })
})

test('custom range form gives early feedback matching the server rules', () => {
  const today = '2026-05-15'
  assert.equal(customRangeProblem('', '2026-05-01', today), 'Choose both a start and an end date.')
  assert.equal(customRangeProblem('2026-02-30', '2026-03-01', today), 'Enter real calendar dates.')
  assert.equal(customRangeProblem('2026-05-10', '2026-05-01', today), 'The start date must be on or before the end date.')
  assert.equal(customRangeProblem('1999-12-31', '2000-01-05', today), 'The start date cannot be before 1 Jan 2000.')
  assert.equal(customRangeProblem('2026-05-01', '2026-05-16', today), 'The end date cannot be in the future.')
  assert.equal(customRangeProblem('2024-01-01', '2025-01-01', today), 'A range can cover at most 366 days.')
  assert.equal(customRangeProblem('2024-01-01', '2024-12-31', today), null)
  assert.equal(customRangeProblem('2026-05-15', '2026-05-15', today), null)
  assert.equal(utcToday(new Date('2026-05-15T23:30:00-05:00')), '2026-05-16', 'today is the UTC day')
})

test('the browser pre-check only refuses days that are in the future in every timezone', () => {
  assert.equal(latestCalendarDay(new Date('2026-05-15T09:00:00Z')), '2026-05-15')
  assert.equal(latestCalendarDay(new Date('2026-05-15T10:00:00Z')), '2026-05-16', 'Kiribati (UTC+14) is already on the 16th')
  assert.equal(customRangeProblem('2026-05-16', '2026-05-16', latestCalendarDay(new Date('2026-05-15T10:00:00Z'))), null)
  assert.equal(
    customRangeProblem('2026-05-17', '2026-05-17', latestCalendarDay(new Date('2026-05-15T10:00:00Z'))),
    'The end date cannot be in the future.',
  )
})

test('range labels name the timezone the server resolved the days in', () => {
  assert.equal(rangeLabel({ from: '2025-03-01', to: '2025-03-31', timezone: 'Asia/Dhaka' }), '1 Mar 2025 to 31 Mar 2025 (Asia/Dhaka)')
  assert.equal(rangeLabel({ from: '2025-03-01', to: '2025-03-01', timezone: 'UTC' }), '1 Mar 2025 (UTC)')
  assert.equal(formatDuration(null, 'No completed stays'), 'No completed stays')
})

test('rates, durations, and amounts are formatted without inventing values', () => {
  assert.equal(formatRate({ numerator: 1, denominator: 2, percent: 50 }), '50.0%')
  assert.equal(formatRate({ numerator: 2, denominator: 3, percent: 66.7 }), '66.7%')
  assert.equal(formatRate({ numerator: 0, denominator: 0, percent: null }), 'Not applicable')
  assert.equal(rateDetail({ numerator: 2, denominator: 5, percent: 40 }, 'milestones completed', 'No milestones'), '2 of 5 milestones completed')
  assert.equal(rateDetail({ numerator: 0, denominator: 0, percent: null }, 'decided leads won', 'No decided leads'), 'No decided leads')
  assert.equal(countLabel(1, 'project'), '1 project')
  assert.equal(countLabel(0, 'project'), '0 projects')
  assert.equal(countLabel(1200, 'invoice'), '1,200 invoices')
  assert.equal(formatDuration(46800), '13 h')
  assert.equal(formatDuration(93_780), '1 d 2 h 3 min')
  assert.equal(formatDuration(30), 'Under 1 minute')
  assert.equal(formatDuration(null), 'No resolved tickets')
  assert.deepEqual(
    formatAmounts([
      { currency: 'EUR', amount: '0.30', count: 2 },
      { currency: 'USD', amount: '1200.10', count: 2 },
    ]),
    ['EUR 0.30', 'USD 1,200.10'],
  )
  assert.deepEqual(formatAmounts([]), ['None'])
})

test('chart helpers scale bars and label buckets in UTC', () => {
  assert.equal(barPercent(0, 0), 0)
  assert.equal(barPercent(5, 10), 50)
  assert.equal(barPercent(1, 1000), 1, 'non-zero values stay visible')
  assert.equal(barPercent(10, 10), 100)
  assert.equal(rangeLabel({ from: '2025-03-01', to: '2025-03-31' }), '1 Mar 2025 to 31 Mar 2025 (UTC)')
  assert.equal(rangeLabel({ from: '2025-03-01', to: '2025-03-01' }), '1 Mar 2025 (UTC)')
  assert.equal(bucketLabel('2025-03-03', 'week'), 'Week of 3 Mar 2025')
  assert.equal(bucketLabel('2025-03-01', 'month'), 'Mar 2025')
  const series = { bucket: 'day' as const, points: [{ start: '2025-03-01', created: 1 }, { start: '2025-03-02', created: 3 }] }
  assert.equal(seriesTotal(series, 'created'), 4)
  assert.deepEqual(countEntries({ ON_HOLD: 2 }), [{ key: 'ON_HOLD', label: 'On hold', value: 2 }])
})
