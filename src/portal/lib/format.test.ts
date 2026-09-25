import assert from 'node:assert/strict'
import { test } from 'node:test'
import { formatBytes, formatMime, milestoneStatusLabel, projectStatusLabel } from './format.ts'

test('formats server metadata without inventing progress', () => {
  assert.equal(formatBytes(1200), '1.2 KB')
  assert.equal(formatMime('application/pdf'), 'PDF')
  assert.equal(projectStatusLabel('ON_HOLD'), 'On hold')
  assert.equal(milestoneStatusLabel('COMPLETED'), 'Completed')
})
