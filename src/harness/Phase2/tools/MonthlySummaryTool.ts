/**
 * @file MonthlySummaryTool.ts  — domain: ORDERS
 * @description Month-to-date (MTD) order summary for the distributor.
 *
 * Returns the total monthly quantity, total monthly amount, number of distinct
 * product SKUs, and a full per-product breakdown with quantity, amount, and UOM.
 */

import { createTool } from '@mastra/core/tools'
import { z } from 'zod'
import { fetchCustomerProfile } from '../../services/CustomerProfile/CustomerProfileService'

// ── Schemas ───────────────────────────────────────────────────────────────────

const InputSchema = z.object({})

const MonthlyProductSchema = z.object({
  productName:    z.string(),
  quantity:       z.number(),
  amount:         z.number(),
  uomDescription: z.string().describe('Unit of measure, e.g. "LTR", "PCS".'),
})

const OutputSchema = z.object({
  monthlyQty:    z.number().describe('Total units ordered month-to-date.'),
  monthlyAmount: z.number().describe('Total INR value ordered month-to-date.'),
  productCount:  z.number().describe('Number of distinct product SKUs in the MTD list.'),
  products:      z.array(MonthlyProductSchema).describe('Per-product breakdown for the month.'),
  display: z.object({
    monthlyAmount: z.string().describe('₹-formatted MTD total amount.'),
  }),
})

// ── Helper ────────────────────────────────────────────────────────────────────

function fmt(n: number): string {
  return '₹\u00a0' + n.toLocaleString('en-IN', { minimumFractionDigits: 2 })
}

// ── Tool ─────────────────────────────────────────────────────────────────────

export const monthlySummaryTool = createTool({
  id: 'orders_monthly_summary',
  description:
    'Returns the month-to-date (MTD) order summary: total monthly quantity, total monthly ' +
    'amount, number of product SKUs, and a per-product breakdown with quantity, amount, and ' +
    'UOM. Call this for any question about monthly orders, MTD spend, or month-to-date totals.',
  inputSchema:  InputSchema,
  outputSchema: OutputSchema,

  execute: async () => {
    const p = await fetchCustomerProfile()
    return {
      monthlyQty:    p.monthlyQty,
      monthlyAmount: p.monthlyAmount,
      productCount:  p.monthlyProductDetails.length,
      products: p.monthlyProductDetails.map((d) => ({
        productName:    d.productName,
        quantity:       d.quantity,
        amount:         d.amount,
        uomDescription: d.uomDescription,
      })),
      display: { monthlyAmount: fmt(p.monthlyAmount) },
    }
  },
})
