import type { CustomerProductDetail } from './CustomerProductDetail'
import type { MonthlyProductDetail }  from './MonthlyProductDetail'

/**
 * Clean parsed application model — decoupled from raw API field names.
 * This is what the UI and other services consume.
 * Produced by the parser inside CustomerProfileService.ts.
 */
export interface CustomerProfile {
  /** Display name — falls back to facilityName when customerName is empty */
  customerName: string
  customerId: number
  routeName: string
  city: string
  securityDepositAmount: number
  /** Advance wallet balance (maps to availableLimit in raw response) */
  advanceBalance: number
  outStandingBalance: number
  outStandingBalanceDate: string
  dayQty: number
  dayAmount: number
  monthlyQty: number
  monthlyAmount: number
  customerProductDetails: CustomerProductDetail[]
  monthlyProductDetails: MonthlyProductDetail[]
  /** Cutoff time string from API, e.g. "11:00 am" or "11:30 am" */
  cutOffTime: string
}
