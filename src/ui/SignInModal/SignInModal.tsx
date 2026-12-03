import { useState } from 'react'
import type { UserSession } from '../../harness/Phase1/tools/SessionTool'
import '../shared.css'
import './SignInModal.css'

type LoginRole = UserSession['role']

const DEMO: Record<LoginRole, { id: string; password: string; placeholder: string }> = {
  customer: { id: 'CUST-707',  password: 'demo123', placeholder: 'Customer ID' },
  employee: { id: 'EMP-101',   password: 'demo123', placeholder: 'Employee ID' },
}

interface SignInModalProps {
  onLogin: (userId: string, password: string, role: LoginRole) => void
  onClose: () => void
}

interface FormState {
  id: string
  password: string
  error: string
}

export default function SignInModal({ onLogin, onClose }: SignInModalProps) {
  const [role, setRole] = useState<LoginRole>('customer')
  const [form, setForm] = useState<FormState>({
    id: DEMO.customer.id,
    password: DEMO.customer.password,
    error: '',
  })

  function switchRole(next: LoginRole) {
    setRole(next)
    setForm({ id: DEMO[next].id, password: DEMO[next].password, error: '' })
  }

  function handleSubmit() {
    if (!form.id.trim() || !form.password.trim()) {
      setForm((f) => ({ ...f, error: 'ID and Password are required.' }))
      return
    }
    onLogin(form.id.trim(), form.password.trim(), role)
  }

  const demo = DEMO[role]

  return (
    <div
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Sign In"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="modal-card">
        <button className="modal-close" onClick={onClose} aria-label="Close">✕</button>
        <h2 className="modal-heading">Sign In</h2>

        {/* ── Role tabs ── */}
        <div className="modal-tabs" role="tablist">
          <button
            role="tab"
            className={`modal-tab${role === 'customer' ? ' modal-tab--active' : ''}`}
            aria-selected={role === 'customer'}
            onClick={() => switchRole('customer')}
          >
            👤 Customer
          </button>
          <button
            role="tab"
            className={`modal-tab${role === 'employee' ? ' modal-tab--active' : ''}`}
            aria-selected={role === 'employee'}
            onClick={() => switchRole('employee')}
          >
            🏢 Employee
          </button>
        </div>

        <p className="modal-hint">
          Demo: <code>{demo.id}</code> / <code>{demo.password}</code>
        </p>

        <label className="field-label" htmlFor="auth-id">{demo.placeholder}</label>
        <input
          id="auth-id"
          className="field-input"
          type="text"
          placeholder={demo.placeholder}
          value={form.id}
          onChange={(e) => setForm((f) => ({ ...f, id: e.target.value, error: '' }))}
          onKeyDown={(e) => e.key === 'Enter' && handleSubmit()}
          autoComplete="username"
        />

        <label className="field-label" htmlFor="auth-password">Password</label>
        <input
          id="auth-password"
          className="field-input"
          type="password"
          placeholder="Password"
          value={form.password}
          onChange={(e) => setForm((f) => ({ ...f, password: e.target.value, error: '' }))}
          onKeyDown={(e) => e.key === 'Enter' && handleSubmit()}
          autoComplete="current-password"
        />

        {form.error && <p className="field-error">{form.error}</p>}

        <div className="modal-actions">
          <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" onClick={handleSubmit}>Login</button>
        </div>
      </div>
    </div>
  )
}
