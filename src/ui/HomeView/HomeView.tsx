import { useEffect, useState } from 'react'
import type { CustomerProfile } from '../../harness/services/CustomerProfile/CustomerProfileService'
import { fetchCustomerProfile } from '../../harness/services/CustomerProfile/CustomerProfileService'
import type { HarnessSession } from '../../harness/Phase1/HarnessEngine'
import { initializeCopilotHarness } from '../../harness/Phase1/HarnessEngine'
import type { UserSession } from '../../harness/Phase1/tools/SessionTool'
import type { NavTab } from '../NavBar/NavBar'
import { check11AmCutoffs } from '../../harness/Phase1/tools/CustomerProfileTool'
import './HomeView.css'

// ── Cutoff badge ──────────────────────────────────────────────────────────────

/** Visual urgency level for the cutoff badge on the customer card. */
type CutoffStatus = 'exceeded' | 'critical' | 'warning' | 'ok'

interface CutoffInfo {
  /** CSS modifier class suffix */
  status: CutoffStatus
  /** Text to display in the badge — time string or "Cut-Off Exceeded" */
  display: string
}

/**
 * Derives the cutoff badge state from a live CustomerProfile.
 * Delegates all time parsing and formatting to check11AmCutoffs()
 * in CustomerProfileTool.ts — no duplicate logic here.
 */
function computeCutoffInfo(profile: CustomerProfile): CutoffInfo {
  const { minutesUntilCutoff, isPastCutoff, display } = check11AmCutoffs(profile)
  if (isPastCutoff)         return { status: 'exceeded', display: 'Cut-Off Exceeded' }
  if (minutesUntilCutoff <= 10) return { status: 'critical',  display: display.cutoffTime }
  if (minutesUntilCutoff <= 60) return { status: 'warning',   display: display.cutoffTime }
  return                         { status: 'ok',       display: display.cutoffTime }
}

interface HomeViewProps {
  session: UserSession
  onHarnessReady?: (session: HarnessSession) => void
  onProfileReady?: (profile: CustomerProfile) => void
  onTabSwitch?: (tab: NavTab) => void
}

function fmt(n: number) {
  return '₹\u00a0' + n.toLocaleString('en-IN', { minimumFractionDigits: 2 })
}

/** Deduplicate customerProductDetails by date → [{date, totalQty, totalAmount}] */
function groupByDate(details: CustomerProfile['customerProductDetails']) {
  const map = new Map<string, { qty: number; amount: number }>()
  for (const p of details) {
    const prev = map.get(p.date) ?? { qty: 0, amount: 0 }
    map.set(p.date, { qty: prev.qty + p.quantity, amount: prev.amount + p.amount })
  }
  return Array.from(map.entries()).map(([date, v]) => ({ date, ...v }))
}

// ── Popup type ────────────────────────────────────────────────────────────────

type PopupKind = 'today' | 'month' | null

// ── IndentPopup ───────────────────────────────────────────────────────────────

function IndentPopup({
  kind,
  profile,
  onClose,
  onFullScreen,
}: {
  kind: Exclude<PopupKind, null>
  profile: CustomerProfile
  onClose: () => void
  onFullScreen: () => void
}) {
  const isToday = kind === 'today'

  // Build item list
  const seen = new Set<string>()
  const items = isToday
    ? profile.customerProductDetails.filter((p) => {
        if (seen.has(p.productName)) return false
        seen.add(p.productName)
        return true
      })
    : profile.monthlyProductDetails

  const totalQty    = isToday ? profile.dayQty    : profile.monthlyQty
  const totalAmount = isToday ? profile.dayAmount  : profile.monthlyAmount
  const title       = isToday ? "Today's Indent"  : 'Month to Date'

  return (
    <div className="hv-popup-overlay" onClick={onClose}>
      <div className="hv-popup" onClick={(e) => e.stopPropagation()}>

        {/* Popup header */}
        <div className="hv-popup-header">
          <span className="hv-popup-title">{title}</span>
          <button className="hv-popup-close" onClick={onClose} aria-label="Close">✕</button>
        </div>

        {/* Route + grand total strip */}
        <div className="hv-popup-meta">
          <div className="hv-popup-meta-cell">
            <span className="hv-popup-meta-label">Route</span>
            <span className="hv-popup-meta-value">{profile.routeName}</span>
          </div>
          <div className="hv-popup-meta-cell">
            <span className="hv-popup-meta-label">Total Items</span>
            <span className="hv-popup-meta-value">{totalQty}</span>
          </div>
          <div className="hv-popup-meta-cell">
            <span className="hv-popup-meta-label">Grand Total</span>
            <span className="hv-popup-meta-value hv-popup-amount">{fmt(totalAmount)}</span>
          </div>
        </div>

        {/* Item list */}
        <div className="hv-popup-list">
          {items.slice(0, 12).map((item, i) => (
            <div key={item.productName} className="hv-popup-item">
              <span className="hv-popup-item-num">{i + 1}</span>
              <span className="hv-popup-item-name">{item.productName}</span>
              <span className="hv-popup-item-qty">{item.quantity}</span>
              <span className="hv-popup-item-amt">{fmt(item.amount)}</span>
            </div>
          ))}
          {items.length > 12 && (
            <div className="hv-popup-more">…and {items.length - 12} more items</div>
          )}
        </div>

        {/* Footer — full screen button */}
        <div className="hv-popup-footer">
          <button className="hv-popup-fullscreen-btn" onClick={onFullScreen}>
            ⤢ View Full Screen
          </button>
        </div>

      </div>
    </div>
  )
}

// ── HomeView ──────────────────────────────────────────────────────────────────

export default function HomeView({ session, onHarnessReady, onProfileReady, onTabSwitch }: HomeViewProps) {
  const [profile, setProfile] = useState<CustomerProfile | null>(null)
  const [loading, setLoading]  = useState(true)
  const [error, setError]      = useState<string | null>(null)
  const [popup, setPopup]      = useState<PopupKind>(null)
  const [cutoffInfo, setCutoffInfo] = useState<CutoffInfo | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    setLoading(true)
    setError(null)

    async function run() {
      const data = await fetchCustomerProfile()
      if (signal.aborted) return
      setProfile(data)
      setLoading(false)
      onProfileReady?.(data)                       // ← publish profile up to App
      const harness = await initializeCopilotHarness(data)
      if (signal.aborted) return
      onHarnessReady?.(harness)
    }

    run().catch((e) => {
      if (signal.aborted) return
      console.error('[HomeView] bootstrap failed:', e)
      setError(String(e))
      setLoading(false)
    })

    return () => { controller.abort() }
  }, [session.userId])

  // Recompute cutoff badge every minute — delegates to CustomerProfileTool.check11AmCutoffs
  useEffect(() => {
    if (!profile) return
    setCutoffInfo(computeCutoffInfo(profile))
    const id = setInterval(() => setCutoffInfo(computeCutoffInfo(profile)), 60_000)
    return () => clearInterval(id)
  }, [profile])

  // ── Loading skeleton ──────────────────────────────────────────────────────
  if (loading) {
    return (
      <div className="home-view">
        <div className="home-body">
          <div className="hv-skeleton hv-skeleton-customer" />
          <div className="hv-skeleton hv-skeleton-row" />
          <div className="hv-skeleton hv-skeleton-card" />
          <div className="hv-skeleton hv-skeleton-card" />
          <div className="hv-skeleton hv-skeleton-card hv-skeleton-tall" />
          <p className="hv-loading-label">Loading profile…</p>
        </div>
      </div>
    )
  }

  // ── Error state ───────────────────────────────────────────────────────────
  if (error || !profile) {
    return (
      <div className="home-view">
        <div className="home-body">
          <div className="hv-error-block">
            <span className="hv-error-icon">⚠️</span>
            <p className="hv-error-msg">Failed to load profile data.</p>
            <p className="hv-error-detail">{error}</p>
          </div>
        </div>
      </div>
    )
  }

  const mtdDays = groupByDate(profile.customerProductDetails)

  function openPopup(kind: Exclude<PopupKind, null>) { setPopup(kind) }
  function closePopup() { setPopup(null) }
  function goFullScreen(tab: NavTab) {
    setPopup(null)
    onTabSwitch?.(tab)
  }

  // ── Loaded ────────────────────────────────────────────────────────────────
  return (
    <div className="home-view">
      <div className="home-body">

        {/* Customer card */}
        <div className="hv-card hv-card-customer">
          <div className="hv-avatar" aria-hidden="true">
            <span className="hv-avatar-initials">
              {profile.customerName.slice(0, 2).toUpperCase()}
            </span>
          </div>
          <div className="hv-customer-info">
            <span className="hv-customer-name">{profile.customerName}</span>
            <span className="hv-customer-meta">Customer ID: {profile.customerId}</span>
            <span className="hv-customer-meta">{profile.routeName}</span>
          </div>
          {cutoffInfo && (
            <div className={`hv-cutoff-badge hv-cutoff-${cutoffInfo.status}`}>
              <span className="hv-cutoff-label">Cut-off</span>
              <span className="hv-cutoff-time">{cutoffInfo.display}</span>
            </div>
          )}
        </div>

        {/* Security Deposit */}
        <div className="hv-card hv-card-row">
          <span className="hv-card-label">Security Deposit:</span>
          <span className="hv-card-value">{fmt(profile.securityDepositAmount)}</span>
        </div>

        {/* Disclaimer */}
        <div className="hv-disclaimer">
          <span className="hv-disclaimer-icon" aria-hidden="true">ℹ️</span>
          <span>Amount / Rate / Balance shown in the app are estimates and not actuals</span>
        </div>

        {/* Total Balance (Advance) */}
        <div className="hv-card">
          <span className="hv-card-section-title">Total balance (Advance)</span>
          <span className="hv-card-big-amount">{fmt(profile.advanceBalance)}</span>
          {profile.outStandingBalanceDate && (
            <span className="hv-card-balance-label">
              Balance as on {profile.outStandingBalanceDate}
            </span>
          )}
          {!profile.outStandingBalanceDate && (
            <span className="hv-card-balance-label">Balance as on</span>
          )}
        </div>

        {/* Today's Indent — clickable → popup */}
        <div className="hv-card">
          <div className="hv-card-row-spaced">
            <span className="hv-card-section-title">Today's Indent</span>
            <span className="hv-card-date">
              ({new Date().toLocaleDateString('en-IN', {
                day: '2-digit', month: 'short', year: 'numeric',
              })})
            </span>
          </div>
          <button className="hv-card-row-spaced hv-clickable hv-btn-row" onClick={() => openPopup('today')}>
            <span className="hv-card-label">
              Total Items: <strong>{profile.dayQty}</strong>
            </span>
            <span className="hv-chevron">›</span>
          </button>
          <div className="hv-card-row-spaced">
            <span className="hv-card-label">Total Amount:</span>
            <span className="hv-card-value">{fmt(profile.dayAmount)}</span>
          </div>
        </div>

        {/* Month to Date — clickable → popup */}
        <div className="hv-card">
          <button className="hv-card-row-spaced hv-clickable hv-btn-row" onClick={() => openPopup('month')}>
            <span className="hv-card-section-title">Month to Date</span>
            <div className="hv-mtd-right">
              <span className="hv-card-value">{fmt(profile.monthlyAmount)}</span>
              <span className="hv-chevron">›</span>
            </div>
          </button>
          <div className="hv-mtd-timeline">
            {mtdDays.map((entry, i) => (
              <div key={entry.date} className="hv-mtd-row">
                <div className="hv-mtd-dot-col">
                  <span className="hv-mtd-dot" />
                  {i < mtdDays.length - 1 && <span className="hv-mtd-line" />}
                </div>
                <div className="hv-mtd-content">
                  <span className="hv-mtd-date">{entry.date}</span>
                  <span className="hv-mtd-qty">Consumed Qty: {entry.qty}</span>
                </div>
                <div className="hv-mtd-right">
                  <span className="hv-card-value">{fmt(entry.amount)}</span>
                </div>
              </div>
            ))}
          </div>
        </div>

      </div>

      {/* Popup */}
      {popup && (
        <IndentPopup
          kind={popup}
          profile={profile}
          onClose={closePopup}
          onFullScreen={() => goFullScreen(popup === 'today' ? 'orders' : 'months')}
        />
      )}
    </div>
  )
}
