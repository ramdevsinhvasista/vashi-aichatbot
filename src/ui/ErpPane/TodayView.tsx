import type { CustomerProfile } from '../../harness/services/CustomerProfile/CustomerProfileService'
import './TodayView.css'

function fmt(n: number) {
  return '₹\u00a0' + n.toLocaleString('en-IN', { minimumFractionDigits: 2 })
}

interface TodayViewProps {
  profile: CustomerProfile
}

export default function TodayView({ profile }: TodayViewProps) {
  // Deduplicate by productName (same product can appear multiple times)
  const seen = new Set<string>()
  const items = profile.customerProductDetails.filter((p) => {
    if (seen.has(p.productName)) return false
    seen.add(p.productName)
    return true
  })

  return (
    <div className="tv-shell">
      {/* Header */}
      <div className="tv-header">
        <div className="tv-header-title">
          <span className="tv-header-icon">📦</span>
          <span>Today's Orders</span>
        </div>
        <span className="tv-header-date">
          {new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
        </span>
      </div>

      {/* Summary row */}
      <div className="tv-summary">
        <div className="tv-summary-cell">
          <span className="tv-summary-label">Route</span>
          <span className="tv-summary-value">{profile.routeName}</span>
        </div>
        <div className="tv-summary-cell">
          <span className="tv-summary-label">Total Items</span>
          <span className="tv-summary-value">{profile.dayQty}</span>
        </div>
        <div className="tv-summary-cell">
          <span className="tv-summary-label">Grand Total</span>
          <span className="tv-summary-value tv-summary-amount">{fmt(profile.dayAmount)}</span>
        </div>
      </div>

      {/* Product list */}
      <div className="tv-list-wrap">
        <table className="tv-table">
          <thead>
            <tr>
              <th className="tv-th">#</th>
              <th className="tv-th tv-th-left">Product</th>
              <th className="tv-th">Shift</th>
              <th className="tv-th">Qty</th>
              <th className="tv-th">UOM</th>
              <th className="tv-th tv-th-right">Amount</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item, i) => (
              <tr key={item.productName} className={i % 2 === 0 ? 'tv-tr-even' : 'tv-tr-odd'}>
                <td className="tv-td tv-td-num">{i + 1}</td>
                <td className="tv-td tv-td-name">{item.productName}</td>
                <td className="tv-td tv-td-center">{item.shift}</td>
                <td className="tv-td tv-td-center">{item.quantity}</td>
                <td className="tv-td tv-td-center">{item.uomDescription}</td>
                <td className="tv-td tv-td-right">{fmt(item.amount)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="tv-foot">
              <td className="tv-td" colSpan={3} />
              <td className="tv-td tv-td-center tv-foot-qty">{profile.dayQty}</td>
              <td className="tv-td" />
              <td className="tv-td tv-td-right tv-foot-amount">{fmt(profile.dayAmount)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  )
}
