// ─────────────────────────────────────────────────────────────────────────────
// CustomerProfileService.ts
//
// Reads CustomerProfileResponse.json (3-second simulated delay).
// To go live: replace fetchCustomerProfile() body with a real fetch() call.
// Models live in ./Models/ — imported here and re-exported for consumers.
// ─────────────────────────────────────────────────────────────────────────────

import type { CustomerProfile }         from './Models/CustomerProfile'
import type { CustomerProfileResponse } from './Models/CustomerProfileResponse'
import responseJson                     from './CustomerProfileResponse.json'

const SIMULATED_DELAY_MS = import.meta.env.DEV ? 800 : 3000
export const API_URL     = '/api/customer/profile'   // set when backend is ready

// ── Parser ────────────────────────────────────────────────────────────────────

function parse(raw: CustomerProfileResponse): CustomerProfile {
  const d = raw.customerDetailsMap
  return {
    customerName:           d.customerName || d.facilityName,
    customerId:             d.customerFacilityCode,
    routeName:              d.routeName,
    city:                   d.city,
    securityDepositAmount:  d.securityDepositAmount,
    advanceBalance:         d.availableLimit,
    outStandingBalance:     d.outStandingBalance,
    outStandingBalanceDate: d.outStandingBalanceDate,
    dayQty:                 d.dayQty,
    dayAmount:              d.dayAmount,
    monthlyQty:             d.monthlyQty,
    monthlyAmount:          d.mothlyAmount,
    customerProductDetails: d.customerProductDetails.map((p) => ({ ...p })),
    monthlyProductDetails:  d.MonthlyProductDetails.map((p) => ({ ...p })),
    cutOffTime:             d.cutOffTime ?? '11:00 am',
  }
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Returns the parsed CustomerProfile.
 * Currently reads from CustomerProfileResponse.json with a simulated delay.
 *
 * To switch to a real endpoint, replace with:
 *   const res = await fetch(API_URL)
 *   if (!res.ok) throw new Error(`${res.status} ${res.statusText}`)
 *   return parse(await res.json())
 */
export async function fetchCustomerProfile(): Promise<CustomerProfile> {
  await new Promise<void>((resolve) => setTimeout(resolve, SIMULATED_DELAY_MS))
  return parse(responseJson as unknown as CustomerProfileResponse)
}

// Re-export all model types — consumers import from this single entry point
export type { CustomerProfile }         from './Models/CustomerProfile'
export type { CustomerProductDetail }   from './Models/CustomerProductDetail'
export type { MonthlyProductDetail }    from './Models/MonthlyProductDetail'
export type { CustomerProfileResponse } from './Models/CustomerProfileResponse'
export type { CustomerDetailsMap }      from './Models/CustomerDetailsMap'
