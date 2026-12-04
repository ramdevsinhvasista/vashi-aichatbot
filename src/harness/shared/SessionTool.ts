/**
 * SessionTool.ts
 *
 * Single authority for all session management in the Agentic Harness.
 *
 * Responsibilities:
 *  - Store / retrieve the authenticated UserSession in localStorage
 *  - Enforce same-day validity: a session created on day D is invalid on day D+1
 *  - Track whether the user has already logged in today (for greeting/UX logic)
 *  - Provide a typed interface for agents and tools to query session state
 *
 * Agents and tools should import from here, not from session.ts.
 */

// ── Types ─────────────────────────────────────────────────────────────────────

/** Time-of-day salutation resolved from the local system clock. */
export type TimeGreeting = 'Good morning' | 'Good afternoon' | 'Good evening'

export interface UserSession {
  userId: string
  role: 'customer' | 'employee'
  /** Opaque token — replace with a real JWT / OAuth token when backend is ready */
  token: string
  /** ISO date string "YYYY-MM-DD" of the day the session was created */
  loginDate: string
  /** ISO timestamp of first login for this calendar day */
  firstLoginAt: string
}

/** Summary returned to agents / UI about the current session state */
export interface SessionStatus {
  isAuthenticated: boolean
  isExpired: boolean          // true when loginDate ≠ today
  hasLoggedInToday: boolean   // true even after logout if they logged in earlier today
  session: UserSession | null
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function todayISO(): string {
  return new Date().toISOString().slice(0, 10)   // "YYYY-MM-DD"
}

// ── Greeting helpers (used by GreetingAgent) ──────────────────────────────────

/**
 * Resolves a time-of-day salutation from the local system clock.
 * Before 12:00 → "Good morning", before 17:00 → "Good afternoon", else "Good evening".
 */
export function resolveTimeGreeting(): TimeGreeting {
  const hour = new Date().getHours()
  if (hour < 12) return 'Good morning'
  if (hour < 17) return 'Good afternoon'
  return 'Good evening'
}

/** Shape returned by {@link checkAndMarkSameDaySession}. */
export interface SameDaySessionResult {
  /** True when the customer already opened the workspace earlier today. */
  isReloadSameDay: boolean
}

const SAME_DAY_KEY_PREFIX = 'erp_same_day_'

/**
 * Checks whether this customer has already visited today.
 * Records the visit in localStorage so subsequent loads return `isReloadSameDay: true`.
 *
 * @param customerId - Unique numeric customer identifier from the profile.
 */
export function checkAndMarkSameDaySession(customerId: number): SameDaySessionResult {
  const key   = `${SAME_DAY_KEY_PREFIX}${customerId}`
  const today = todayISO()
  const isReloadSameDay = localStorage.getItem(key) === today
  localStorage.setItem(key, today)
  return { isReloadSameDay }
}

// ── Storage keys ──────────────────────────────────────────────────────────────

const SESSION_KEY       = 'erp_session'
const LOGGED_TODAY_KEY  = 'erp_logged_today'   // tracks "logged in today" across logouts

// ── Internal state ────────────────────────────────────────────────────────────

function readFromStorage(): UserSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY)
    if (!raw) return null
    const session = JSON.parse(raw) as UserSession
    // Expire immediately if from a previous day
    if (session.loginDate !== todayISO()) {
      localStorage.removeItem(SESSION_KEY)
      return null
    }
    return session
  } catch {
    return null
  }
}

let _session: UserSession | null = readFromStorage()

// ── SessionTool — public interface for agents and tools ───────────────────────

export const SessionTool = {
  /**
   * Returns the current valid session, or null if not authenticated / expired.
   * Agents call this to check auth before executing any domain action.
   */
  getSession(): UserSession | null {
    return _session
  },

  /**
   * Full status snapshot — use this for greeting logic and UX state.
   */
  getStatus(): SessionStatus {
    const today = todayISO()
    return {
      isAuthenticated:  _session !== null,
      isExpired:        _session !== null && _session.loginDate !== today,
      hasLoggedInToday: localStorage.getItem(LOGGED_TODAY_KEY) === today,
      session:          _session,
    }
  },

  /**
   * Creates and persists a new session for today.
   * Records the first-login-of-the-day timestamp.
   */
  login(userId: string, role: UserSession['role'], token: string): UserSession {
    const today    = todayISO()
    const existing = readFromStorage()

    // Preserve firstLoginAt if they already logged in today, otherwise stamp now
    const firstLoginAt =
      existing?.loginDate === today ? existing.firstLoginAt : new Date().toISOString()

    const session: UserSession = { userId, role, token, loginDate: today, firstLoginAt }
    _session = session
    localStorage.setItem(SESSION_KEY, JSON.stringify(session))
    localStorage.setItem(LOGGED_TODAY_KEY, today)   // survives logout
    return session
  },

  /**
   * Ends the active session but preserves the "logged in today" tracker.
   */
  logout(): void {
    _session = null
    localStorage.removeItem(SESSION_KEY)
    // LOGGED_TODAY_KEY intentionally kept — user did log in today
  },

  /**
   * Hard-resets everything including the daily tracker.
   * Use only for testing or explicit "forget me" flows.
   */
  reset(): void {
    _session = null
    localStorage.removeItem(SESSION_KEY)
    localStorage.removeItem(LOGGED_TODAY_KEY)
  },
}
