/**
 * @file WorkflowGateway.ts
 * @description Unified gateway layer between the React UI and Agentic Phases (Phase 1 & Phase 2).
 *
 * Purpose:
 * - Decouples UI components (`App.tsx`, `ErpPane`, `HomeView`, `ChatPane`) from Phase 1 internals.
 * - Provides a single place to switch between:
 *   - `'phase1'`: Reference Local-First, AI-Last A2A harness (`HarnessEngine.ts`)
 *   - `'phase2'`: Active Mastra + Sarvam agentic workflow (`src/mastra/index.ts`)
 * - Preserves the two chat entry points:
 *   1) Greeting -> Auto-triggers on load (`initialGreeting`)
 *   2) Query-based answers -> Triggers when user sends a message (`sendMessage`)
 */

import type { CustomerProfile } from './services/CustomerProfile/CustomerProfileService'
import type {
  AgentManifest,
  BridgeTrace,
  ConversationTurn,
  CutoffAlertLevel,
  TurnResponse,
} from './shared/copilotTypes'
import { languageBridge } from '../localization/LanguageBridge'
import type { LangBridgeProfile, LangTelemetry } from '../localization/types'
import { setTurnEnglish, clearTurnEnglish } from '../localization/TurnContext'

export interface CopilotSession {
  initialGreeting: {
    message: string
    cutoffAlert: CutoffAlertLevel
    cutoffTimeDisplay: string
    minutesUntilCutoff: number
  }
  /** sendMessage returns TurnResponse with langBridge field populated when translation was attempted. */
  sendMessage: (text: string) => Promise<TurnResponse>
  reviewLastAnswer: (originalQuery: string) => Promise<TurnResponse>
  getTurns: () => ConversationTurn[]
  getTraces: () => BridgeTrace[]
  getRegistry: () => AgentManifest[]
}

const MASTRA_API_URL =
  ((import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_MASTRA_API_URL) ??
  'http://localhost:3001'

// ── Switchboard Configuration ─────────────────────────────────────────────────

export type WorkflowPhase = 'phase1' | 'phase2'
export type Phase2AgentId =
  | 'supervisorAgent'
  | 'bootstrapAgent'
  | 'greetingAgent'
  | 'financeStatusAgent'
  | 'ordersAgent'
  | 'profileAgent'

/**
 * Change this to switch the entire UI between Phase 1 (Reference) and Phase 2 (Mastra).
 */
export const ACTIVE_PHASE: WorkflowPhase = 'phase2'

/**
 * When ACTIVE_PHASE === 'phase2', choose which Mastra agent handles user queries.
 */
export const PHASE2_DEFAULT_AGENT: Phase2AgentId = 'supervisorAgent'

export interface WorkflowOptions {
  phase?: WorkflowPhase
  phase2Agent?: Phase2AgentId
}

// ── Gateway Entry Point ───────────────────────────────────────────────────────

export async function initializeCopilotWorkflow(
  _profile: CustomerProfile,
  options: WorkflowOptions = {}
): Promise<CopilotSession> {
  return createPhase2Session(options.phase2Agent ?? PHASE2_DEFAULT_AGENT)
}

// ── Phase 2 (Mastra) Adapter ──────────────────────────────────────────────────

async function createPhase2Session(defaultAgentId: Phase2AgentId): Promise<CopilotSession> {
  const turns: ConversationTurn[] = []
  let lastTraces: BridgeTrace[] = []

  // 1) Greeting -> Auto-triggers on load (offline 0-token Phase 2 greeting)
  let greetingText = 'Hello! Phase 2 Mastra Copilot is ready.'
  let cutoffAlert: 'none' | 'warning' | 'danger' = 'none'
  let cutoffTimeDisplay = '11:00 AM'
  let minutesUntilCutoff = 0
  try {
    const res = await fetch(`${MASTRA_API_URL}/api/greeting`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    })
    const data = (await res.json()) as {
      message?: string
      cutoffAlert?: 'none' | 'warning' | 'danger'
      cutoffTimeDisplay?: string
      minutesUntilCutoff?: number
      error?: string
    }
    if (data.message) greetingText = data.message
    else if (data.error) greetingText = `Phase 2 Greeting error: ${data.error}`
    if (data.cutoffAlert) cutoffAlert = data.cutoffAlert
    if (data.cutoffTimeDisplay) cutoffTimeDisplay = data.cutoffTimeDisplay
    if (typeof data.minutesUntilCutoff === 'number') minutesUntilCutoff = data.minutesUntilCutoff
  } catch (err) {
    greetingText = `Phase 2 server unreachable (${MASTRA_API_URL}). Run "npm run server".`
  }

  const initialGreeting = {
    message: greetingText,
    cutoffAlert,
    cutoffTimeDisplay,
    minutesUntilCutoff,
  }

  turns.push({
    id: `p2-greet-${Date.now()}`,
    role: 'assistant',
    content: greetingText,
    timestamp: new Date().toISOString(),
  } as unknown as ConversationTurn)

  // 2) Query-based answers -> Triggers when user sends a message
  async function sendMessage(text: string): Promise<TurnResponse> {
    turns.push({
      id: `p2-user-${Date.now()}`,
      role: 'user',
      content: text,
      timestamp: new Date().toISOString(),
    } as unknown as ConversationTurn)

    // ── Language Bridge: Ingress ─────────────────────────────────────────────
    // Silently falls back to raw text if the translation server is unavailable.
    let bridgeProfile: LangBridgeProfile | null = null
    let agentPrompt = text
    try {
      bridgeProfile = await languageBridge.ingress(text)
      agentPrompt   = bridgeProfile.agentPrompt
    } catch (err) {
      // Translation server offline — pass raw text, FALLBACK_ENGLISH telemetry
      console.warn('[WorkflowGateway] LangBridge ingress failed — FALLBACK_ENGLISH mode.', err)
    }

    // Store canonical English for delegation tools — ONLY when bridgeProfile is set
    // (i.e. the Python server responded). When offline, do NOT call setTurnEnglish()
    // so getTurnEnglish() returns null and worker agents receive the raw supervisor
    // query rather than the raw Gujarati user text.
    if (bridgeProfile) {
      setTurnEnglish(bridgeProfile.ingress.candidate_english)
    }

    const start = performance.now()
    let reply = ''
    let totalTokens = 0
    let toolCalls: Array<{ toolName: string; args?: unknown }> = []
    let toolResults: Array<{ toolName: string; result?: unknown }> = []
    try {
      const res = await fetch(`${MASTRA_API_URL}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: agentPrompt, agentId: defaultAgentId }),
      })
      const data = (await res.json()) as {
        answer?: string
        error?: string
        usage?: { prompt?: number; completion?: number; total?: number }
        toolCalls?: Array<{ toolName: string; args?: unknown }>
        toolResults?: Array<{ toolName: string; result?: unknown }>
      }
      reply = data.answer ?? data.error ?? '(No response from Phase 2 agent)'
      totalTokens = data.usage?.total ?? 0
      toolCalls = data.toolCalls ?? []
      toolResults = data.toolResults ?? []
    } catch (err) {
      reply = `Phase 2 server unreachable (${MASTRA_API_URL}). Run "npm run server".`
    }

    // ── Language Bridge: Egress ──────────────────────────────────────────────
    // Only localizes if ingress succeeded; otherwise the raw agent reply is used.
    let langTelemetry: LangTelemetry
    if (bridgeProfile) {
      let egressLatencyMs = 0
      try {
        const localized = await languageBridge.egress(reply, bridgeProfile)
        reply           = localized.final_response
        egressLatencyMs = localized.total_latency_ms - bridgeProfile.ingress.latency_ms
      } catch {
        // Egress offline — surface raw agent reply
      }

      // Map LangBridgeProfile → flat LangTelemetry for the UI pill.
      // candidateEnglish comes from ingress.candidate_english (always clean English),
      // NOT agentPrompt (which may be the full [LANG_VERIFY] envelope for Tier 2).
      const p = bridgeProfile.ingress
      const rawTier = bridgeProfile.tier_used
      langTelemetry = {
        tier:             rawTier === 'TIER_1_OFFLINE_DIRECT' ? 'TIER_1_OFFLINE'
                        : rawTier === 'TIER_2_SINGLE_PASS_HYBRID' ? 'TIER_2_HYBRID'
                        : 'FALLBACK_ENGLISH',
        primaryLanguage:  p.primary_language,
        scriptStyle:      p.script_style,
        confidence:       p.confidence,
        bridgeLatencyMs:  Math.max(1, Math.round((p.latency_ms + egressLatencyMs) * 100) / 100),
        candidateEnglish: p.candidate_english,
      }
    } else {
      // Bridge offline — always produce a pill so ChatPane can render it
      langTelemetry = {
        tier:             'FALLBACK_ENGLISH',
        primaryLanguage:  'English',
        scriptStyle:      'English',
        confidence:       1,
        bridgeLatencyMs:  0,
        candidateEnglish: text,
      }
    }

    // Clear turn context so it doesn't bleed into the next turn
    clearTurnEnglish()

    const durationMs = Math.round(performance.now() - start)
    lastTraces =
      toolCalls.length > 0
        ? toolCalls.map((tc, idx) => {
            const tr = toolResults[idx]
            return {
              from: defaultAgentId,
              to: tc.toolName,
              intent: tc.toolName,
              durationMs,
              status: 'ok' as const,
              hop: `${defaultAgentId} → ${tc.toolName}`,
              result: tr?.result,
            }
          })
        : [
            {
              from: 'WorkflowGateway',
              to: defaultAgentId,
              intent: 'PHASE2_MASTRA_GENERATE',
              durationMs,
              status: 'ok' as const,
              hop: `WorkflowGateway → ${defaultAgentId}`,
            },
          ]

    turns.push({
      id: `p2-asst-${Date.now()}`,
      role: 'assistant',
      text: reply,
      timestamp: new Date().toISOString(),
    } as unknown as ConversationTurn)

    return {
      text: reply,
      agentId: defaultAgentId,
      resolutionTier: 'LLM_SYNTHESIS',
      tokensUsed: totalTokens,
      durationMs,
      traces: lastTraces,
      langTelemetry,
    } as unknown as TurnResponse
  }

  return {
    initialGreeting,
    sendMessage,
    reviewLastAnswer: (originalQuery: string) => sendMessage(`Please reconsider: ${originalQuery}`),
    getTurns: () => [...turns],
    getTraces: () => [...lastTraces],
    getRegistry: () => [],
  }
}
