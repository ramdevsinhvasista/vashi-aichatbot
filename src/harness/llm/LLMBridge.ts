/**
 * @file LLMBridge.ts
 * @description Thin adapter that connects one active LLMProvider to the ConversationAgent
 *              contract (ScopedLlmSynthesizer).
 *
 * Architectural Role:
 * - Owns ONE active provider reference at runtime — swapping providers = one line change.
 * - createScopedSynthesizer() returns the ScopedLlmSynthesizer callback signature that
 *   ConversationAgent already expects, bridging the LLM layer to the agent layer without
 *   either side knowing about the other's internals.
 * - ResolutionTier mapping: LLMResult.tokensUsed > 0 → 'AI_ESCALATED',
 *   otherwise stays 'LOCAL_DETERMINISTIC' (offline fallback path).
 *
 * Usage:
 *   const llmBridge = new LLMBridge(new SarvamAIProvider(bridge))
 *   initializeCopilotHarness(profile, llmBridge.createScopedSynthesizer())
 *
 * To plug in a different LLM:
 *   const llmBridge = new LLMBridge(new OpenAIProvider(bridge))
 *   // Everything else stays identical.
 */

import type { LLMProvider } from './LLMProvider'
import type { ScopedLlmSynthesizer } from '../agents/ConversationAgent'

// ── LLMBridge ─────────────────────────────────────────────────────────────────

export class LLMBridge {
  private readonly provider: LLMProvider

  constructor(provider: LLMProvider) {
    this.provider = provider
  }

  /**
   * Returns the name/id of the currently active provider.
   * Surfaced in telemetry and the UI badge.
   */
  get activeProviderId(): string {
    return this.provider.id
  }

  /**
   * Creates a ScopedLlmSynthesizer callback compatible with ConversationAgent.
   *
   * The returned function:
   *   - Calls provider.complete(query, context)
   *   - Maps LLMResult → { text, tokensUsed } (the shape ConversationAgent expects)
   *
   * ConversationAgent sees ONLY the ScopedLlmSynthesizer signature — it never
   * knows which provider is active, what transport it uses, or how it handles errors.
   */
  createScopedSynthesizer(): ScopedLlmSynthesizer {
    const provider = this.provider

    return async (query, context) => {
      const result = await provider.complete(query, context)
      return {
        text:       result.text,
        tokensUsed: result.tokensUsed,
      }
    }
  }
}
