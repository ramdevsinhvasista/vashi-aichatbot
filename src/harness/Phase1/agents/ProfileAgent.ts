/**
 * @file ProfileAgent.ts
 * @description Black-box domain agent owning CustomerProfile data and private profile tools.
 *
 * Architectural Role:
 * - Encapsulates all CustomerProfile data and tools; no other agent imports them directly.
 * - Publishes an AgentManifest to InternalAgentBridge so the gatekeeper can validate intents.
 * - Uses a private ToolRegistry<CustomerProfile> — no hardcoded switch blocks.
 *
 * Public intents (via ToolRegistry):
 *   GET_CUSTOMER_IDENTITY  — returns CustomerIdentityDTO (name, id, route, city)
 *   GET_FINANCIAL_HEALTH   — returns FinancialHealthDTO (balances, net payable, risk flag)
 *   GET_TODAY_INDENTS      — returns TodayIndentsDTO (qty, amount, item list)
 *   CHECK_11AM_CUTOFFS     — returns CutoffCheckDTO (at-risk items, exposure %, past-cutoff flag)
 */

import type { CustomerProfile } from '../../services/CustomerProfile/CustomerProfileService'
import type { InternalAgentBridge } from '../bridge/AgentBridge'
import { ToolRegistry } from '../bridge/ToolRegistry'
import {
  readCustomerIdentity,
  getFinancialHealth,
  getTodayIndents,
  check11AmCutoffs,
  getMonthlySummary,
  auditProductInIndent,
} from '../tools/CustomerProfileTool'

export const PROFILE_AGENT_ID = 'ProfileAgent'

/**
 * Mounts ProfileAgent onto the shared InternalAgentBridge with its full manifest.
 *
 * @param bridge   Active in-process A2A message bus.
 * @param profile  Parsed CustomerProfile from CustomerProfileService.
 */
export function registerProfileAgent(
  bridge: InternalAgentBridge,
  profile: CustomerProfile
): void {
  // ── Private ToolRegistry (CustomerProfile is the agent's context) ───────────
  const registry = new ToolRegistry<CustomerProfile>()

  registry.register({
    descriptor: {
      intent: 'GET_CUSTOMER_IDENTITY',
      name: 'Customer Identity',
      description: 'Returns name, customer ID, route, and city.',
      costType: 'LOCAL_ZERO_TOKEN',
    },
    handler: (ctx) => readCustomerIdentity(ctx),
  })

  registry.register({
    descriptor: {
      intent: 'GET_FINANCIAL_HEALTH',
      name: 'Financial Health',
      description: 'Returns advance balance, security deposit, outstanding, net payable, and sufficiency flag.',
      costType: 'LOCAL_ZERO_TOKEN',
    },
    handler: (ctx) => getFinancialHealth(ctx),
  })

  registry.register({
    descriptor: {
      intent: 'GET_TODAY_INDENTS',
      name: "Today's Indents",
      description: "Returns today's total qty, amount, item count, and de-duplicated product list.",
      costType: 'LOCAL_ZERO_TOKEN',
    },
    handler: (ctx) => getTodayIndents(ctx),
  })

  registry.register({
    descriptor: {
      intent: 'CHECK_11AM_CUTOFFS',
      name: '11AM Cutoff Check',
      description: 'Identifies BEFORE-11AM advance-order items, computes at-risk amount and exposure %.',
      costType: 'LOCAL_ZERO_TOKEN',
    },
    handler: (ctx) => check11AmCutoffs(ctx),
  })

  registry.register({
    descriptor: {
      intent: 'GET_MONTHLY_SUMMARY',
      name: 'Monthly Summary',
      description: 'Returns month-to-date total qty, amount, and product breakdown.',
      costType: 'LOCAL_ZERO_TOKEN',
    },
    handler: (ctx) => getMonthlySummary(ctx),
  })

  // ── AgentManifest published to the bridge ───────────────────────────────────
  bridge.registerAgent(
    {
      agentId: PROFILE_AGENT_ID,
      role: 'ERP CustomerProfile domain agent — owns all customer data and profile tools.',
      publicIntents: registry.getPublicIntents(),
      tools: registry.getDescriptors(),
    },
    (req) => registry.invoke(req.intent, profile, req.payload)
  )

  // ProfileAgent owns the raw CustomerProfile — it is the ONLY agent
  // that may call auditProductInIndent() directly.
  // SupervisorAgent requests this via bridge.ask → never imports the tool itself.
  registry.register({
    descriptor: {
      intent: 'AUDIT_PRODUCT_IN_INDENT',
      name: 'Product Audit',
      // This description appears in the live Agent Registry panel in the UI
      description: "Checks whether a named product exists in today's indent. Returns qty, amount, shift.",
      costType: 'LOCAL_ZERO_TOKEN',  // pure in-memory scan, no LLM needed
    },
    // payload carries { searchTerm: string } sent by SupervisorAgent
    handler: (ctx, payload) =>
    auditProductInIndent(ctx, (payload as { searchTerm: string }).searchTerm),
  })
}
