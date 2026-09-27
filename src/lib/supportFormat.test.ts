import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  categoryLabel,
  priorityLabel,
  statusActionLabel,
  TICKET_STATUSES,
  ticketStatusLabel,
  ticketTone,
  unreadAccessibleLabel,
  unreadBadgeText,
} from './supportFormat.ts'

test('status labels are text for every status and audience, never colour alone', () => {
  for (const status of TICKET_STATUSES) {
    assert.ok(ticketStatusLabel(status, 'client').length > 2)
    assert.ok(ticketStatusLabel(status, 'staff').length > 2)
  }
  assert.equal(ticketStatusLabel('PENDING', 'client'), 'Waiting on you')
  assert.equal(ticketStatusLabel('PENDING', 'staff'), 'Pending client')
  assert.equal(ticketStatusLabel('UNKNOWN', 'staff'), 'UNKNOWN')
  assert.equal(ticketTone('RESOLVED'), 'done')
  assert.equal(ticketTone('nope'), 'neutral')
})

test('priority, category, and action labels are human readable', () => {
  assert.equal(priorityLabel('URGENT'), 'Urgent')
  assert.equal(categoryLabel('ACCESS'), 'Access and accounts')
  assert.equal(statusActionLabel('NEW', 'OPEN', 'staff'), 'Start work')
  assert.equal(statusActionLabel('RESOLVED', 'OPEN', 'client'), 'Reopen ticket')
  assert.equal(statusActionLabel('OPEN', 'CLOSED', 'client'), 'Close ticket')
  assert.equal(statusActionLabel('OPEN', 'PENDING', 'staff'), 'Wait on client')
})

test('unread badges cap their width and announce the count', () => {
  assert.equal(unreadBadgeText(0), '')
  assert.equal(unreadBadgeText(7), '7')
  assert.equal(unreadBadgeText(150), '99+')
  assert.equal(unreadAccessibleLabel(0), 'Notifications, none unread')
  assert.equal(unreadAccessibleLabel(3), 'Notifications, 3 unread')
})
