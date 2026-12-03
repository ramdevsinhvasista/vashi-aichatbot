import '../shared.css'
import './AuthGate.css'

interface AuthGateProps {
  onSignIn: () => void
}

export default function AuthGate({ onSignIn }: AuthGateProps) {
  return (
    <div className="auth-gate">
      <div className="auth-gate-icon" aria-hidden="true">🔒</div>
      <h2 className="auth-gate-heading">Authentication Required</h2>
      <p className="auth-gate-subtitle">
        Session verification is needed to access{' '}
        <strong>ERP Data Views</strong> and the{' '}
        <strong>Agentic Copilot</strong>. Please sign in to continue.
      </p>
      <button className="btn btn-primary" onClick={onSignIn}>
        Sign-in
      </button>
    </div>
  )
}
