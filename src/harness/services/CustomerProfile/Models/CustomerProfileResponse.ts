import type { CustomerDetailsMap }    from './CustomerDetailsMap'
import type { EligibleIndentProduct } from './EligibleIndentProduct'

export interface RtSubsDetail {
  routeId: number
  shift: string
  subscriptionId: number
}

/** Root shape of the raw API response — maps 1-to-1 with CustomerProfileResponse.json */
export interface CustomerProfileResponse {
  customerDetailsMap: CustomerDetailsMap
  customerReplenishLevel: number
  deliveryInstructionTypes: unknown[]
  deliveryType: string
  description: string
  eligibleIndentProducts: EligibleIndentProduct[]
  enableCustAckInProfile: string
  enableLtrsDisplay: string
  isCartCustomer: string
  isDistributor: string
  isFreshDairyUser: string
  isPrepaidCustomer: string
  isWalkinCustomer: string
  paymentCutoff: string
  paymentCutoffMsg: string
  paymentMode: string
  platformCharges: number
  rtSubsDetailList: RtSubsDetail[]
  targetDetailsMap: Record<string, unknown>
  walletDatesWiseCustomer: string
}
