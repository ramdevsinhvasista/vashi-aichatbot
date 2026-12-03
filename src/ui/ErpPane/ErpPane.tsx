import type { HarnessSession } from '../../harness/Phase1/HarnessEngine'
import type { CustomerProfile } from '../../harness/services/CustomerProfile/CustomerProfileService'
import type { UserSession } from '../../harness/Phase1/tools/SessionTool'
import type { NavTab } from '../NavBar/NavBar'
import AuthGate from '../AuthGate/AuthGate'
import HomeView from '../HomeView/HomeView'
import NavBar from '../NavBar/NavBar'
import TodayView from './TodayView'
import MonthView from './MonthView'
import './ErpPane.css'

interface ErpPaneProps {
  session: UserSession | null
  activeTab: NavTab
  onTabChange: (tab: NavTab) => void
  onSignIn: () => void
  onLogout: () => void
  onHarnessReady?: (session: HarnessSession) => void
  onProfileReady?: (profile: CustomerProfile) => void
  profile: CustomerProfile | null
}

function TabContent({
  session,
  activeTab,
  profile,
  onHarnessReady,
  onProfileReady,
  onTabChange,
}: {
  session: UserSession
  activeTab: NavTab
  profile: CustomerProfile | null
  onHarnessReady?: (session: HarnessSession) => void
  onProfileReady?: (profile: CustomerProfile) => void
  onTabChange: (tab: NavTab) => void
}) {
  switch (activeTab) {
    case 'home':
      return (
        <HomeView
          session={session}
          onHarnessReady={onHarnessReady}
          onProfileReady={onProfileReady}
          onTabSwitch={onTabChange}
        />
      )
    case 'orders':
      return profile
        ? <TodayView profile={profile} />
        : (
          <div className="erp-pane-stub">
            <span className="erp-pane-stub-icon">📦</span>
            <span className="erp-pane-stub-label">Today's Orders</span>
            <p className="erp-pane-stub-hint">Loading profile…</p>
          </div>
        )
    case 'months':
      return profile
        ? <MonthView profile={profile} />
        : (
          <div className="erp-pane-stub">
            <span className="erp-pane-stub-icon">📅</span>
            <span className="erp-pane-stub-label">Month's View</span>
            <p className="erp-pane-stub-hint">Loading profile…</p>
          </div>
        )
    case 'customers':
      return (
        <div className="erp-pane-stub">
          <span className="erp-pane-stub-icon">👥</span>
          <span className="erp-pane-stub-label">Customers</span>
          <p className="erp-pane-stub-hint">Customer list will render here</p>
        </div>
      )
    case 'cart':
      return (
        <div className="erp-pane-stub">
          <span className="erp-pane-stub-icon">🛒</span>
          <span className="erp-pane-stub-label">Cart</span>
          <p className="erp-pane-stub-hint">Cart items will render here</p>
        </div>
      )
  }
}

export default function ErpPane({
  session,
  activeTab,
  onTabChange,
  onSignIn,
  onLogout,
  onHarnessReady,
  onProfileReady,
  profile,
}: ErpPaneProps) {
  return (
    <div className="erp-pane">
      {session && (
        <NavBar
          session={session}
          activeTab={activeTab}
          onTabChange={onTabChange}
          onLogout={onLogout}
        />
      )}
      <div className="erp-pane-content">
        {session ? (
          <TabContent
            session={session}
            activeTab={activeTab}
            profile={profile}
            onHarnessReady={onHarnessReady}
            onProfileReady={onProfileReady}
            onTabChange={onTabChange}
          />
        ) : (
          <AuthGate onSignIn={onSignIn} />
        )}
      </div>
    </div>
  )
}
