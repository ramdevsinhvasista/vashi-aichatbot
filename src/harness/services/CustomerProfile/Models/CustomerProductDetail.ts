export interface CustomerProductDetail {
  productId: string
  productName: string
  categoryType: string
  custId: number
  date: string              // "DD-MM-YYYY"
  quantity: number
  quantityAsStr: string
  amount: number
  mrp: number
  price: number
  crateQty: number
  qtyInPkts: number
  routeId: number
  routeCode: string
  shift: string             // "AM" | "PM"
  uomDescription: string
  productUomDescription: string
}
