export interface SubscriptionData {
  subscriptionId: number
  subscriptionTypeId: string
  CustomerId: number
  CustomerName: string
  customerFacilityCode: number
  facilityName: string
  routeId: number
  routeName: string
  date: string
  dateFlag: string
  count: string
  tripNum: number | null
  productDetails: unknown[]
  routeProductList: unknown[]
}
