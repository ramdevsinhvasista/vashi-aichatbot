import type { UserSession } from '../../harness/Phase1/tools/SessionTool'
import '../shared.css'
import './TopBar.css'

interface TopBarProps {
  session: UserSession | null
  onLogout: () => void
}

export default function TopBar({ session, onLogout }: TopBarProps) {
  return (
    <header className="top-bar">
      <span className="top-bar-title">Enterprise Workspace</span>
      <div className="top-bar-right">
        {session ? (
          <>
            <span className="user-badge" title={`Token: ${session.token}`}>
              <span className="user-dot" aria-hidden="true" />
              {session.userId}
            </span>
            <button className="btn btn-ghost btn-sm" onClick={onLogout}>
              Logout
            </button>
          </>
        ) : (
          <span className="top-bar-hint">Sign in to unlock ERP access</span>
        )}
      </div>
    </header>
  )
}
