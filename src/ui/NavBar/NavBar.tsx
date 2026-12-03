import type { UserSession } from '../../harness/Phase1/tools/SessionTool'
import './NavBar.css'

export type NavTab = 'home' | 'orders' | 'months' | 'customers' | 'cart'

const NAV_ITEMS: { id: NavTab; icon: string; label: string }[] = [
  { id: 'home',      icon: '🏠', label: 'Home' },
  { id: 'orders',    icon: '📦', label: "Today's Orders" },
  { id: 'months',    icon: '📅', label: "Month's" },
  { id: 'customers', icon: '👥', label: 'Customers' },
  { id: 'cart',      icon: '🛒', label: 'Cart' },
]

interface NavBarProps {
  session: UserSession | null
  activeTab: NavTab
  onTabChange: (tab: NavTab) => void
  onLogout: () => void
}

export default function NavBar({ session, activeTab, onTabChange, onLogout }: NavBarProps) {
  return (
    <nav className="nav-bar" aria-label="Main navigation">
      {/* Tab items */}
      <div className="nav-bar-items">
        {NAV_ITEMS.map(({ id, icon, label }) => (
          <button
            key={id}
            className={`nav-item${activeTab === id ? ' active' : ''}`}
            onClick={() => onTabChange(id)}
            title={label}
            aria-current={activeTab === id ? 'page' : undefined}
          >
            <span className="nav-item-icon" aria-hidden="true">{icon}</span>
            <span className="nav-item-label">{label}</span>
          </button>
        ))}
      </div>

      {/* Logout at the bottom — only shown when authenticated */}
      {session && (
        <div className="nav-bar-bottom">
          <button
            className="nav-item nav-item-logout"
            onClick={onLogout}
            title="Logout"
          >
            <span className="nav-item-icon" aria-hidden="true">🚪</span>
            <span className="nav-item-label">Logout</span>
          </button>
        </div>
      )}
    </nav>
  )
}
