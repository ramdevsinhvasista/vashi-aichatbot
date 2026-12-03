/**
 * @file AgentBridge.ts
 * @description In-process Agent-to-Agent (A2A) message bus, registry, and telemetry recorder.
 *
 * Architectural Role:
 * - Central AgentRegistry — agents register with a typed AgentManifest; unknown agents
 *   and undeclared intents are blocked at the gatekeeper before dispatch.
 * - Hosts the ConversationLog — single session-scoped store for all turns.
 * - Captures timing and zero-token execution metrics for every inter-agent hop.
 * - Maintains zero domain imports to prevent circular dependencies.
 */

import { ConversationLog } from './ConversationLog'
import type { ToolDescriptor } from './ToolRegistry'

// ── AgentManifest ─────────────────────────────────────────────────────────────

/**
 * Public metadata each agent publishes when mounting on the bridge.
 * The bridge uses publicIntents for gatekeeper validation; the UI uses tools
 * for the live Registry panel.
 */
export interface AgentManifest {
  /** Unique agent identifier used in A2A routing (e.g. "ProfileAgent"). */
  agentId: string
  /** High-level description of the agent's domain responsibility. */
  role: string
  /** Exhaustive list of intent strings this agent will accept. */
  publicIntents: string[]
  /** Public descriptors of the agent's registered tools (for the UI registry). */
  tools: ToolDescriptor[]
}

// ── Bridge types ──────────────────────────────────────────────────────────────

/** Standard typed envelope passed between any two agents over the bridge. */
export interface AgentRequest<TPayload = Record<string, unknown>> {
  /** Originating agent identifier (e.g. "SupervisorAgent"). */
  from: string
  /** Target agent identifier — must be registered on the bridge. */
  to: string
  /** Intent string — must appear in the target agent's publicIntents. */
  intent: string
  /** Optional structured parameters required to fulfil the intent. */
  payload?: TPayload
}

/** Audit record emitted for each completed inter-agent request/response cycle. */
export interface BridgeTrace {
  id: string
  /** Visual representation of the hop (e.g. "GreetingAgent ⇄ ProfileAgent"). */
  hop: string
  intent: string
  requestPayload?: Record<string, unknown>
  responsePayload: unknown
  /** Execution latency in milliseconds. */
  durationMs: number
  /** External LLM tokens consumed (0 for LOCAL_DETERMINISTIC). */
  tokensUsed: number
}

type AgentHandler = (req: AgentRequest) => Promise<unknown> | unknown
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type ToolFormatter = (result: unknown, payload?: any) => string

// ── InternalAgentBridge ───────────────────────────────────────────────────────

export class InternalAgentBridge {
  /** Central registry — maps agentId → { manifest, handler }. */
  private agentRegistry = new Map<string, { manifest: AgentManifest; handler: AgentHandler }>()

  /**
   * Formatter registry — maps "agentId::intent" → format() function.
   * Populated by registerToolFormatter(). SupervisorAgent retrieves formatters
   * here without importing any DTO types.
   */
  private formatterRegistry = new Map<string, ToolFormatter>()

  /** Chronological log of inter-agent hops for UI telemetry and debugging. */
  public traces: BridgeTrace[] = []

  /**
   * Session-scoped conversation log.
   * Agents read this via bridge.log.getRecentTurns() for context-aware replies.
   * Cleared only on logout via resetLog().
   */
  public readonly log = new ConversationLog()

  // ── Registration ────────────────────────────────────────────────────────────

  /**
   * Mounts an agent on the bridge with its full manifest.
   * Throws if the agentId is already registered (prevents accidental re-mount).
   *
   * @param manifest  Public capability declaration including all accepted intents.
   * @param handler   Intent dispatcher private to the agent.
   */
  registerAgent(manifest: AgentManifest, handler: AgentHandler): void {
    if (this.agentRegistry.has(manifest.agentId)) {
      throw new Error(`[AgentBridge] Agent "${manifest.agentId}" is already registered.`)
    }
    this.agentRegistry.set(manifest.agentId, { manifest, handler })
  }

  /**
   * Registers a formatter function for a specific agent + intent pair.
   * Called by ProfileAgent after registering each tool so SupervisorAgent
   * can retrieve the formatter without importing any DTO types.
   */
  registerToolFormatter(agentId: string, intent: string, formatter: ToolFormatter): void {
    this.formatterRegistry.set(`${agentId}::${intent}`, formatter)
  }

  /**
   * Returns the formatter for the given agent + intent, or undefined.
   * SupervisorAgent calls this after bridge.ask() to convert a raw DTO to text.
   */
  getToolFormatter(agentId: string, intent: string): ToolFormatter | undefined {
    return this.formatterRegistry.get(`${agentId}::${intent}`)
  }

  // ── Dispatch ────────────────────────────────────────────────────────────────

  /**
   * Dispatches a typed intent from one agent to another.
   *
   * Gatekeeper rules (throws immediately on violation):
   *   1. Target agent must be registered.
   *   2. Intent must appear in the target agent's publicIntents.
   *
   * Records execution telemetry for every completed hop.
   */
  async ask<TResponse = unknown>(req: AgentRequest): Promise<TResponse> {
    const entry = this.agentRegistry.get(req.to)

    // ── Gatekeeper: agent existence ──────────────────────────────────────────
    if (!entry) {
      throw new Error(
        `[AgentBridge] Target agent "${req.to}" is not registered. ` +
        `Registered agents: [${[...this.agentRegistry.keys()].join(', ')}]`
      )
    }

    // ── Gatekeeper: intent validation ────────────────────────────────────────
    if (!entry.manifest.publicIntents.includes(req.intent)) {
      throw new Error(
        `[AgentBridge] Intent "${req.intent}" is not declared in ${req.to}'s manifest. ` +
        `Accepted intents: [${entry.manifest.publicIntents.join(', ')}]`
      )
    }

    const start = performance.now()
    const response = await entry.handler(req)
    const durationMs = Math.round((performance.now() - start) * 100) / 100

    this.traces.push({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      hop: `${req.from} ⇄ ${req.to}`,
      intent: req.intent,
      requestPayload: req.payload,
      responsePayload: response,
      durationMs,
      tokensUsed: 0,
    })

    return response as TResponse
  }

  // ── Registry queries ─────────────────────────────────────────────────────────

  /**
   * Returns true if an agent with the given id is registered.
   * If `intent` is also provided, additionally verifies the intent is declared.
   */
  hasCapability(agentId: string, intent?: string): boolean {
    const entry = this.agentRegistry.get(agentId)
    if (!entry) return false
    if (intent !== undefined) return entry.manifest.publicIntents.includes(intent)
    return true
  }

  /**
   * Returns a snapshot of all registered agent manifests.
   * Used by HarnessEngine to surface the live Agent Registry in the UI.
   */
  getRegistry(): AgentManifest[] {
    return [...this.agentRegistry.values()].map((e) => e.manifest)
  }

  // ── Lifecycle ────────────────────────────────────────────────────────────────

  /**
   * Resets recorded bridge traces between independent user turns.
   * Does NOT clear the ConversationLog — that persists for the full session.
   */
  clearTraces(): void {
    this.traces = []
  }

  /**
   * Wipes the ConversationLog.
   * Called by HarnessEngine on session logout.
   */
  resetLog(): void {
    this.log.clear()
  }
}

// Re-export types consumed by multiple layers
export type { ConversationTurn, TurnResponse, TurnRole, ResolutionTier } from './ConversationLog'
export type { ToolDescriptor, ToolCostType } from './ToolRegistry'
