import type { CustomerProductDetail }    from './CustomerProductDetail'
import type { DisableFeatureDetail }     from './DisableFeatureDetail'
import type { MonthlyProductDetail }     from './MonthlyProductDetail'
import type { OutletClassificationType } from './OutletClassificationType'
import type { ProductDetailSummary }     from './ProductDetailSummary'
import type { SubscriptionData }         from './SubscriptionData'

export interface CustomerDetailsMap {
  facilityId: number
  facilityName: string
  customerName: string
  customerFacilityCode: number
  externalId: string
  partyId: number
  customerCategory: string
  customerType: string
  customerProfileImageUrl: string
  profileImageUrl: string
  address: string
  address1: string
  address2: string
  city: string
  state: string
  postalCode: string
  contactNo: number
  emailId: string
  gstNumber: string
  latitude: string
  longitude: string
  customerLat: string
  customerLang: string
  latlangIndicator: string
  gisOutletId: string
  routeId: number
  routeName: string
  salesOfficeId: string
  salesOfficeName: string
  sequenceNum: number
  referralFacilityId: string
  referralName: string
  refType: string | null
  channel: string | null
  supplyType: string
  multiDropPoint: string
  shipToParty: string
  balance: string
  availableLimit: number
  utilizedLimit: string
  creditLimit: number
  creditBalance: string
  securityDepositAmount: number
  securityDepositCooler: number
  securityDepositCrates: number
  sequrityDepAmount: string
  ObBalanceAmount: string
  outStandingBalance: number
  outStandingBalanceDate: string
  totBalanceAmount: number | string
  netPayable: number
  todayDueAmount: number
  deliveryCharges: number
  neftAccNum: string
  neftIfscCode: string
  virtualAccountNumber: string
  cutOffTime: string
  dayQty: number
  dayQtyStr: string
  dayAmount: number
  deliveryDateTime: string
  cratesClosingBalance: string
  monthlyQty: number
  monthlyQtyAsStr: string
  mothlyAmount: number
  milkIndentsList: unknown[]
  bannersDataList: unknown[]
  MonthlyProductDetails: MonthlyProductDetail[]
  customerProductDetails: CustomerProductDetail[]
  productDetails: ProductDetailSummary[]
  subscriptionDataList: SubscriptionData[]
  disableFeatureDetails: DisableFeatureDetail[]
  outLetClassificationTypes: OutletClassificationType[]
  OutletClassification: string
  supplierName: string
  supplierPartyId: number
  supplierContactNo: number
  supplierLoginType: string
  supplierLogoUrl: string | null
  supplierLogoUrlS3: string
  logoImageUrlS3: string
  appVersionName: string
  latestAppVersion: number
  updateAppVersionCountReminder: number
  isSuperStockistWithMultiUomConsolidation: string
  enableProfileImageForRetailer: string
  allowPhotoCaptureInAddRetailer: string
  displayTrackDeliveries: string
  forcePayBeforeIndent: string
  walkinCustomer: string
  walletCustomer: string
  custGrpEnumType: string
  customerCategoryId: string
  mccTypeId: number | null
  comments: string
  outletType: string
}
