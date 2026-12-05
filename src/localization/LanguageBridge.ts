/**
 * @file LanguageBridge.ts — domain: LOCALIZATION
 * @description Dual-Tier confidence gate between raw user input and the
 *              Mastra/Sarvam agent. Keeps LLM token cost minimal.
 *
 * TIER 1  (confidence >= 0.90) → pure English to agent, egress via Python.
 * TIER 2  (confidence  < 0.90) → compact hybrid prompt; agent replies in-lang.
 *
 * Public API (called by WorkflowGateway):
 *   const profile = await languageBridge.ingress(rawUserText)
 *   agent.generate(profile.agentPrompt)          // ← pass to Mastra
 *   const result  = await languageBridge.egress(agentReply, profile)
 *   result.final_response                         // ← send to UI
 */

import { postIngress, postEgress } from './translationClient'
import type {
  IngressProfile,
  LangBridgeProfile,
  LocalizedTurnResult,
  TierUsed,
} from './types'

const TIER_1_THRESHOLD = 0.90

// ── Tier helpers ──────────────────────────────────────────────────────────────

function buildTier2Prompt(p: IngressProfile): string {
  return (
    `[LANG_VERIFY | lang=${p.primary_language} | style=${p.script_style} | conf=${p.confidence}] ` +
    `Raw: "${p.raw_input}" | Draft: "${p.candidate_english}". ` +
    `Instructions for supervisorAgent: ` +
    `(1) Verify Draft against Raw and fix any phonetic typos to produce a clean English intent. ` +
    `(2) When delegating to worker agents or tools (e.g. delegateToFinance, delegateToProfile, delegateToOrders), ` +
    `pass ONLY clean English queries — worker agents must execute 100% in English. ` +
    `(3) After all tool/agent results are collected, localize the final consolidated response back to ` +
    `${p.primary_language} using ${p.script_style}, keeping English business terms (amounts, product names, dates) intact.`
  )
}

function selectTier(confidence: number): TierUsed {
  return confidence >= TIER_1_THRESHOLD
    ? 'TIER_1_OFFLINE_DIRECT'
    : 'TIER_2_SINGLE_PASS_HYBRID'
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Step 1 — Call BEFORE forwarding to the agent.
 * Returns LangBridgeProfile with agentPrompt ready for agent.generate().
 */
export async function ingress(rawInput: string): Promise<LangBridgeProfile> {
  const profile   = await postIngress(rawInput)
  const tier_used = selectTier(profile.confidence)
  const agentPrompt =
    tier_used === 'TIER_1_OFFLINE_DIRECT'
      ? profile.candidate_english
      : buildTier2Prompt(profile)

  return { agentPrompt, ingress: profile, tier_used }
}

/**
 * Step 2 — Call AFTER the agent produces its English reply.
 * Returns LocalizedTurnResult with final_response ready for the UI.
 */
export async function egress(
  agentEnglishReply: string,
  bridgeProfile:     LangBridgeProfile,
): Promise<LocalizedTurnResult> {
  const { ingress: p, tier_used } = bridgeProfile

  if (tier_used === 'TIER_2_SINGLE_PASS_HYBRID') {
    // Agent already replied in the user's accent — no egress call needed.
    return {
      final_response:        agentEnglishReply,
      tier_used,
      tokens_saved_estimate: 0,
      total_latency_ms:      p.latency_ms,
    }
  }

  // TIER 1: if user is English, return as-is; else call /egress for free translation.
  if (p.primary_language === 'English') {
    return {
      final_response:        agentEnglishReply,
      tier_used,
      tokens_saved_estimate: Math.round(agentEnglishReply.length / 4),
      total_latency_ms:      p.latency_ms,
    }
  }

  const egressResult = await postEgress(agentEnglishReply, p)
  return {
    final_response:        egressResult.localized_response,
    tier_used,
    tokens_saved_estimate: Math.round(agentEnglishReply.length / 4),
    total_latency_ms:      p.latency_ms + egressResult.latency_ms,
  }
}

/** Convenience re-export so callers can do: import * as languageBridge from './LanguageBridge' */
export const languageBridge = { ingress, egress }
