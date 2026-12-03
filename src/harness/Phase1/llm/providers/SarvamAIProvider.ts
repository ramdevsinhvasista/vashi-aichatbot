/**
 * @file SarvamAIProvider.ts
 * @description Sarvam AI (sarvam-105b) implementation of the LLMProvider contract.
 *
 * Architectural Role:
 * - The ONLY file in the codebase that knows the Sarvam API endpoint, key header,
 *   model name, and tool-calling loop protocol.
 * - Implements LLMProvider — LLMBridge holds an instance; nothing else imports this.
 * - Tool calls requested by the model are executed locally via InternalAgentBridge
 *   → ProfileAgent, preserving the strict black-box A2A invariant.
 * - Offline / demo fallback: when VITE_SARVAM_API_KEY is absent, returns a
 *   deterministic financial snapshot at 0 tokens — the app works without credentials.
 *
 * To swap to a different LLM:
 *   1. Create a new provider file (e.g. OpenAIProvider.ts) in this same directory.
 *   2. Implement the LLMProvider interface.
 *   3. Pass it to new LLMBridge(myNewProvider) in HarnessEngine.ts.
 *   Done — zero other files change.
 */

import type { LLMProvider, LLMContext, LLMResult } from '../LLMProvider'
import type { InternalAgentBridge } from '../../bridge/AgentBridge'
import type { FinancialHealthDTO, CutoffCheckDTO } from '../../tools/CustomerProfileTool'
import { PROFILE_LLM_TOOL_SCHEMAS } from '../PROFILE_LLM_TOOL_SCHEMAS'

// ── Sarvam API config (read from Vite env at construction time) ───────────────

const SARVAM_ENDPOINT =
  (import.meta.env.VITE_SARVAM_ENDPOINT as string | undefined) ??
  'https://api.sarvam.ai/v2/chat/completions'

const SARVAM_MODEL =
  (import.meta.env.VITE_SARVAM_MODEL as string | undefined) ?? 'sarvam-105b'

// Max tool-call hops before giving up and returning the last partial answer
const MAX_HOPS = 4

// ── OpenAI message shape (minimal) ───────────────────────────────────────────

type ChatMessage = Record<string, unknown>

// ── SarvamAIProvider ─────────────────────────────────────────────────────────

export class SarvamAIProvider implements LLMProvider {
  readonly id = SARVAM_MODEL

  private readonly bridge: InternalAgentBridge
  private readonly apiKey: string | undefined

  constructor(bridge: InternalAgentBridge) {
    this.bridge = bridge
    this.apiKey = import.meta.env.VITE_SARVAM_API_KEY as string | undefined
  }

  // ── Public entry point ─────────────────────────────────────────────────────

  async complete(query: string, context: LLMContext): Promise<LLMResult> {
    // Offline / demo mode — no API key set
    if (!this.apiKey) {
      return this.offlineFallback(context)
    }

    try {
      return await this.runToolCallingLoop(query, context)
    } catch (err) {
      // Network error, non-200 response, or malformed JSON — degrade gracefully
      console.error('[SarvamAIProvider] LLM call failed, using offline fallback:', err)
      return this.offlineFallback(context)
    }
  }

  // ── Tool-calling loop (max MAX_HOPS hops) ──────────────────────────────────

  private async runToolCallingLoop(
    query: string,
    context: LLMContext
  ): Promise<LLMResult> {
    // Build history slice — last 6 turns injected before the current query
    // so the model understands follow-up questions ("and the other one?", "why?").
    const historyMessages: ChatMessage[] = context.recentTurns
      .filter((t) => t.role === 'user' || t.role === 'assistant')
      .map((t) => ({
        role: t.role === 'user' ? 'user' : 'assistant',
        content: t.text,
      }))

    const messages: ChatMessage[] = [
      {
        role: 'system',
        content:
          'You are an ERP Copilot for Indian dairy distribution. ' +
          'Always call the available tools to verify exact INR figures, ' +
          '11AM cutoff items, and balances before answering. ' +
          'Reply concisely in Indian English with ₹ formatting.',
      },
      ...historyMessages,
      { role: 'user', content: query },
    ]

    let totalTokens = 0

    for (let hop = 0; hop < MAX_HOPS; hop++) {
      const res = await fetch(SARVAM_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'api-subscription-key': this.apiKey!,
        },
        body: JSON.stringify({
          model: SARVAM_MODEL,
          messages,
          tools: PROFILE_LLM_TOOL_SCHEMAS,
          tool_choice: 'auto',
          // Disable thinking tokens for lower latency & cost
          reasoning_effort: null,
          temperature: 0.3,
        }),
      })

      if (!res.ok) {
        const errText = await res.text()
        throw new Error(`[SarvamAI ${res.status}] ${errText}`)
      }

      const data = await res.json() as {
        usage?: { total_tokens?: number }
        choices?: Array<{ message: ChatMessage }>
      }

      totalTokens += Number(data?.usage?.total_tokens ?? 0)
      const assistantMsg = data?.choices?.[0]?.message
      if (!assistantMsg) break

      messages.push(assistantMsg)

      const toolCalls = assistantMsg.tool_calls as Array<{
        id: string
        function: { name: string }
      }> | undefined

      // ── Model finished — no more tool calls ─────────────────────────────────
      if (!toolCalls || toolCalls.length === 0) {
        return {
          text: (assistantMsg.content as string | undefined) ?? 'Analysis complete.',
          tokensUsed: totalTokens,
          providerTag: SARVAM_MODEL,
        }
      }

      // ── Execute every tool requested by the model via InternalAgentBridge ────
      // Tools run locally against ProfileAgent — no network, 0 extra tokens
      for (const call of toolCalls) {
        const intent = call.function?.name
        const toolResult = await this.bridge.ask({
          from: 'SarvamAIProvider',
          to:   'ProfileAgent',
          intent,
        })

        messages.push({
          role: 'tool',
          tool_call_id: call.id,
          content: JSON.stringify(toolResult),
        })
      }
    }

    // Reached MAX_HOPS without a final answer
    return {
      text: 'Reached maximum reasoning hops while verifying ERP data.',
      tokensUsed: totalTokens,
      providerTag: SARVAM_MODEL,
    }
  }

  // ── Offline fallback — deterministic, 0 tokens ────────────────────────────

  private offlineFallback(context: LLMContext): LLMResult {
    const fin    = context.financialHealth as FinancialHealthDTO
    const cutoff = context.cutoffs         as CutoffCheckDTO

    const ct = cutoff.display.cutoffTime
    const text = [
      `**Payable Gap Alert:** Today's indent is **${fin.display.todayOrderValue}** against an advance balance of **${fin.display.advanceBalance}** — net payable gap is **${fin.display.netPayable}**.`,
      `**${ct} Cutoff Watch:** **${cutoff.cutoffItems.length} item${cutoff.cutoffItems.length === 1 ? '' : 's'}** worth **${cutoff.display.atRiskAmount}** require confirmation before ${ct}.`,
    ].join('\n\n')

    return {
      text,
      tokensUsed:  0,
      providerTag: 'offline-fallback',
    }
  }
}
