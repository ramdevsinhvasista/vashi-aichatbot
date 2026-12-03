/**
 * @file SupervisorAgent.ts
 * @description Registry-aware Local-First / AI-Last intent classifier and router.
 *
 * Architectural Role:
 * - Entry point for every user turn dispatched by HarnessEngine.sendMessage().
 * - Uses bridge.hasCapability() to verify target agents before routing — no hardcoded agent names.
 * - Local-First: routes single-metric deterministic queries directly to ProfileAgent (0 tokens).
 * - AI-Last: escalates multi-metric synthesis and open-ended Q&A to ConversationAgent.
 * - Registered on InternalAgentBridge with its own AgentManifest and ToolRegistry.
 *
 * Routing decision table:
 *   11am / cutoff               → ProfileAgent  CHECK_11AM_CUTOFFS     (LOCAL_DETERMINISTIC)
 *   balance / advance / deposit → ProfileAgent  GET_FINANCIAL_HEALTH   (LOCAL_DETERMINISTIC)
 *   indent / order              → ProfileAgent  GET_TODAY_INDENTS       (LOCAL_DETERMINISTIC)
 *   everything else             → ConversationAgent  ANSWER_PROFILE_QA  (LOCAL_DETERMINISTIC or AI_ESCALATED)
 */

import type { InternalAgentBridge } from '../bridge/AgentBridge'
import type { TurnResponse } from '../bridge/AgentBridge'
import { ToolRegistry } from '../bridge/ToolRegistry'
import { PROFILE_AGENT_ID } from './ProfileAgent'
import { CONVERSATION_AGENT_ID } from './ConversationAgent'
import type {
  FinancialHealthDTO,
  TodayIndentsDTO,
  CutoffCheckDTO,
  MonthlySummaryDTO,
  ProductAuditDTO,
} from '../tools/CustomerProfileTool'

export const SUPERVISOR_AGENT_ID = 'SupervisorAgent'

// ── Route classification ──────────────────────────────────────────────────────

type RouteTarget =
  | { agent: 'ProfileAgent'; intent: 'CHECK_11AM_CUTOFFS' }
  | { agent: 'ProfileAgent'; intent: 'GET_FINANCIAL_HEALTH' }
  | { agent: 'ProfileAgent'; intent: 'GET_TODAY_INDENTS' }
  | { agent: 'ProfileAgent'; intent: 'GET_MONTHLY_SUMMARY' }
  | { agent: 'ProfileAgent'; intent: 'AUDIT_PRODUCT_IN_INDENT'; searchTerm: string }
  | { agent: 'ConversationAgent'; intent: 'ANSWER_PROFILE_QA' }

const CUTOFF_KEYWORDS   = ['11am', 'cutoff', 'cut-off', 'cut off', 'before 11', 'advance order']
const BALANCE_KEYWORDS  = ['balance', 'advance', 'deposit', 'security', 'outstanding', 'financial', 'health', 'payable']
const INDENT_KEYWORDS   = ['indent', 'order', 'orders', 'today', 'daily', 'qty', 'quantity', 'items']
// 'moth' captures the common "month" typo; 'to date' and 'mtd' cover shorthand
const MONTHLY_KEYWORDS  = ['month', 'monthly', 'moth', 'mtd', 'to date', 'this month', 'month to date']
const AUDIT_KEYWORDS = [
  'is ', 'are ', 'does ', 'do we', 'has ', 'have ',
  'any ', 'check if', 'available', 'in indent', 'in order',
  'in today', 'do you have', 'is there',
]

/**
 * Classifies a user message into a routing target.
 * Local-First: single-metric queries go directly to ProfileAgent (0 tokens, <1ms).
 * AI-Last: everything else goes to ConversationAgent.
 */
function classifyRoute(message: string, bridge: InternalAgentBridge): RouteTarget {
  const lower = message.toLowerCase()

  if (
    AUDIT_KEYWORDS.some((kw) => lower.includes(kw)) &&
    bridge.hasCapability(PROFILE_AGENT_ID, 'AUDIT_PRODUCT_IN_INDENT')
  ) {
    return {
      agent: 'ProfileAgent',
      intent: 'AUDIT_PRODUCT_IN_INDENT',
      searchTerm: extractSearchTerm(message),  // extract noun phrase from question
    
    }
  }

  // Single-metric: 11AM cutoff check
  if (
    CUTOFF_KEYWORDS.some((kw) => lower.includes(kw)) &&
    bridge.hasCapability(PROFILE_AGENT_ID, 'CHECK_11AM_CUTOFFS')
  ) {
    return { agent: 'ProfileAgent', intent: 'CHECK_11AM_CUTOFFS' }
  }

  // Single-metric: balance / financial health
  if (
    BALANCE_KEYWORDS.some((kw) => lower.includes(kw)) &&
    bridge.hasCapability(PROFILE_AGENT_ID, 'GET_FINANCIAL_HEALTH')
  ) {
    return { agent: 'ProfileAgent', intent: 'GET_FINANCIAL_HEALTH' }
  }

  // Single-metric: today's indent
  if (
    INDENT_KEYWORDS.some((kw) => lower.includes(kw)) &&
    bridge.hasCapability(PROFILE_AGENT_ID, 'GET_TODAY_INDENTS')
  ) {
    return { agent: 'ProfileAgent', intent: 'GET_TODAY_INDENTS' }
  }

  // Single-metric: monthly summary (checked after today's indent to avoid 'today' stealing 'moth to date')
  if (
    MONTHLY_KEYWORDS.some((kw) => lower.includes(kw)) &&
    bridge.hasCapability(PROFILE_AGENT_ID, 'GET_MONTHLY_SUMMARY')
  ) {
    return { agent: 'ProfileAgent', intent: 'GET_MONTHLY_SUMMARY' }
  }

  // Multi-metric / open-ended → ConversationAgent
  return { agent: 'ConversationAgent', intent: 'ANSWER_PROFILE_QA' }
}

// ── Local formatters for direct ProfileAgent responses ───────────────────────

function fmt(n: number): string {
  return '₹\u00a0' + n.toLocaleString('en-IN', { minimumFractionDigits: 2 })
}

function formatFinancialHealth(h: FinancialHealthDTO): string {
  const lines = [
    `**Financial Health**`,
    `Advance balance: **${h.display.advanceBalance}**`,
    `Security deposit: **${h.display.securityDeposit}**`,
  ]
  if (h.outStandingBalance > 0) {
    lines.push(`Outstanding: **${h.display.outstandingBalance}**${h.outStandingBalanceDate ? ` (as on ${h.outStandingBalanceDate})` : ''}`)
  }
  lines.push(`Today's order value: **${h.display.todayOrderValue}**`)
  lines.push(`Net payable after advance: **${h.display.netPayable}**`)
  lines.push(h.hasSufficientAdvance
    ? `✅ Advance balance covers today's orders.`
    : `⚠️ Advance balance may be insufficient for today's orders.`)
  return lines.join('\n')
}

function formatTodayIndents(d: TodayIndentsDTO): string {
  const lines = [
    `**Today's Indent**`,
    `Total items: **${d.totalQty}** across **${d.itemCount}** products`,
    `Total amount: **${d.display.totalAmount}**`,
    ``,
    `Products:`,
  ]
  d.items.slice(0, 8).forEach((item) => {
    lines.push(`• **${item.productName}** — Qty: ${item.quantity} (${item.shift})`)
  })
  if (d.items.length > 8) lines.push(`…and ${d.items.length - 8} more.`)
  return lines.join('\n')
}

function formatCutoffs(c: CutoffCheckDTO): string {
  if (c.cutoffItems.length === 0) return `No BEFORE-11AM advance-order items found in today's indent.`
  const lines = [
    `**11AM Advance-Order Items**`,
    c.isPastCutoff
      ? `⚠️ The 11AM cutoff has already passed.`
      : `✅ Cutoff has not passed — you can still place these orders.`,
    `At-risk amount: **${c.display.atRiskAmount}** (${c.exposurePercentage}% of ${fmt(c.totalIndentAmount)})`,
    ``,
    `Items:`,
  ]
  c.cutoffItems.forEach((item) => {
    lines.push(`• **${item.productName}** — Qty: ${item.quantity}`)
  })
  return lines.join('\n')
}

function formatMonthlySummary(m: MonthlySummaryDTO): string {
  const lines = [
    `**Month-to-Date Summary**`,
    `Total quantity: **${m.monthlyQty}**`,
    `Total amount: **${m.display.monthlyAmount}**`,
    `Products this month: **${m.productCount}**`,
  ]
  if (m.products.length > 0) {
    lines.push(``)
    lines.push(`Product breakdown:`)
    m.products.slice(0, 8).forEach((p) => {
      lines.push(`• **${p.productName}** — Qty: ${p.quantity} (${fmt(p.amount)})`)
    })
    if (m.products.length > 8) lines.push(`…and ${m.products.length - 8} more.`)
  }
  return lines.join('\n')
}

/**
 * Converts a ProductAuditDTO into a human-readable chat bubble string.
 *
 * TWO CASES:
 *   found = false → ❌ message with the search term so user knows what was checked
 *   found = true  → ✅ message
 *                    Single match → full detail (name, qty, shift, amount)
 *                    Multiple matches → list all with totals
 *
 * WHY IS FORMATTING HERE (not in ProfileAgent)?
 *   ProfileAgent is a pure DATA agent. It returns structured DTOs.
 *   SupervisorAgent owns the response text for all direct-route cases.
 *   This means ProfileAgent could be reused by other agents or a future
 *   REST endpoint without being coupled to chat bubble language.
 */
function formatAuditResult(r: ProductAuditDTO): string {
  // ── Not found ───────────────────────────────────────────────────────────────
  if (!r.found) {
    return [
      `❌ No product matching **"${r.searchTerm}"** was found in today's indent.`,
      // Hint: guide the user toward a shorter search term
      `Try searching with fewer words, e.g. *"curd"* or *"500 ml"*.`,
    ].join('\n')
  }

  const lines: string[] = []

  // ── Single match — show full line detail ────────────────────────────────────
  if (r.matches.length === 1) {
    const m = r.matches[0]
    lines.push(
      // Answers the question directly: "Yes, [product] is in today's indent"
      `✅ Yes, **${m.productName}** is in today's indent — ` +
      `**${m.quantity} ${m.uomDescription}** (${m.shift} shift, ${fmt(m.amount)})`
    )
  } else {
    // ── Multiple matches — show summary + itemised list ──────────────────────
    // e.g. user searches "curd" → matches all curd SKUs
    lines.push(
      `✅ **${r.matches.length} products** matching **"${r.searchTerm}"** found in today's indent:`,
      `Total quantity: **${r.totalQty}** | Total amount: **${r.display.totalAmount}**`,
      ``,  // blank line before the list
    )
    r.matches.forEach((m) => {
      lines.push(`• **${m.productName}** — Qty: **${m.quantity}** (${m.shift}, ${fmt(m.amount)})`)
    })
  }

  return lines.join('\n')
}

function extractSearchTerm(message: string): string {
  return message
    // Strip leading question verbs (case-insensitive, greedy word boundary)
    .replace(/^(is|are|does|do we have|do you have|has|have|any|check if|is there)\s+/i, '')
    // Strip trailing location context
    .replace(/\s+(in today['s]*\s*(indent|order)?|in indent|in order|available|there).*$/i, '')
    // Strip trailing question mark and anything after
    .replace(/\?.*$/, '')
    .trim()
}

// ── Agent context ─────────────────────────────────────────────────────────────

interface SupervisorContext {
  bridge: InternalAgentBridge
}

// ── Payload ───────────────────────────────────────────────────────────────────

interface RoutePayload {
  message: string
}

// ── Tool handler ──────────────────────────────────────────────────────────────

async function routeUserMessage(
  ctx: SupervisorContext,
  payload: RoutePayload
): Promise<TurnResponse> {
  // Strip the bot name "vashi" (any casing) so users can say
  // "Vashi, what's today's orders?" and the classifier only sees
  // "what's today's orders?"
  const message = payload.message
    .replace(/\bvashi[,.]?\s*/gi, '')
    .trim() || payload.message.trim()

  const { bridge } = ctx
  const start = performance.now()

  const route = classifyRoute(message, bridge)

  // ── Direct ProfileAgent route (single-metric, 0 tokens) ─────────────────────
  if (route.agent === 'ProfileAgent') {
    if (route.intent === 'GET_FINANCIAL_HEALTH') {
      const data = await bridge.ask<FinancialHealthDTO>({
        from: SUPERVISOR_AGENT_ID, to: PROFILE_AGENT_ID, intent: 'GET_FINANCIAL_HEALTH',
      })
      return {
        text: formatFinancialHealth(data),
        agentId: PROFILE_AGENT_ID,
        resolutionTier: 'LOCAL_DETERMINISTIC',
        tokensUsed: 0,
        durationMs: Math.round((performance.now() - start) * 100) / 100,
      }
    }
    if (route.intent === 'GET_TODAY_INDENTS') {
      const data = await bridge.ask<TodayIndentsDTO>({
        from: SUPERVISOR_AGENT_ID, to: PROFILE_AGENT_ID, intent: 'GET_TODAY_INDENTS',
      })
      return {
        text: formatTodayIndents(data),
        agentId: PROFILE_AGENT_ID,
        resolutionTier: 'LOCAL_DETERMINISTIC',
        tokensUsed: 0,
        durationMs: Math.round((performance.now() - start) * 100) / 100,
      }
    }
    if (route.intent === 'CHECK_11AM_CUTOFFS') {
      const data = await bridge.ask<CutoffCheckDTO>({
        from: SUPERVISOR_AGENT_ID, to: PROFILE_AGENT_ID, intent: 'CHECK_11AM_CUTOFFS',
      })
      return {
        text: formatCutoffs(data),
        agentId: PROFILE_AGENT_ID,
        resolutionTier: 'LOCAL_DETERMINISTIC',
        tokensUsed: 0,
        durationMs: Math.round((performance.now() - start) * 100) / 100,
      }
    }
    if (route.intent === 'GET_MONTHLY_SUMMARY') {
      const data = await bridge.ask<MonthlySummaryDTO>({
        from: SUPERVISOR_AGENT_ID, to: PROFILE_AGENT_ID, intent: 'GET_MONTHLY_SUMMARY',
      })
      return {
        text: formatMonthlySummary(data),
        agentId: PROFILE_AGENT_ID,
        resolutionTier: 'LOCAL_DETERMINISTIC',
        tokensUsed: 0,
        durationMs: Math.round((performance.now() - start) * 100) / 100,
      }
    }
    // ── Audit: check whether a specific product is in today's indent ────────────
    if (route.intent === 'AUDIT_PRODUCT_IN_INDENT') {
      // Pass the extracted searchTerm as payload to ProfileAgent.
      // ProfileAgent's ToolRegistry routes it to auditProductInIndent().
      // SupervisorAgent never touches the raw CustomerProfile — black-box A2A.
      const data = await bridge.ask<ProductAuditDTO>({
        from: SUPERVISOR_AGENT_ID,
        to: PROFILE_AGENT_ID,
        intent: 'AUDIT_PRODUCT_IN_INDENT',
        payload: { searchTerm: route.searchTerm }, // extracted noun phrase
      })

      return {
        text: formatAuditResult(data),     // ✅ / ❌ human-readable string
        agentId: PROFILE_AGENT_ID,         // ProfileAgent did the data work
        resolutionTier: 'LOCAL_DETERMINISTIC',
        tokensUsed: 0,                     // pure in-memory scan
        durationMs: Math.round((performance.now() - start) * 100) / 100,
      }
    }
  }

  // ── ConversationAgent route (multi-metric or open-ended) ────────────────────
  const response = await bridge.ask<TurnResponse>({
    from: SUPERVISOR_AGENT_ID,
    to: CONVERSATION_AGENT_ID,
    intent: 'ANSWER_PROFILE_QA',
    payload: { query: message },
  })

  return response
}

// ── Agent registration ────────────────────────────────────────────────────────

/**
 * Mounts SupervisorAgent onto the shared InternalAgentBridge.
 *
 * @param bridge  Active in-process A2A message bus.
 */
export function registerSupervisorAgent(bridge: InternalAgentBridge): void {
  const registry = new ToolRegistry<SupervisorContext>()

  registry.register<RoutePayload, TurnResponse>({
    descriptor: {
      intent: 'ROUTE_USER_MESSAGE',
      name: 'Route User Message',
      description: 'Classifies user intent and routes to ProfileAgent (Local-First) or ConversationAgent (AI-Last).',
      costType: 'LOCAL_ZERO_TOKEN',
    },
    handler: (ctx, p) => routeUserMessage(ctx, p as RoutePayload),
  })

  bridge.registerAgent(
    {
      agentId: SUPERVISOR_AGENT_ID,
      role: 'Registry-aware Local-First / AI-Last intent classifier and router.',
      publicIntents: registry.getPublicIntents(),
      tools: registry.getDescriptors(),
    },
    (req) => registry.invoke(req.intent, { bridge }, req.payload)
  )
}
