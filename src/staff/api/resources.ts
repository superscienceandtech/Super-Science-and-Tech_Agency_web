import { staffRequest } from './client.ts'
import type {
  Activity,
  ActivityFeedItem,
  AssignableStaff,
  Company,
  Contact,
  DashboardSummary,
  Lead,
  Paged,
  StaffDirectoryEntry,
  StaffMembership,
  StaffSessionView,
} from '../types.ts'
import type { ListQuery } from '../lib/paging.ts'
import type { StaffActivityType } from '../lib/payloads.ts'

type Item<T> = { data: T }
type List<T> = { data: T[] }

export function fetchStaffSession() {
  return staffRequest<Item<StaffSessionView>>('/api/v1/auth/me').then((result) => result.data)
}

export function loginStaff(body: { email: string; password: string }) {
  return staffRequest<Item<{ id: string; email: string; displayName: string }>>('/api/v1/auth/login', {
    method: 'POST',
    body,
  })
}

export function logoutStaff() {
  return staffRequest<void>('/api/v1/auth/logout', { method: 'POST' })
}

export function fetchDashboardSummary(query: ListQuery) {
  return staffRequest<Item<DashboardSummary>>('/api/v1/staff/dashboard/summary', { query }).then(
    (result) => result.data,
  )
}

export function fetchLeads(query: ListQuery) {
  return staffRequest<Paged<Lead>>('/api/v1/leads', { query })
}

export function fetchLead(id: string) {
  return staffRequest<Item<Lead>>(`/api/v1/leads/${id}`).then((result) => result.data)
}

export function updateLeadStatus(id: string, status: Lead['status']) {
  return staffRequest<Item<Lead>>(`/api/v1/leads/${id}`, { method: 'PATCH', body: { status } }).then((result) => result.data)
}

export function fetchLeadAssignees(id: string) {
  return staffRequest<List<AssignableStaff>>(`/api/v1/leads/${id}/assignees`).then((result) => result.data)
}

export function assignLead(id: string, ownerId: string | null) {
  return staffRequest<Item<Lead>>(`/api/v1/leads/${id}/assignment`, { method: 'PATCH', body: { ownerId } }).then(
    (result) => result.data,
  )
}

export function createLead(body: { name: string; email: string; summary: string; organizationId?: string }) {
  return staffRequest<Item<Lead>>('/api/v1/leads', { method: 'POST', body }).then((result) => result.data)
}

export function fetchCompanies(query: ListQuery) {
  return staffRequest<Paged<Company>>('/api/v1/companies', { query })
}

export function fetchCompany(id: string) {
  return staffRequest<Item<Company>>(`/api/v1/companies/${id}`).then((result) => result.data)
}

export function createCompany(body: { name: string; organizationId?: string }) {
  return staffRequest<Item<Company>>('/api/v1/companies', { method: 'POST', body }).then((result) => result.data)
}

export function fetchContacts(query: ListQuery) {
  return staffRequest<Paged<Contact>>('/api/v1/contacts', { query })
}

export function fetchContact(id: string) {
  return staffRequest<Item<Contact>>(`/api/v1/contacts/${id}`).then((result) => result.data)
}

export function createContact(body: {
  firstName: string
  lastName?: string
  email: string
  organizationId?: string
  companyId?: string
}) {
  return staffRequest<Item<Contact>>('/api/v1/contacts', { method: 'POST', body }).then((result) => result.data)
}

export function fetchActivities(query: ListQuery) {
  return staffRequest<Paged<ActivityFeedItem>>('/api/v1/activities', { query })
}

export function fetchLeadActivities(leadId: string) {
  return staffRequest<List<Activity>>(`/api/v1/leads/${leadId}/activities`).then((result) => result.data)
}

export function createLeadActivity(leadId: string, body: { type: StaffActivityType; description: string }) {
  return staffRequest<Item<Activity>>(`/api/v1/leads/${leadId}/activities`, { method: 'POST', body }).then(
    (result) => result.data,
  )
}

export function fetchStaffUsers(page = 1, limit = 20) {
  return staffRequest<Paged<StaffDirectoryEntry>>('/api/v1/staff/users', { query: { page, limit } })
}

export function fetchStaffUser(id: string) {
  return staffRequest<Item<StaffDirectoryEntry>>(`/api/v1/staff/users/${id}`).then((result) => result.data)
}

export function updateStaffStatus(id: string, status: 'ACTIVE' | 'DISABLED') {
  return staffRequest<Item<StaffDirectoryEntry>>(`/api/v1/staff/users/${id}/status`, {
    method: 'PATCH',
    body: { status },
  }).then((result) => result.data)
}

export function assignStaffRole(staffUserId: string, roleKey: StaffDirectoryEntry['roles'][number]) {
  return staffRequest<void>('/api/v1/staff/role-assignments', {
    method: 'POST',
    body: { staffUserId, roleKey },
  })
}

export function removeStaffRole(id: string, roleKey: string) {
  return staffRequest<void>(`/api/v1/staff/users/${id}/roles/${roleKey}`, { method: 'DELETE' })
}

export function fetchMyOrganizations() {
  return staffRequest<List<StaffMembership>>('/api/v1/staff/organizations').then((result) => result.data)
}

export function fetchManagedOrganizations() {
  return staffRequest<List<StaffSessionView['organizations'][number] & { status: 'ACTIVE' | 'DISABLED' }>>(
    '/api/v1/organizations',
  ).then((result) => result.data)
}
