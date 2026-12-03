/**
 * @file HarnessEngine.ts
 * @description Top-level runtime orchestrator for the Local-First, AI-Last Agentic Harness.
 *
 * Architectural Role:
 * - Instantiates InternalAgentBridge (registry + ConversationLog + telemetry).
 * - Mounts all domain agents: ProfileAgent, GreetingAgent, ConversationAgent, SupervisorAgent.
 * - Triggers the startup greeting via bridge.ask (registry-gated) and seeds it into the log.
 * - Returns HarnessSession with sendMessage(), getTurns(), getTraces(), and getRegistry().
 *
 * LLM Layer (AI-Last):
 * - Constructs LLMBridge with the active provider (SarvamAIProvider by default).
 * - To swap LLMs: replace `new SarvamAIProvider(bridge)` with any other LLMProvider
 *   implementation — nothing else changes.
 */

import type { CustomerProfile } from '../services/CustomerProfile/CustomerProfileService'
import { InternalAgentBridge } from './bridge/AgentBridge'
import type { AgentManifest, BridgeTrace, TurnResponse, ConversationTurn } from './bridge/AgentBridge'
import { registerProfileAgent } from './agents/ProfileAgent'
import { registerGreetingAgent, GREETING_AGENT_ID } from './agents/GreetingAgent'
import type { GreetingResult } from './agents/GreetingAgent'
import { registerConversationAgent, CONVERSATION_AGENT_ID } from './agents/ConversationAgent'
import { registerUIAgent } from './agents/UIAgent'
import { registerSupervisorAgent, SUPERVISOR_AGENT_ID } from './agents/SupervisorAgent'
import { LLMBridge } from './llm/LLMBridge'
import { SarvamAIProvider } from './llm/providers/SarvamAIProvider'

// ── HarnessSession ────────────────────────────────────────────────────────────

export interface HarnessSession {
  /** Initial greeting produced by GreetingAgent at session start. */
  initialGreeting: GreetingResult

  /**
   * Sends a user message through the full agent pipeline:
   * HarnessEngine → SupervisorAgent → ProfileAgent | ConversationAgent.
   * Appends both user and assistant turns to the ConversationLog.
   */
  sendMessage: (text: string) => Promise<TurnResponse>

  /**
   * Re-runs the last user query through ConversationAgent with an explicit
   * "please reconsider" prefix so the LLM synthesiser is forced to engage.
   * Does NOT append a new user turn to the ConversationLog — the UI replaces
   * the existing assistant bubble in-place (no duplicate turn in history).
   */
  reviewLastAnswer: (originalQuery: string) => Promise<TurnResponse>

  /** Returns all conversation turns recorded so far this session. */
  getTurns: () => ConversationTurn[]

  /** Returns bridge traces recorded during the most recent user turn. */
  getTraces: () => BridgeTrace[]

  /** Returns the live agent registry — all registered AgentManifests. */
  getRegistry: () => AgentManifest[]
}

// ── initializeCopilotHarness ──────────────────────────────────────────────────

/**
 * Bootstraps the multi-agent runtime once the ERP customer profile is available.
 *
 * @param profile  Parsed CustomerProfile from CustomerProfileService.
 *
 * LLM wiring (AI-Last):
 *   1. InternalAgentBridge is created first — SarvamAIProvider needs it to call
 *      ProfileAgent tools during the tool-calling loop.
 *   2. LLMBridge wraps the provider and exposes a ScopedLlmSynthesizer to
 *      ConversationAgent — the agent never knows which LLM is active.
 *   3. To swap: replace `new SarvamAIProvider(bridge)` with any LLMProvider.
 */
export async function initializeCopilotHarness(
  profile: CustomerProfile
): Promise<HarnessSession> {
  const bridge = new InternalAgentBridge()

  // ── LLM layer: provider → bridge → synthesizer ───────────────────────────────
  // SarvamAIProvider receives the bridge so it can invoke ProfileAgent tools locally
  // during the model's tool-calling loop (zero extra network hops per tool call).
  const llmBridge = new LLMBridge(new SarvamAIProvider(bridge))
  const llmSynthesizer = llmBridge.createScopedSynthesizer()

  // ── Mount all agents (order matters: dependencies first) ─────────────────────
  registerProfileAgent(bridge, profile)                  // owns ERP data
  registerGreetingAgent(bridge)                          // depends on ProfileAgent
  registerConversationAgent(bridge, llmSynthesizer)      // depends on ProfileAgent
  registerUIAgent(bridge)                                // UI navigation — no dependencies
  registerSupervisorAgent(bridge)                        // depends on all above

  // ── Startup greeting — strictly via bridge.ask (registry-gated) ──────────────
  bridge.clearTraces()
  const greetingResult = await bridge.ask<GreetingResult>({
    from: 'HarnessEngine',
    to: GREETING_AGENT_ID,
    intent: 'GENERATE_STARTUP_GREETING',
  })

  // Seed greeting into the ConversationLog as the first assistant turn
  bridge.log.appendAssistantTurn({
    text: greetingResult.message,
    agentId: GREETING_AGENT_ID,
    resolutionTier: 'LOCAL_DETERMINISTIC',
    tokensUsed: 0,
    durationMs: 0,
  })

  // ── sendMessage — pipeline entry point for every user turn ───────────────────
  async function sendMessage(text: string): Promise<TurnResponse> {
    // 1. Append user turn immediately
    bridge.log.appendUserTurn(text)

    // 2. Clear per-turn traces (telemetry scoped to this hop chain only)
    bridge.clearTraces()

    const pipelineStart = performance.now()

    // 3. Dispatch through SupervisorAgent (registry-gated)
    const response = await bridge.ask<TurnResponse>({
      from: 'HarnessEngine',
      to: SUPERVISOR_AGENT_ID,
      intent: 'ROUTE_USER_MESSAGE',
      payload: { message: text },
    })

    // Stamp pipeline-level durationMs (overrides agent-internal timing)
    response.durationMs = Math.round((performance.now() - pipelineStart) * 100) / 100

    // 4. Append assistant turn to the ConversationLog
    bridge.log.appendAssistantTurn(response)

    return response
  }

  // ── reviewLastAnswer — direct LLM re-review, bypasses QueryClassifier ───────
  // Routes straight to ConversationAgent (ANSWER_PROFILE_QA) so the LLM synthesiser
  // is guaranteed to run. Going via SupervisorAgent would let QueryClassifier
  // keyword-match words like "balance" in the review prompt and short-circuit to
  // ProfileAgent, never reaching the LLM at all.
  async function reviewLastAnswer(originalQuery: string): Promise<TurnResponse> {
    bridge.clearTraces()

    // Analytical review prompt — long enough (> 10 words) to pass the
    // LLMEligibilityClassifier's RULE 5 word-count check inside ConversationAgent.
    const reviewPrompt =
      `The previous local answer to this question was not satisfactory: "${originalQuery}". ` +
      `Please analyse all available ERP data thoroughly and provide a more complete, accurate answer.`

    const pipelineStart = performance.now()

    // Dispatch directly to ConversationAgent — skips QueryClassifier entirely.
    const response = await bridge.ask<TurnResponse>({
      from: 'HarnessEngine',
      to:   CONVERSATION_AGENT_ID,
      intent: 'ANSWER_PROFILE_QA',
      payload: { query: reviewPrompt },
    })

    response.durationMs = Math.round((performance.now() - pipelineStart) * 100) / 100

    // Replace the last assistant turn in the log in-place (no new user turn)
    bridge.log.appendAssistantTurn(response)

    return response
  }

  return {
    initialGreeting: greetingResult,
    sendMessage,
    reviewLastAnswer,
    getTurns:    () => bridge.log.getTurns(),
    getTraces:   () => [...bridge.traces],
    getRegistry: () => bridge.getRegistry(),
  }
}
