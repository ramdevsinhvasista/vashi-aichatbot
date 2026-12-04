/**
 * @file CutoffTool.ts — domain: ORDERS
 * @description Full 11AM advance-order cutoff analysis.
 *
 * - Fetches the live profile to get the configured cutOffTime and product list.
 * - Identifies items whose productName contains "BEFORE 11AM".
 * - Computes at-risk amount, exposure %, and minutes remaining / elapsed.
 * - Returns a 4-level severity: SAFE | WARNING | DANGER | EXPIRED.
 */

import { createTool } from '@mastra/core/tools'
import { z } from 'zod'
import { fetchCustomerProfile } from '../../services/CustomerProfile/CustomerProfileService'

// ── Schemas ───────────────────────────────────────────────────────────────────

const InputSchema = z.object({})

const CutoffItemSchema = z.object({
  productName: z.string(),
  quantity:    z.number(),
  amount:      z.number(),
})

const OutputSchema = z.object({
  cutoffItems:        z.array(CutoffItemSchema).describe('Products flagged "BEFORE 11AM".'),
  atRiskAmount:       z.number().describe('Total INR value of cutoff-flagged items.'),
  totalIndentAmount:  z.number().describe("Total INR value of today's full indent."),
  exposurePercentage: z.number().describe(
    'atRiskAmount / totalIndentAmount × 100, rounded to 2 dp.',
  ),
  isPastCutoff:       z.boolean().describe('True when current time is at or past the cutoff.'),
  minutesUntilCutoff: z.number().describe(
    'Minutes until (+) or since (−) the cutoff. e.g. +45 = 45 min remaining; −20 = 20 min elapsed.',
  ),
  severity: z.enum(['SAFE', 'WARNING', 'DANGER', 'EXPIRED']).describe(
    'SAFE = >60 min; WARNING = 10–60 min; DANGER = <10 min; EXPIRED = past cutoff.',
  ),
  display: z.object({
    atRiskAmount:      z.string().describe('₹-formatted at-risk amount.'),
    totalIndentAmount: z.string().describe('₹-formatted total indent amount.'),
    cutoffTime:        z.string().describe('Raw cutoff time string from the ERP, e.g. "11:00 am".'),
    cutoffLine:        z.string().describe('Human-readable status sentence for the UI greeting.'),
  }),
})

// ── Helpers ───────────────────────────────────────────────────────────────────

function fmt(n: number): string {
  return '₹\u00a0' + n.toLocaleString('en-IN', { minimumFractionDigits: 2 })
}

/** Parses "H:MM am/pm" → total minutes since midnight. Falls back to 11:00 AM. */
function parseCutoffMinutes(cutOffTime: string): number {
  const match = cutOffTime.trim().match(/^(\d{1,2}):(\d{2})\s*(am|pm)$/i)
  if (!match) return 11 * 60
  let hours = parseInt(match[1], 10)
  const mins = parseInt(match[2], 10)
  const period = match[3].toLowerCase()
  if (period === 'am') {
    if (hours === 12) hours = 0
  } else {
    if (hours !== 12) hours += 12
  }
  return hours * 60 + mins
}

type CutoffSeverity = 'SAFE' | 'WARNING' | 'DANGER' | 'EXPIRED'

function resolveSeverity(isPastCutoff: boolean, minutesUntil: number): CutoffSeverity {
  if (isPastCutoff) return 'EXPIRED'
  if (minutesUntil < 10) return 'DANGER'
  if (minutesUntil <= 60) return 'WARNING'
  return 'SAFE'
}

function buildCutoffLine(
  severity: CutoffSeverity,
  cutOffTime: string,
  minutesUntil: number,
): string {
  switch (severity) {
    case 'EXPIRED':
      return `The ${cutOffTime} cut-off has passed. Advance orders are closed.`
    case 'DANGER':
      return `🔴 Cut-off at ${cutOffTime} in ${minutesUntil} min — place orders immediately!`
    case 'WARNING':
      return `🟡 ${minutesUntil} min until the ${cutOffTime} cut-off.`
    case 'SAFE':
      return ''
  }
}

// ── Tool ─────────────────────────────────────────────────────────────────────

export const cutoffTool = createTool({
  id: 'orders_cutoff_check',
  description:
    'Full 11AM advance-order cutoff analysis. Fetches the live profile, identifies items ' +
    'flagged "BEFORE 11AM", computes at-risk INR amount, exposure %, minutes until/since ' +
    'cutoff, and 4-level severity (SAFE/WARNING/DANGER/EXPIRED). Call this for any question ' +
    'about order cutoffs, deadlines, at-risk items, or advance-order urgency.',
  inputSchema:  InputSchema,
  outputSchema: OutputSchema,

  execute: async () => {
    const p = await fetchCustomerProfile()
    const now = new Date()
    const nowMins          = now.getHours() * 60 + now.getMinutes()
    const cutoffMins       = parseCutoffMinutes(p.cutOffTime)
    const minutesUntil     = cutoffMins - nowMins
    const isPastCutoff     = nowMins >= cutoffMins

    const cutoffItems = p.customerProductDetails
      .filter((d) => d.productName.toUpperCase().includes('BEFORE 11AM'))
      .map((d) => ({ productName: d.productName, quantity: d.quantity, amount: d.amount }))

    const atRiskAmount      = cutoffItems.reduce((s, d) => s + d.amount, 0)
    const totalIndentAmount = p.dayAmount
    const exposurePercentage =
      totalIndentAmount > 0
        ? Math.round((atRiskAmount / totalIndentAmount) * 10000) / 100
        : 0

    const severity = resolveSeverity(isPastCutoff, minutesUntil)
    const cutoffLine = buildCutoffLine(severity, p.cutOffTime, minutesUntil)

    return {
      cutoffItems,
      atRiskAmount,
      totalIndentAmount,
      exposurePercentage,
      isPastCutoff,
      minutesUntilCutoff: minutesUntil,
      severity,
      display: {
        atRiskAmount:      fmt(atRiskAmount),
        totalIndentAmount: fmt(totalIndentAmount),
        cutoffTime:        p.cutOffTime,
        cutoffLine,
      },
    }
  },
})
