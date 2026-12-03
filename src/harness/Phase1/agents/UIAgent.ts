/**
 * @file UIAgent.ts
 * @description Handles navigation intent — opens a specific view in the UI.
 *
 * Architectural Role:
 * - Owns the OPEN_VIEW intent routed by QueryClassifier Strategy 0.
 * - Returns a TurnResponse with uiAction so ChatPane can switch tabs / open
 *   the popup without any coupling between the agent layer and React state.
 * - Zero data access — no bridge calls, no profile, 0 tokens always.
 *
 * Public intents:
 *   OPEN_VIEW — switches the ERP pane to 'orders' or 'months' tab.
 */

import type { InternalAgentBridge } from '../bridge/AgentBridge'
import type { TurnResponse } from '../bridge/AgentBridge'
import { ToolRegistry } from '../bridge/ToolRegistry'

export const UI_AGENT_ID = 'UIAgent'

// ── Payload ───────────────────────────────────────────────────────────────────

interface OpenViewPayload {
  view: 'home' | 'orders' | 'months'
}

// ── View labels for the response text ────────────────────────────────────────

const VIEW_LABELS: Record<OpenViewPayload['view'], string> = {
  home:   'Home',
  orders: "Today's Indent",
  months: 'Month to Date',
}

// ── Tool handler ──────────────────────────────────────────────────────────────

function openView(_ctx: undefined, payload: OpenViewPayload): TurnResponse {
  const label = VIEW_LABELS[payload.view]
  return {
    text: `Here you go — opening **${label}** view for you.`,
    agentId: UI_AGENT_ID,
    resolutionTier: 'LOCAL_DETERMINISTIC',
    tokensUsed: 0,
    durationMs: 0,
    uiAction: { type: 'OPEN_VIEW', view: payload.view },
  }
}

// ── Agent registration ────────────────────────────────────────────────────────

export function registerUIAgent(bridge: InternalAgentBridge): void {
  const registry = new ToolRegistry<undefined>()

  registry.register<OpenViewPayload, TurnResponse>({
    descriptor: {
      intent: 'OPEN_VIEW',
      name: 'Open View',
      description: "Switches the ERP pane to Today's Indent or Month to Date tab.",
      costType: 'LOCAL_ZERO_TOKEN',
      keywords: ['show indent', 'open orders', 'show month', 'open month'],
    },
    handler: (_ctx, p) => openView(undefined, p as OpenViewPayload),
  })

  bridge.registerAgent(
    {
      agentId: UI_AGENT_ID,
      role: 'UI navigation agent — opens ERP views on request.',
      publicIntents: registry.getPublicIntents(),
      tools: registry.getDescriptors(),
    },
    (req) => registry.invoke(req.intent, undefined, req.payload)
  )
}
