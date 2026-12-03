/**
 * @file CustomerProfileTool.ts
 * @description Domain-specific local compute tools for slicing the CustomerProfile model.
 *
 * Architectural Role:
 * - Compresses raw ERP payloads into minimal, typed Data Transfer Objects (DTOs).
 * - Owned exclusively by ProfileAgent — never imported directly by other agents.
 * - All computations run on local silicon with 0 LLM tokens.
 */

import type { CustomerProfile } from '../../services/CustomerProfile/CustomerProfileService'

// ── Helper ────────────────────────────────────────────────────────────────────

function fmt(n: number): string {
  return '₹\u00a0' + n.toLocaleString('en-IN', { minimumFractionDigits: 2 })
}

// ── DTOs ──────────────────────────────────────────────────────────────────────

/** Minimal identity slice extracted from the full profile payload. */
export interface CustomerIdentityDTO {
  customerId: number
  customerName: string
  routeName: string
  city: string
}

/** Financial health snapshot for balance and risk assessment. */
export interface FinancialHealthDTO {
  advanceBalance: number
  securityDepositAmount: number
  outStandingBalance: number
  outStandingBalanceDate: string
  todayOrderValue: number
  /** advanceBalance − todayOrderValue (positive = net credit remaining) */
  netPayableAfterAdvance: number
  /** true when advanceBalance >= todayOrderValue */
  hasSufficientAdvance: boolean
  /** formatted strings for display */
  display: {
    advanceBalance: string
    securityDeposit: string
    outstandingBalance: string
    todayOrderValue: string
    netPayable: string
  }
}

/** Today's indent summary. */
export interface TodayIndentsDTO {
  totalQty: number
  totalAmount: number
  itemCount: number
  items: Array<{
    productName: string
    quantity: number
    amount: number
    shift: string
    uomDescription: string
  }>
  display: {
    totalAmount: string
  }
}

/** 11AM cutoff analysis for advance-order products. */
export interface CutoffCheckDTO {
  /** Items whose productName contains "BEFORE 11AM". */
  cutoffItems: Array<{
    productName: string
    quantity: number
    amount: number
  }>
  atRiskAmount: number
  totalIndentAmount: number
  /** atRiskAmount / totalIndentAmount (0–1), rounded to 2 dp. */
  exposurePercentage: number
  /** True when the current local time is at or past 11:00 AM. */
  isPastCutoff: boolean
  /**
   * Minutes until (positive) or since (negative) the 11AM cutoff.
   * e.g. +45 means 45 min remaining; -20 means cutoff passed 20 min ago.
   */
  minutesUntilCutoff: number
  display: {
    atRiskAmount: string
    totalIndentAmount: string
    /** Human-readable cutoff time, e.g. "11:00 AM". */
    cutoffTime: string
  }
}

/** A single matched line item returned from the audit scan. */
export interface AuditMatch {
  productName: string      // e.g. "SID'S CURD 500 ML"
  quantity: number         // units ordered today
  amount: number           // ₹ value of this line
  shift: string            // "AM" or "PM" — delivery slot
  uomDescription: string   // e.g. "PCS", "LTR"
}


/** The full audit result returned to SupervisorAgent.
  found: false → formatter shows ❌ message
  found: true  → formatter shows ✅ with product details */
export interface ProductAuditDTO {
  searchTerm: string       // what the user searched (after framing stripped)
  found: boolean           // true when at least one product matched
  matches: AuditMatch[]    // all matching products (can be >1 e.g. "curd" matches all curd SKUs)
  totalQty: number         // sum of quantity across all matches
  totalAmount: number      // sum of amount across all matches
  display: {
    totalAmount: string
  }
}
// ── Tool functions ────────────────────────────────────────────────────────────

/**
 * Extracts minimal customer identity attributes.
 * Falls back to 'Customer' when customerName is blank.
 */
export function readCustomerIdentity(profile: CustomerProfile): CustomerIdentityDTO {
  return {
    customerId: profile.customerId,
    customerName: profile.customerName || 'Customer',
    routeName: profile.routeName,
    city: profile.city,
  }
}

/**
 * Computes the customer's financial health snapshot.
 * Provides advance balance, security deposit, outstanding, and net payable
 * after today's indent is deducted from the advance wallet.
 */
export function getFinancialHealth(profile: CustomerProfile): FinancialHealthDTO {
  const net = profile.advanceBalance - profile.dayAmount
  return {
    advanceBalance: profile.advanceBalance,
    securityDepositAmount: profile.securityDepositAmount,
    outStandingBalance: profile.outStandingBalance,
    outStandingBalanceDate: profile.outStandingBalanceDate,
    todayOrderValue: profile.dayAmount,
    netPayableAfterAdvance: net,
    hasSufficientAdvance: profile.advanceBalance >= profile.dayAmount,
    display: {
      advanceBalance: fmt(profile.advanceBalance),
      securityDeposit: fmt(profile.securityDepositAmount),
      outstandingBalance: fmt(profile.outStandingBalance),
      todayOrderValue: fmt(profile.dayAmount),
      netPayable: fmt(net),
    },
  }
}

/**
 * Builds today's indent summary with de-duplicated product list.
 * Uses the dayQty / dayAmount aggregates from the profile header.
 */
export function getTodayIndents(profile: CustomerProfile): TodayIndentsDTO {
  const unique = Array.from(
    new Map(profile.customerProductDetails.map((p) => [p.productName, p])).values()
  )
  return {
    totalQty: profile.dayQty,
    totalAmount: profile.dayAmount,
    itemCount: unique.length,
    items: unique.map((p) => ({
      productName: p.productName,
      quantity: p.quantity,
      amount: p.amount,
      shift: p.shift,
      uomDescription: p.uomDescription,
    })),
    display: { totalAmount: fmt(profile.dayAmount) },
  }
}

/**
 * Identifies advance-order items that must be placed before 11AM,
 * and assesses whether the cutoff has already passed.
 *
 * @param profile        Parsed customer profile.
 * @param referenceDate  Optional Date to test against (defaults to now).
 */
/**
 * Parses the API's cutOffTime string (e.g. "11:48 pm", "9:00 am", "11:00 AM")
 * into total minutes since midnight.
 * Returns 11*60 (660) as a safe fallback if the string is unparseable.
 */
function parseCutoffMinutes(cutOffTime: string): number {
  // Match "H:MM am/pm" or "HH:MM am/pm" case-insensitively
  const match = cutOffTime.trim().match(/^(\d{1,2}):(\d{2})\s*(am|pm)$/i)
  if (!match) return 11 * 60   // fallback: 11:00 AM

  let hours   = parseInt(match[1], 10)
  const mins  = parseInt(match[2], 10)
  const period = match[3].toLowerCase()

  if (period === 'am') {
    if (hours === 12) hours = 0        // 12:xx am → 0:xx (midnight)
  } else {
    if (hours !== 12) hours += 12      // 1–11 pm → 13–23; 12 pm stays 12
  }

  return hours * 60 + mins
}

export function check11AmCutoffs(
  profile: CustomerProfile,
  referenceDate?: Date
): CutoffCheckDTO {
  const now = referenceDate ?? new Date()

  // Parse the actual cutoff time from the profile (e.g. "11:48 pm" → 23:48 → 1428 min)
  const cutoffTotalMinutes = parseCutoffMinutes(profile.cutOffTime)
  const nowTotalMinutes    = now.getHours() * 60 + now.getMinutes()
  const minutesUntilCutoff = cutoffTotalMinutes - nowTotalMinutes
  const isPastCutoff       = nowTotalMinutes >= cutoffTotalMinutes

  const cutoffItems = profile.customerProductDetails
    .filter((p) => p.productName.toUpperCase().includes('BEFORE 11AM'))
    .map((p) => ({ productName: p.productName, quantity: p.quantity, amount: p.amount }))

  const atRiskAmount = cutoffItems.reduce((sum, p) => sum + p.amount, 0)
  const totalIndentAmount = profile.dayAmount
  const exposurePercentage =
    totalIndentAmount > 0
      ? Math.round((atRiskAmount / totalIndentAmount) * 10000) / 100
      : 0

  return {
    cutoffItems,
    atRiskAmount,
    totalIndentAmount,
    exposurePercentage,
    isPastCutoff,
    minutesUntilCutoff,
    display: {
      atRiskAmount: fmt(atRiskAmount),
      totalIndentAmount: fmt(totalIndentAmount),
      cutoffTime: profile.cutOffTime,   // show exactly what the API sent, e.g. "11:48 pm"
    },
  }
}

/** Month-to-date summary DTO. */
export interface MonthlySummaryDTO {
  monthlyQty: number
  monthlyAmount: number
  productCount: number
  products: Array<{
    productName: string
    quantity: number
    amount: number
    uomDescription: string
  }>
  display: {
    monthlyAmount: string
  }
}

/**
 * Builds the month-to-date summary from the monthly product details.
 */
export function getMonthlySummary(profile: CustomerProfile): MonthlySummaryDTO {
  return {
    monthlyQty: profile.monthlyQty,
    monthlyAmount: profile.monthlyAmount,
    productCount: profile.monthlyProductDetails.length,
    products: profile.monthlyProductDetails.map((p) => ({
      productName: p.productName,
      quantity: p.quantity,
      amount: p.amount,
      uomDescription: p.uomDescription,
    })),
    display: { monthlyAmount: fmt(profile.monthlyAmount) },
  }
}

/**
 * Fuzzy-searches today's indent for a product by name.
 *
 * HOW THE MATCH WORKS:
 *   1. Split the searchTerm into individual tokens on whitespace
 *      "curd 500" → ["curd", "500"]
 *   2. For each product, check that EVERY token appears somewhere
 *      in the lowercased product name (AND logic, not OR)
 *      "SID'S CURD 500 ML" → "curd"? ✅  "500"? ✅ → MATCH
 *      "SID'D PANNER 200"  → "curd"? ❌           → SKIP
 *
 * WHY ALL-TOKEN AND?
 *   OR logic ("curd" OR "500") would match unrelated products containing "500".
 *   AND logic ensures the more tokens the user types, the more precise the match.
 */
export function auditProductInIndent(
  profile: CustomerProfile,
  searchTerm: string
): ProductAuditDTO {
  // Normalise and split — case-insensitive, trims extra spaces
  const tokens = searchTerm.toLowerCase().trim().split(/\s+/).filter(Boolean)

  // Scan every product detail line; keep only lines where ALL tokens match
  const matches = profile.customerProductDetails.filter((p) =>
    tokens.every((token) => p.productName.toLowerCase().includes(token))
  )

  // Aggregate totals across all matched lines
  const totalQty    = matches.reduce((sum, p) => sum + p.quantity, 0)
  const totalAmount = matches.reduce((sum, p) => sum + p.amount,   0)

  return {
    searchTerm: searchTerm.trim(),
    found: matches.length > 0,
    matches: matches.map((p) => ({
      productName:    p.productName,
      quantity:       p.quantity,
      amount:         p.amount,
      shift:          p.shift,
      uomDescription: p.uomDescription,
    })),
    totalQty,
    totalAmount,
    display: { totalAmount: fmt(totalAmount) },
  }
}