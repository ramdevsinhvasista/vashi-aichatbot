/**
 * App.tsx — root composition layer.
 *
 * Golden Rule: Every UI component lives in its own file under src/ui/.
 * App.tsx only owns top-level state and wires components together.
 * No inline styles, no JSX markup beyond the shell <div>.
 */
import { useState } from 'react'
import './App.css'
import type { HarnessSession } from './harness/Phase1/HarnessEngine'
import { SessionTool, type UserSession } from './harness/Phase1/tools/SessionTool'
import type { CustomerProfile } from './harness/services/CustomerProfile/CustomerProfileService'
import ChatPane from './ui/ChatPane/ChatPane'
import ConfirmDialog from './ui/ConfirmDialog/ConfirmDialog'
import ErpPane from './ui/ErpPane/ErpPane'
import type { NavTab } from './ui/NavBar/NavBar'
import SignInModal from './ui/SignInModal/SignInModal'
import SplitScreen from './ui/SplitScreen/SplitScreen'
import TopBar from './ui/TopBar/TopBar'

export default function App() {
  // SessionTool reads localStorage and enforces same-day expiry on init
  const [session, setSession]           = useState<UserSession | null>(() => SessionTool.getSession())
  const [harnessSession, setHarnessSession] = useState<HarnessSession | null>(null)
  const [profile, setProfile]           = useState<CustomerProfile | null>(null)
  const [modalOpen, setModalOpen]       = useState(false)
  const [logoutConfirm, setLogoutConfirm] = useState(false)
  const [activeTab, setActiveTab]       = useState<NavTab>('home')

  function handleLogin(userId: string, password: string, role: UserSession['role']) {
    void password
    const token = btoa(`${userId}:${Date.now()}`)
    const newSession = SessionTool.login(userId, role, token)
    setSession(newSession)
    setModalOpen(false)
  }

  function handleLogout() {
    SessionTool.logout()
    setSession(null)
    setHarnessSession(null)
    setLogoutConfirm(false)
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100svh', overflow: 'hidden' }}>
      <TopBar session={session} onLogout={() => setLogoutConfirm(true)} />

      <SplitScreen
        left={{
          title: session ? 'ERP Data Views' : 'Access Required',
          noPadding: true,
          children: (
            <ErpPane
              session={session}
              activeTab={activeTab}
              onTabChange={setActiveTab}
              onSignIn={() => setModalOpen(true)}
              onLogout={() => setLogoutConfirm(true)}
              onHarnessReady={setHarnessSession}
              onProfileReady={setProfile}
              profile={profile}
            />
          ),
        }}
        right={{
          title: 'Context-Aware Agentic Copilot',
          children: (
            <ChatPane
              session={session}
              harnessSession={harnessSession}
              onViewRequest={setActiveTab}
            />
          ),
        }}
      />

      {modalOpen && (
        <SignInModal onLogin={handleLogin} onClose={() => setModalOpen(false)} />
      )}

      {logoutConfirm && (
        <ConfirmDialog
          title="Sign out"
          message="Are you sure you want to log out of this session?"
          confirmLabel="Logout"
          cancelLabel="Stay"
          danger
          onConfirm={handleLogout}
          onCancel={() => setLogoutConfirm(false)}
        />
      )}
    </div>
  )
}
