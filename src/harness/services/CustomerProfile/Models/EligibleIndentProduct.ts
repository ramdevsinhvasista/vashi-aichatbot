export interface EligibleIndentProduct {
  productId: number
  description: string
  mrp: string
  crateQty: number | string
  quantityIncluded: string
  uomDescription: string
  productUomDescription: string
  allowDecimals: string
  isPromoProduct: string
  isLtrOrKgBucketPrice: number
  ltrConvFactor: number
  catProductSeq: string
  productFrequenceType: string
  producturl: string
  producturls3: string
  promoName: string
  multiUoms: unknown[]
}
