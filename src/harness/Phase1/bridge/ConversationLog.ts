/**
 * @file ConversationLog.ts
 * @description Append-only session-scoped conversation store.
 *
 * Architectural Role:
 * - Single source of truth for every user message and agent response in the session.
 * - Lives on InternalAgentBridge so agents can read recent history for context.
 * - Turns are appended by role; never mutated; only cleared on logout.
 * - resolutionTier records whether a turn was resolved locally or escalated to an LLM.
 */

// ── Types ─────────────────────────────────────────────────────────────────────

/** Discriminates who authored a turn. */
export type TurnRole = 'user' | 'assistant'

/**
 * Declares how a response was resolved.
 * - LOCAL_DETERMINISTIC  — resolved on local silicon, 0 tokens.
 * - AI_ESCALATED         — resolved via an external LLM synthesiser.
 */
export type ResolutionTier = 'LOCAL_DETERMINISTIC' | 'AI_ESCALATED'

/**
 * Describes a UI-level side-effect the chat pane should execute after
 * rendering the assistant bubble (e.g. switching to a tab / opening a popup).
 * Strictly optional — most responses carry no uiAction.
 */
export interface UIAction {
  type: 'OPEN_VIEW'
  /** The NavTab to switch to and open. */
  view: 'home' | 'orders' | 'months'
}

/** Fully-structured agent response attached to an assistant turn. */
export interface TurnResponse {
  /** Natural-language text rendered in the chat bubble. */
  text: string
  /** Identifier of the agent that produced this response. */
  agentId: string
  /** Whether the response came from local silicon or an LLM. */
  resolutionTier: ResolutionTier
  /** External LLM tokens consumed (0 for LOCAL_DETERMINISTIC). */
  tokensUsed: number
  /** Wall-clock latency for the full pipeline in milliseconds. */
  durationMs: number
  /**
   * Optional side-effect instruction for the UI layer.
   * When present, ChatPane executes the action after rendering the bubble.
   */
  uiAction?: UIAction
}

/** A single chronological entry in the session conversation. */
export interface ConversationTurn {
  /** Unique turn id — timestamp + random suffix. */
  id: string
  /** Unix timestamp (ms) of when the turn was recorded. */
  timestamp: number
  /** 'user' for input turns, 'assistant' for response turns. */
  role: TurnRole
  /** The text content of this turn. */
  text: string
  /**
   * Populated only on 'assistant' turns.
   * null on 'user' turns.
   */
  response: TurnResponse | null
}

// ── ConversationLog ───────────────────────────────────────────────────────────

export class ConversationLog {
  private _turns: ConversationTurn[] = []

  private newId(): string {
    return `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
  }

  /**
   * Appends a user-authored turn.
   * Returns the turn so callers can pair it with the subsequent assistant turn.
   */
  appendUserTurn(text: string): ConversationTurn {
    const turn: ConversationTurn = {
      id: this.newId(),
      timestamp: Date.now(),
      role: 'user',
      text,
      response: null,
    }
    this._turns.push(turn)
    return turn
  }

  /**
   * Appends a fully resolved assistant turn with its TurnResponse.
   */
  appendAssistantTurn(response: TurnResponse): ConversationTurn {
    const turn: ConversationTurn = {
      id: this.newId(),
      timestamp: Date.now(),
      role: 'assistant',
      text: response.text,
      response,
    }
    this._turns.push(turn)
    return turn
  }

  /**
   * Returns all turns in chronological order.
   * Callers receive a shallow copy — the internal array is never mutated externally.
   */
  getTurns(): ConversationTurn[] {
    return [...this._turns]
  }

  /**
   * Returns the last `limit` turns (default 6) for agent context windows.
   * Includes both user and assistant turns to preserve conversational coherence.
   */
  getRecentTurns(limit = 6): ConversationTurn[] {
    return this._turns.slice(-limit)
  }

  /** Wipes all turns. Called by bridge.resetLog() on session logout. */
  clear(): void {
    this._turns = []
  }

  /** Total number of turns recorded (user + assistant combined). */
  get size(): number {
    return this._turns.length
  }
}
