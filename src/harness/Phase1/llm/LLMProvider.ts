/**
 * @file LLMProvider.ts
 * @description Plug-and-play LLM provider contract.
 *
 * Architectural Role:
 * - Defines the ONLY interface any external LLM must implement to participate
 *   in the Local-First, AI-Last pipeline.
 * - LLMBridge holds ONE active provider at runtime and exposes a
 *   ScopedLlmSynthesizer (the shape ConversationAgent already expects).
 * - Switching LLMs = swap the provider passed to LLMBridge. Zero other changes.
 *
 * Invariant: NO agent, tool, or bridge file imports a concrete provider.
 *            They only ever see this interface (via LLMBridge).
 */

import type {
  CustomerIdentityDTO,
  FinancialHealthDTO,
  TodayIndentsDTO,
  CutoffCheckDTO,
  MonthlySummaryDTO,
} from '../tools/CustomerProfileTool'
import type { ConversationTurn } from '../bridge/AgentBridge'

// ── Context passed to every LLM call ─────────────────────────────────────────

/**
 * Full ERP data bundle fetched from ProfileAgent before escalating to the LLM.
 * Providers receive this as a structured context object — no raw profile access.
 */
export interface LLMContext {
  identity:       CustomerIdentityDTO
  financialHealth: FinancialHealthDTO
  todayIndents:   TodayIndentsDTO
  cutoffs:        CutoffCheckDTO
  monthlySummary: MonthlySummaryDTO
  recentTurns:    ConversationTurn[]
}

// ── Provider result ───────────────────────────────────────────────────────────

export interface LLMResult {
  /** Natural-language answer rendered in the chat bubble. */
  text:        string
  /** Total external tokens consumed (0 for offline fallback). */
  tokensUsed:  number
  /** Which provider produced this answer (e.g. "sarvam-105b", "offline-fallback"). */
  providerTag: string
}

// ── The plug-and-play contract ────────────────────────────────────────────────

/**
 * Every LLM provider must implement this interface.
 *
 * ```
 * class MySuperLLM implements LLMProvider {
 *   readonly id = 'my-super-llm'
 *   async complete(query, context) { ... }
 * }
 * ```
 *
 * Pass an instance to LLMBridge — nothing else in the codebase changes.
 */
export interface LLMProvider {
  /**
   * Stable identifier surfaced in telemetry and the UI badge.
   * Examples: "sarvam-105b", "openai-gpt4o", "offline-fallback"
   */
  readonly id: string

  /**
   * Runs inference and returns a natural-language answer.
   *
   * @param query    The user's original question (verbatim).
   * @param context  All ERP DTOs plus recent conversation history.
   *
   * Implementors MUST:
   *   - Return `tokensUsed: 0` when falling back to local synthesis.
   *   - Never throw — catch all network/API errors internally and return
   *     a graceful fallback answer so the pipeline never crashes.
   */
  complete(query: string, context: LLMContext): Promise<LLMResult>
}
