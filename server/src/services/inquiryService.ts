import type { Pool } from '../db/pool.ts'
import { splitPersonName } from '../domain/types.ts'
import { insertActivity } from '../repositories/activityRepository.ts'
import { findUnassignedCompanyByName, insertCompany } from '../repositories/companyRepository.ts'
import { findUnassignedContactByEmail, insertContact, updateContactCompany } from '../repositories/contactRepository.ts'
import { attachInquiryLead, insertInquiry } from '../repositories/inquiryRepository.ts'
import { findUnassignedOpenLeadByEmail, insertLead } from '../repositories/leadRepository.ts'
import { insertLeadStatusChange } from '../repositories/leadStatusHistoryRepository.ts'
import { validationError } from '../validation/errors.ts'
import type { ProjectInquiryInput } from '../validation/schemas.ts'

const MIN_FORM_MS = 400

export async function submitProjectInquiry(pool: Pool, input: ProjectInquiryInput) {
  if (input.website.trim()) {
    throw validationError('Unable to accept this submission.')
  }

  if (input.formStartedAt && Date.now() - input.formStartedAt < MIN_FORM_MS) {
    throw validationError('Unable to accept this submission.')
  }

  const client = await pool.connect()
  try {
    await client.query('BEGIN')

    let company = input.company ? await findUnassignedCompanyByName(client, input.company) : undefined
    if (input.company && !company) {
      company = await insertCompany(client, { name: input.company, industry: input.industry })
    }

    const names = splitPersonName(input.name)
    let contact = await findUnassignedContactByEmail(client, input.email)
    if (!contact) {
      contact = await insertContact(client, {
        firstName: names.firstName,
        lastName: names.lastName,
        email: input.email,
        phone: input.phone,
        companyId: company?.id,
      })
    } else if (company && contact.companyId !== company.id) {
      contact = await updateContactCompany(client, contact.id, company.id)
    }

    const inquiry = await insertInquiry(client, {
      name: input.name,
      email: input.email,
      phone: input.phone,
      companyName: input.company,
      industry: input.industry,
      projectType: input.projectType,
      serviceInterest: input.capabilities,
      budgetRange: input.budget,
      timeline: input.timeline,
      problem: input.problem,
      outcome: input.outcome,
      currentSystem: input.currentSystem,
      additional: input.additional,
      source: input.source,
      sourceUrl: input.sourceUrl,
      consent: input.consent,
      contactId: contact.id,
      companyId: company?.id,
    })

    let lead = await findUnassignedOpenLeadByEmail(client, input.email)

    if (!lead) {
      lead = await insertLead(client, {
        status: 'NEW',
        source: input.source,
        name: input.name,
        email: input.email,
        phone: input.phone,
        companyId: company?.id,
        contactId: contact.id,
        serviceInterest: input.capabilities,
        projectType: input.projectType,
        budgetRange: input.budget,
        timeline: input.timeline,
        summary: input.problem,
      })
      await insertLeadStatusChange(client, { leadId: lead.id, fromStatus: null, toStatus: lead.status, changedAt: lead.createdAt })
      await insertActivity(client, {
        type: 'STATUS_CHANGE',
        leadId: lead.id,
        description: 'Lead created from a website project inquiry.',
      })
    } else {
      await insertActivity(client, {
        type: 'NOTE',
        leadId: lead.id,
        description: 'Additional website project inquiry received for an open lead.',
      })
    }

    const linked = await attachInquiryLead(client, inquiry.id, lead.id)
    await client.query('COMMIT')
    return { inquiry: linked, lead }
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}
