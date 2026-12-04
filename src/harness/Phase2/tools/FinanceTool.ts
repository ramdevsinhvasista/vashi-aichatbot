/**
 * @file FinanceTool.ts  — domain: FINANCE
 * @description Financial health snapshot for the distributor's advance wallet.
 *
 * Returns advance balance, security deposit, outstanding balance, today's order
 * value, net payable after advance, and a sufficiency flag. All INR amounts are
 * provided both as raw numbers and as ₹-formatted display strings.
 */

import { createTool } from '@mastra/core/tools'
import { z } from 'zod'
import { fetchCustomerProfile } from '../../services/CustomerProfile/CustomerProfileService'

// ── Schemas ───────────────────────────────────────────────────────────────────

const InputSchema = z.object({})

const DisplaySchema = z.object({
  advanceBalance:      z.string().describe('₹-formatted advance wallet balance.'),
  securityDeposit:     z.string().describe('₹-formatted security deposit amount.'),
  outstandingBalance:  z.string().describe('₹-formatted outstanding balance.'),
  todayOrderValue:     z.string().describe("₹-formatted today's total indent value."),
  netPayable:          z.string().describe('₹-formatted net payable after advance deduction.'),
})

const OutputSchema = z.object({
  advanceBalance:         z.number().describe('Raw advance wallet balance in INR.'),
  securityDepositAmount:  z.number().describe('Raw security deposit amount in INR.'),
  outStandingBalance:     z.number().describe('Raw outstanding balance in INR.'),
  outStandingBalanceDate: z.string().describe('Date of the outstanding balance snapshot.'),
  todayOrderValue:        z.number().describe("Raw total value of today's indent in INR."),
  netPayableAfterAdvance: z.number().describe(
    'advanceBalance − todayOrderValue. Positive = credit remaining; negative = shortfall.',
  ),
  hasSufficientAdvance: z.boolean().describe(
    'True when advance balance covers today\'s full indent.',
  ),
  display: DisplaySchema,
})

// ── Helper ────────────────────────────────────────────────────────────────────

function fmt(n: number): string {
  return '₹\u00a0' + n.toLocaleString('en-IN', { minimumFractionDigits: 2 })
}

// ── Tool ─────────────────────────────────────────────────────────────────────

export const financeTool = createTool({
  id: 'finance_health',
  description:
    'Returns the distributor\'s full financial health snapshot: advance wallet balance, ' +
    'security deposit, outstanding balance, today\'s indent value, net payable after ' +
    'advance deduction, and a sufficiency flag. Call this for any balance, payable, or ' +
    'financial risk question.',
  inputSchema:  InputSchema,
  outputSchema: OutputSchema,

  execute: async () => {
    const p = await fetchCustomerProfile()
    const net = p.advanceBalance - p.dayAmount
    return {
      advanceBalance:         p.advanceBalance,
      securityDepositAmount:  p.securityDepositAmount,
      outStandingBalance:     p.outStandingBalance,
      outStandingBalanceDate: p.outStandingBalanceDate,
      todayOrderValue:        p.dayAmount,
      netPayableAfterAdvance: net,
      hasSufficientAdvance:   p.advanceBalance >= p.dayAmount,
      display: {
        advanceBalance:     fmt(p.advanceBalance),
        securityDeposit:    fmt(p.securityDepositAmount),
        outstandingBalance: fmt(p.outStandingBalance),
        todayOrderValue:    fmt(p.dayAmount),
        netPayable:         fmt(net),
      },
    }
  },
})
