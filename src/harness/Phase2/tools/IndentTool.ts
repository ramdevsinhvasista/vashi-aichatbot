/**
 * @file IndentTool.ts  — domain: ORDERS
 * @description Two tools covering today's indent:
 *
 *   1. todayIndentTool   — full summary of today's orders (qty, amount, item list).
 *   2. productAuditTool  — fuzzy search for a named product within today's indent.
 *
 * Both tools read from CustomerProfileService (zero extra network calls beyond the
 * initial profile fetch).
 */

import { createTool } from '@mastra/core/tools'
import { z } from 'zod'
import { fetchCustomerProfile } from '../../services/CustomerProfile/CustomerProfileService'

// ── Helper ────────────────────────────────────────────────────────────────────

function fmt(n: number): string {
  return '₹\u00a0' + n.toLocaleString('en-IN', { minimumFractionDigits: 2 })
}

// ══════════════════════════════════════════════════════════════════════════════
// 1. todayIndentTool
// ══════════════════════════════════════════════════════════════════════════════

const IndentItemSchema = z.object({
  productName: z.string(),
  quantity: z.number(),
  amount: z.number(),
  shift: z.string().describe('"AM" or "PM" delivery slot.'),
  uomDescription: z.string().describe('Unit of measure, e.g. "PCS", "LTR".'),
})

const TodayIndentOutputSchema = z.object({
  totalQty: z.number().describe("Sum of all quantities in today's indent."),
  totalAmount: z.number().describe("Sum of all amounts in today's indent (INR)."),
  itemCount: z.number().describe('Number of distinct product SKUs ordered today.'),
  items: z.array(IndentItemSchema).describe('De-duplicated list of ordered products.'),
  display: z.object({
    totalAmount: z.string().describe('₹-formatted total indent amount.'),
  }),
})

export const todayIndentTool = createTool({
  id: 'orders_today_indent',
  description:
    "Returns today's full indent summary: total quantity, total amount, item count, and " +
    'a de-duplicated product list with quantity, amount, shift, and UOM per SKU. ' +
    "Call this for any question about today's orders or products.",
  inputSchema: z.object({}),
  outputSchema: TodayIndentOutputSchema,

  execute: async () => {
    const p = await fetchCustomerProfile()
    const unique = Array.from(
      new Map(p.customerProductDetails.map((d) => [d.productName, d])).values(),
    )
    return {
      totalQty: p.dayQty,
      totalAmount: p.dayAmount,
      itemCount: unique.length,
      items: unique.map((d) => ({
        productName: d.productName,
        quantity: d.quantity,
        amount: d.amount,
        shift: d.shift,
        uomDescription: d.uomDescription,
      })),
      display: { totalAmount: fmt(p.dayAmount) },
    }
  },
})

// ══════════════════════════════════════════════════════════════════════════════
// 2. productAuditTool
// ══════════════════════════════════════════════════════════════════════════════

const AuditMatchSchema = z.object({
  productName: z.string(),
  quantity: z.number(),
  amount: z.number(),
  shift: z.string(),
  uomDescription: z.string(),
})

const ProductAuditInputSchema = z.object({
  searchTerm: z.string().describe(
    'Product name or partial name to search for in today\'s indent. ' +
    'All space-separated tokens must match (AND logic). Case-insensitive.',
  ),
})

const ProductAuditOutputSchema = z.object({
  searchTerm: z.string().describe('Normalised search term that was used.'),
  found: z.boolean().describe('True when at least one product matched.'),
  matches: z.array(AuditMatchSchema).describe('All matching products (can be >1 for partial names).'),
  totalQty: z.number().describe('Sum of quantity across all matched products.'),
  totalAmount: z.number().describe('Sum of amount across all matched products (INR).'),
  display: z.object({
    totalAmount: z.string().describe('₹-formatted total amount of matched products.'),
  }),
})

export const productAuditTool = createTool({
  id: 'orders_product_audit',
  description:
    "Fuzzy-searches today's indent for a product by name. All space-separated tokens must " +
    'match the product name (AND logic, case-insensitive). Returns matched SKUs, quantities, ' +
    'amounts, shifts, and UOMs. Call this when the user asks whether a specific product is ' +
    "in today's order or asks for details on a named item.",
  inputSchema: ProductAuditInputSchema,
  outputSchema: ProductAuditOutputSchema,

  execute: async ({ searchTerm }) => {
    const p = await fetchCustomerProfile()
    const tokens = searchTerm.toLowerCase().trim().split(/\s+/).filter(Boolean)
    const matches = p.customerProductDetails.filter((d) =>
      tokens.every((t) => d.productName.toLowerCase().includes(t)),
    )
    const totalQty = matches.reduce((s, d) => s + d.quantity, 0)
    const totalAmount = matches.reduce((s, d) => s + d.amount, 0)
    return {
      searchTerm: searchTerm.trim(),
      found: matches.length > 0,
      matches: matches.map((d) => ({
        productName: d.productName,
        quantity: d.quantity,
        amount: d.amount,
        shift: d.shift,
        uomDescription: d.uomDescription,
      })),
      totalQty,
      totalAmount,
      display: { totalAmount: fmt(totalAmount) },
    }
  },
})
