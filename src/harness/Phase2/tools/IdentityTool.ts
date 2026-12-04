/**
 * @file IdentityTool.ts  — domain: PROFILE
 * @description Returns the customer's core identity slice from the ERP profile.
 *
 * Fields: customerId, customerName, routeName, city, cutOffTime.
 * Always call this first when greeting the customer or verifying distributor identity.
 */

import { createTool } from '@mastra/core/tools'
import { z } from 'zod'
import { fetchCustomerProfile } from '../../services/CustomerProfile/CustomerProfileService'

// ── Schemas ───────────────────────────────────────────────────────────────────

const InputSchema = z.object({})

const OutputSchema = z.object({
  customerId:   z.number().describe('Numeric ERP customer / facility code.'),
  customerName: z.string().describe('Display name of the distributor.'),
  routeName:    z.string().describe('Assigned delivery route name.'),
  city:         z.string().describe('City of the distributor.'),
  cutOffTime:   z.string().describe('Configured advance-order cut-off time, e.g. "11:00 am".'),
})

// ── Tool ─────────────────────────────────────────────────────────────────────

export const identityTool = createTool({
  id: 'profile_identity',
  description:
    'Fetches the distributor identity: customerId, customerName, routeName, city, and ' +
    'configured order cut-off time. Always call this when greeting the customer or ' +
    'verifying distributor identity.',
  inputSchema:  InputSchema,
  outputSchema: OutputSchema,

  execute: async () => {
    const p = await fetchCustomerProfile()
    return {
      customerId:   p.customerId,
      customerName: p.customerName || 'Customer',
      routeName:    p.routeName,
      city:         p.city,
      cutOffTime:   p.cutOffTime,
    }
  },
})
