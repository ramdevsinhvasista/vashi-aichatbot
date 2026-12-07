/**
 * @file ChatPane.tsx
 * @description Interactive Agentic Copilot chat panel.
 *
 * UI Responsibilities:
 * - Renders chronological user/assistant conversation bubbles.
 * - Per-assistant bubble: agentId badge, resolutionTier chip, durationMs, tokens.
 * - Collapsible A2A Bridge Traces panel (per-turn telemetry).
 * - Collapsible Live Agent Registry panel (all registered AgentManifests + tools).
 * - Animated typing indicator while the agent pipeline is in-flight.
 * - Input row with Enter key support and disabled state management.
 * - Feedback bar ("Found useful? Yes | No") on the last assistant bubble (hover-reveal).
 *   On "No": calls harnessSession.reviewLastAnswer() and replaces the bubble in-place.
 */

import { useEffect, useRef, useState } from 'react'
import type { UserSession } from '../../harness/shared/SessionTool'
import type {
  BridgeTrace,
  AgentManifest,
  TurnResponse,
  ResolutionTier,
  CutoffAlertLevel,
} from '../../harness/shared/copilotTypes'
import type { CopilotSession } from '../../harness/WorkflowGateway'
import type { NavTab } from '../NavBar/NavBar'
import type { LangTelemetry } from '../../localization/types'
import { classifyLLMEligibility } from '../../harness/shared/copilotTypes'
import '../shared.css'
import './ChatPane.css'

// ── Message model ─────────────────────────────────────────────────────────────

type FeedbackState = 'pending' | 'helpful' | 'reviewing' | 'reviewed'

type ChatMessage =
  | { role: 'user'; text: string }
  | {
      role: 'assistant'
      text: string
      agentId?: string
      resolutionTier?: ResolutionTier
      tokensUsed?: number
      durationMs?: number
      traces?: BridgeTrace[]
      feedback: FeedbackState
      /** Greeting bubble only — drives green/red CSS accent */
      cutoffAlert?: CutoffAlertLevel
      /** Language Bridge telemetry — present when bridge processed this turn */
      langTelemetry?: LangTelemetry
    }

// ── Props ─────────────────────────────────────────────────────────────────────

interface ChatPaneProps {
  session: UserSession | null
  harnessSession?: CopilotSession | null
  /** Called when UIAgent responds with OPEN_VIEW — switches the ERP tab */
  onViewRequest?: (view: NavTab) => void
}

// ── Sub-components ────────────────────────────────────────────────────────────

/** Renders markdown-lite **bold** and *italic* inside a span. */
function RichText({ text }: { text: string }) {
  return (
    <>
      {text.split(/(\*\*[^*]+\*\*)/g).map((p, i) =>
        p.startsWith('**') && p.endsWith('**')
          ? <strong key={i}>{p.slice(2, -2)}</strong>
          : <span key={i}>{p}</span>
      )}
    </>
  )
}

/** Renders a multiline assistant reply — each '\n' becomes its own paragraph. */
function AssistantText({ text }: { text: string }) {
  return (
    <>
      {text.split('\n').map((line, i) => (
        <p key={i} className="chat-line"><RichText text={line} /></p>
      ))}
    </>
  )
}

/** Language Bridge Proof-of-Work pill — sits in the footer row beside A2A traces. */
function LangBridgePill({ t }: { t: LangTelemetry }) {
  const isT1 = t.tier === 'TIER_1_OFFLINE'
  const isT2 = t.tier === 'TIER_2_HYBRID'

  const label = isT1
    ? `LangBridge: Tier 1 Offline • ${t.primaryLanguage} (${Math.round(t.confidence * 100)}%) • ${t.bridgeLatencyMs}ms`
    : isT2
      ? `LangBridge: Tier 2 Hybrid • ${t.primaryLanguage} [${t.scriptStyle}] (${Math.round(t.confidence * 100)}%) • ${t.bridgeLatencyMs}ms`
      : `LangBridge: English • ${t.bridgeLatencyMs}ms`

  const tierClass = isT1 ? 'lb-tier-1' : isT2 ? 'lb-tier-2' : 'lb-tier-fallback'

  return (
    <span
      className={`lb-pill ${tierClass}`}
      title={`Canonical EN: "${t.candidateEnglish}"`}
    >
      {label}
    </span>
  )
}

/** Per-message telemetry header: agentId badge + resolutionTier chip + timing. */
function TelemetryHeader({
  agentId,
  resolutionTier,
  tokensUsed = 0,
  durationMs,
}: {
  agentId?: string
  resolutionTier?: ResolutionTier
  tokensUsed?: number
  durationMs?: number
}) {
  if (!agentId && !resolutionTier) return null
  const isLocal = !resolutionTier || resolutionTier === 'LOCAL_DETERMINISTIC'
  return (
    <div className="tel-header">
      {agentId && <span className="tel-agent">{agentId}</span>}
      <span className={`tel-tier ${isLocal ? 'tel-tier-local' : 'tel-tier-ai'}`}>
        {isLocal ? 'LOCAL SILICON' : 'AI ESCALATED'}
      </span>
      <span className="tel-tokens">{tokensUsed} Tokens</span>
      {durationMs !== undefined && <span className="tel-ms">{durationMs} ms</span>}
    </div>
  )
}

/** Collapsible A2A Bridge Traces panel for a single assistant turn. */
function TracesPanel({ traces }: { traces: BridgeTrace[] }) {
  if (traces.length === 0) return null
  return (
    <details className="trace-details">
      <summary className="trace-badge">
        <span className="trace-chip">A2A Bridge Traces</span>
        <span className="trace-sep">•</span>
        <span className="trace-hop">{traces[0].hop}</span>
        <span className="trace-sep">({traces.length} hop{traces.length !== 1 ? 's' : ''})</span>
      </summary>
      <pre className="trace-json">{JSON.stringify(traces, null, 2)}</pre>
    </details>
  )
}

/** Collapsible live Agent Registry panel showing all registered agents and tools. */
function RegistryPanel({ registry }: { registry: AgentManifest[] }) {
  if (registry.length === 0) return null
  return (
    <details className="registry-details">
      <summary className="registry-badge">
        <span className="trace-chip">Agent Registry</span>
        <span className="trace-sep">•</span>
        <span className="registry-count">{registry.length} agents registered</span>
      </summary>
      <div className="registry-body">
        {registry.map((agent) => (
          <div key={agent.agentId} className="registry-agent">
            <div className="registry-agent-header">
              <span className="registry-agent-id">{agent.agentId}</span>
              <span className="registry-agent-role">{agent.role}</span>
            </div>
            {agent.tools.length > 0 && (
              <ul className="registry-tools">
                {agent.tools.map((tool) => (
                  <li key={tool.intent} className="registry-tool">
                    <span className={`registry-cost ${tool.costType === 'LOCAL_ZERO_TOKEN' ? 'registry-cost-local' : 'registry-cost-llm'}`}>
                      {tool.costType === 'LOCAL_ZERO_TOKEN' ? '⚡' : '🤖'}
                    </span>
                    <span className="registry-tool-intent">{tool.intent}</span>
                    <span className="registry-tool-desc">{tool.description}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </div>
    </details>
  )
}

/** Animated typing indicator shown while the agent pipeline is in-flight. */
function TypingIndicator() {
  return (
    <div className="chat-bubble assistant chat-typing">
      <span className="typing-dot" />
      <span className="typing-dot" />
      <span className="typing-dot" />
    </div>
  )
}

/**
 * Hover-reveal feedback bar shown only on the last assistant bubble.
 * - "Yes" shows a brief "✓ Thanks!" confirmation that auto-dismisses after 1.5 s.
 * - "No"  triggers LLM re-review, shows inline spinner, then hides the bar.
 */
function FeedbackBar({
  state,
  onYes,
  onNo,
  onDismiss,
}: {
  state: FeedbackState
  onYes: () => void
  onNo: () => void
  onDismiss: () => void
}) {
  // Auto-dismiss the "✓ Thanks!" confirmation after 1500 ms
  useEffect(() => {
    if (state !== 'helpful') return
    const t = setTimeout(onDismiss, 1500)
    return () => clearTimeout(t)
  }, [state, onDismiss])

  if (state === 'reviewed') return null

  if (state === 'helpful') {
    return (
      <div className="feedback-bar feedback-bar-visible">
        <span className="feedback-thanks">✓ Thanks for the feedback!</span>
      </div>
    )
  }

  if (state === 'reviewing') {
    return (
      <div className="feedback-bar feedback-bar-visible">
        <span className="feedback-reviewing">
          <span className="feedback-spinner" />
          Asking LLM for a better answer…
        </span>
      </div>
    )
  }

  // state === 'pending'
  return (
    <div className="feedback-bar">
      <span className="feedback-label">Found useful?</span>
      <button className="feedback-btn feedback-yes" onClick={onYes}>Yes</button>
      <span className="feedback-divider">|</span>
      <button className="feedback-btn feedback-no" onClick={onNo}>No</button>
    </div>
  )
}

// ── ChatPane ──────────────────────────────────────────────────────────────────

export default function ChatPane({ session, harnessSession, onViewRequest }: ChatPaneProps) {
  const [messages, setMessages]   = useState<ChatMessage[]>([])
  const [input, setInput]         = useState('')
  const [isSending, setIsSending] = useState(false)
  const [registry, setRegistry]   = useState<AgentManifest[]>([])
  const bottomRef                 = useRef<HTMLDivElement>(null)

  // Track the original user query that preceded the last assistant bubble,
  // so "No" can pass it to reviewLastAnswer().
  const lastUserQueryRef = useRef<string>('')

  // Seed greeting bubble + registry when harness comes online; reset on logout
  useEffect(() => {
    if (!session) {
      setMessages([])
      setInput('')
      setIsSending(false)
      setRegistry([])
      return
    }
    if (harnessSession) {
      const greeting = harnessSession.initialGreeting
      setMessages([{
        role: 'assistant',
        text: greeting.message,
        agentId: 'GreetingAgent',
        resolutionTier: 'LOCAL_DETERMINISTIC',
        tokensUsed: 0,
        durationMs: 0,
        traces: harnessSession.getTraces(),
        // Boot greeting is never a user-driven answer — no feedback bar
        feedback: 'reviewed',
        cutoffAlert: greeting.cutoffAlert,
      }])
      setRegistry(harnessSession.getRegistry())

      // ── 10-minute cutoff reminder ────────────────────────────────────────
      // If the cutoff hasn't passed yet, schedule a proactive chat bubble
      // exactly when minutesUntilCutoff crosses 10.
      const { minutesUntilCutoff, isPastCutoff, cutoffTimeDisplay } = {
        minutesUntilCutoff: greeting.minutesUntilCutoff,
        isPastCutoff: greeting.cutoffAlert === 'danger',
        cutoffTimeDisplay: greeting.cutoffTimeDisplay,
      }
      if (!isPastCutoff && minutesUntilCutoff > 0) {
        const fireIn = (minutesUntilCutoff - 10) * 60_000   // ms until "10 min left"
        if (fireIn > 0) {
          // More than 10 min away — set a timer to inject the reminder bubble
          const timerId = setTimeout(() => {
            setMessages((prev) => [
              ...prev,
              {
                role: 'assistant',
                text: `⏰ **Cutoff Reminder** — Only **10 minutes** left to place advance orders! The cutoff is at **${cutoffTimeDisplay}**.`,
                agentId: 'GreetingAgent',
                resolutionTier: 'LOCAL_DETERMINISTIC',
                tokensUsed: 0,
                durationMs: 0,
                traces: [],
                feedback: 'reviewed',
                cutoffAlert: 'warning',
              },
            ])
          }, fireIn)
          return () => clearTimeout(timerId)
        } else {
          // Already within the 10-min window — inject the reminder immediately
          setMessages((prev) => [
            ...prev,
            {
              role: 'assistant',
              text: `⏰ **Cutoff Reminder** — Only **${minutesUntilCutoff} minutes** left to place advance orders! The cutoff is at **${cutoffTimeDisplay}**.`,
              agentId: 'GreetingAgent',
              resolutionTier: 'LOCAL_DETERMINISTIC',
              tokensUsed: 0,
              durationMs: 0,
              traces: [],
              feedback: 'reviewed',
              cutoffAlert: 'warning',
            },
          ])
        }
      }
    }
  }, [session, harnessSession])

  // Auto-scroll on new message or typing state change
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, isSending])

  async function handleSend() {
    const text = input.trim()
    if (!text || !harnessSession || isSending) return

    // Remember original query for potential "No" review
    lastUserQueryRef.current = text

    // Freeze feedback on all previous assistant bubbles
    setMessages((prev) => [
      ...prev.map((m) =>
        m.role === 'assistant' && m.feedback === 'pending'
          ? { ...m, feedback: 'reviewed' as FeedbackState }
          : m
      ),
      { role: 'user', text },
    ])
    setInput('')
    setIsSending(true)

    try {
      const response: TurnResponse = await harnessSession.sendMessage(text)
      const newTraces = harnessSession.getTraces()

      // Non-eligible replies (greetings, circuit-breakers, single-metric) don't
      // warrant feedback — only genuinely complex answers do.
      const eligibility = classifyLLMEligibility(text)
      const initialFeedback: FeedbackState =
        !eligibility.eligible ? 'reviewed' : 'pending'

      // UIAgent navigation responses also don't need feedback
      const feedbackState: FeedbackState =
        response.uiAction ? 'reviewed' : initialFeedback

      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: response.text,
          agentId: response.agentId,
          resolutionTier: response.resolutionTier,
          tokensUsed: response.tokensUsed,
          durationMs: response.durationMs,
          traces: newTraces,
          feedback: feedbackState,
          langTelemetry: response.langTelemetry,
        },
      ])

      // Fire UI side-effect after bubble is painted
      if (response.uiAction?.type === 'OPEN_VIEW') {
        onViewRequest?.(response.uiAction.view)
      }
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', text: 'Something went wrong. Please try again.', feedback: 'reviewed' },
      ])
      console.error('[ChatPane] sendMessage error:', err)
    } finally {
      setIsSending(false)
    }
  }

  /**
   * Called when the user clicks "No" on the last assistant bubble.
   * Calls reviewLastAnswer() on the harness — the LLM synthesiser rewrites
   * the answer — and replaces the last assistant bubble in-place.
   */
  async function handleReview() {
    if (!harnessSession || isSending) return
    const originalQuery = lastUserQueryRef.current
    if (!originalQuery) return

    // Mark last bubble as "reviewing" to show inline spinner
    setMessages((prev) => {
      const updated = [...prev]
      for (let i = updated.length - 1; i >= 0; i--) {
        if (updated[i].role === 'assistant') {
          updated[i] = { ...updated[i], feedback: 'reviewing' } as ChatMessage
          break
        }
      }
      return updated
    })

    setIsSending(true)

    try {
      const response: TurnResponse = await harnessSession.reviewLastAnswer(originalQuery)
      const newTraces = harnessSession.getTraces()

      // Replace the last assistant bubble with the LLM's answer
      setMessages((prev) => {
        const updated = [...prev]
        for (let i = updated.length - 1; i >= 0; i--) {
          if (updated[i].role === 'assistant') {
            updated[i] = {
              role: 'assistant',
              text: response.text,
              agentId: response.agentId,
              resolutionTier: response.resolutionTier,
              tokensUsed: response.tokensUsed,
              durationMs: response.durationMs,
              traces: newTraces,
              feedback: 'reviewed',   // hide bar after LLM review
            }
            break
          }
        }
        return updated
      })
    } catch (err) {
      // Revert to pending so user can try again
      setMessages((prev) => {
        const updated = [...prev]
        for (let i = updated.length - 1; i >= 0; i--) {
          if (updated[i].role === 'assistant') {
            updated[i] = { ...updated[i], feedback: 'pending' } as ChatMessage
            break
          }
        }
        return updated
      })
      console.error('[ChatPane] reviewLastAnswer error:', err)
    } finally {
      setIsSending(false)
    }
  }

  function markHelpful() {
    setMessages((prev) => {
      const updated = [...prev]
      for (let i = updated.length - 1; i >= 0; i--) {
        if (updated[i].role === 'assistant') {
          updated[i] = { ...updated[i], feedback: 'helpful' } as ChatMessage
          break
        }
      }
      return updated
    })
  }

  // Called by FeedbackBar's auto-dismiss timer after showing "✓ Thanks!"
  function dismissFeedback() {
    setMessages((prev) => {
      const updated = [...prev]
      for (let i = updated.length - 1; i >= 0; i--) {
        if (updated[i].role === 'assistant') {
          updated[i] = { ...updated[i], feedback: 'reviewed' } as ChatMessage
          break
        }
      }
      return updated
    })
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      void handleSend()
    }
  }

  const locked = !session
  const ready  = !!harnessSession && !isSending

  // Index of the last assistant message — only it shows the feedback bar
  const lastAssistantIdx = (() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === 'assistant') return i
    }
    return -1
  })()

  return (
    <div className="chat-pane-body">
      {/* Live Registry panel — shown above the message feed when harness is ready */}
      {harnessSession && registry.length > 0 && (
        <div className="chat-registry-row">
          <RegistryPanel registry={registry} />
        </div>
      )}

      <div className="chat-messages">
        {locked ? (
          <div className="chat-bubble assistant locked">
            <span className="chat-lock" aria-hidden="true">🔒</span>
            Please sign in on the left to activate the Agentic Copilot.
          </div>
        ) : messages.length === 0 ? (
          <div className="chat-bubble assistant">
            Initialising copilot<span className="chat-dots">…</span>
          </div>
        ) : (
          <>
            {messages.map((m, i) =>
              m.role === 'user' ? (
                <div key={i} className="chat-bubble user">{m.text}</div>
              ) : (
                <div
                  key={i}
                  className={[
                    'chat-bubble assistant',
                    i === lastAssistantIdx ? 'chat-bubble-feedbackable' : '',
                    m.cutoffAlert === 'warning' ? 'chat-bubble-cutoff-warning' : '',
                    m.cutoffAlert === 'danger'  ? 'chat-bubble-cutoff-danger'  : '',
                  ].filter(Boolean).join(' ')}
                >
                  <TelemetryHeader
                    agentId={m.agentId}
                    resolutionTier={m.resolutionTier}
                    tokensUsed={m.tokensUsed}
                    durationMs={m.durationMs}
                  />
                  <AssistantText text={m.text} />
                  {/* Footer telemetry row — LangBridge pill + A2A traces pill side-by-side */}
                  {(m.langTelemetry || (m.traces && m.traces.length > 0)) && (
                    <div className="bubble-footer-row">
                      {m.langTelemetry && <LangBridgePill t={m.langTelemetry} />}
                      {m.traces && <TracesPanel traces={m.traces} />}
                    </div>
                  )}
                  {/* Feedback bar — only on the last assistant bubble.
                      Always rendered when reviewing (spinner stays visible during LLM call);
                      hidden via !isSending guard for the pending/answered states only. */}
                  {i === lastAssistantIdx && (m.feedback === 'reviewing' || !isSending) && (
                    <FeedbackBar
                      state={m.feedback}
                      onYes={markHelpful}
                      onNo={() => void handleReview()}
                      onDismiss={dismissFeedback}
                    />
                  )}
                </div>
              )
            )}
            {isSending && <TypingIndicator />}
          </>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Quick-Test chips — demo helpers for live presentation */}
      {harnessSession && (
        <div className="qt-chips-row">
          {[
            'What is the cut-off time?',
            'What is my balance?',
            'મારુ balance કેટલું છે?',
            'மારు balance ketluu chhe?',
            'என் இருப்பு என்ன?',
            'నా బ్యాలెన్స్ ఎంత?',
            'Naa balance entha undi?',
            'నా balance ఎంత ఉంది?',
          ].map((chip) => (
            <button
              key={chip}
              className="qt-chip"
              disabled={isSending}
              onClick={() => { setInput(chip); }}
            >
              {chip}
            </button>
          ))}
        </div>
      )}

      <div className="chat-input-row">
        <input
          className="field-input chat-input"
          type="text"
          placeholder={locked ? 'Sign in to chat…' : 'Ask the copilot…'}
          disabled={locked || !harnessSession}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
        />
        <button
          className="btn btn-primary btn-sm"
          disabled={!ready || !input.trim()}
          onClick={() => void handleSend()}
        >
          Send
        </button>
      </div>
    </div>
  )
}
