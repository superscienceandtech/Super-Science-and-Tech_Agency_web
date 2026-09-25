import { staffRequest } from './client.ts'
import type { Activity, Company, Contact, Lead, PageMeta, StaffDirectoryEntry, StaffSessionView } from '../types.ts'
import type { StaffActivityType } from '../lib/payloads.ts'

type Item<T> = { data: T }
type List<T> = { data: T[] }
type Directory = { data: StaffDirectoryEntry[]; meta: PageMeta }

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

export function fetchLeads() {
  return staffRequest<List<Lead>>('/api/v1/leads').then((result) => result.data)
}

export function fetchLead(id: string) {
  return staffRequest<Item<Lead>>(`/api/v1/leads/${id}`).then((result) => result.data)
}

export function updateLeadStatus(id: string, status: Lead['status']) {
  return staffRequest<Item<Lead>>(`/api/v1/leads/${id}`, { method: 'PATCH', body: { status } }).then((result) => result.data)
}

export function createLead(body: { name: string; email: string; summary: string; organizationId?: string }) {
  return staffRequest<Item<Lead>>('/api/v1/leads', { method: 'POST', body }).then((result) => result.data)
}

export function fetchCompanies() {
  return staffRequest<List<Company>>('/api/v1/companies').then((result) => result.data)
}

export function createCompany(body: { name: string; organizationId?: string }) {
  return staffRequest<Item<Company>>('/api/v1/companies', { method: 'POST', body }).then((result) => result.data)
}

export function fetchContacts() {
  return staffRequest<List<Contact>>('/api/v1/contacts').then((result) => result.data)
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

export function fetchLeadActivities(leadId: string) {
  return staffRequest<List<Activity>>(`/api/v1/leads/${leadId}/activities`).then((result) => result.data)
}

export function createLeadActivity(leadId: string, body: { type: StaffActivityType; description: string }) {
  return staffRequest<Item<Activity>>(`/api/v1/leads/${leadId}/activities`, { method: 'POST', body }).then(
    (result) => result.data,
  )
}

export function fetchStaffUsers(page = 1, limit = 20) {
  return staffRequest<Directory>('/api/v1/staff/users', { query: { page, limit } })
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

export function fetchManagedOrganizations() {
  return staffRequest<List<StaffSessionView['organizations'][number] & { status: 'ACTIVE' | 'DISABLED' }>>(
    '/api/v1/organizations',
  ).then((result) => result.data)
}
