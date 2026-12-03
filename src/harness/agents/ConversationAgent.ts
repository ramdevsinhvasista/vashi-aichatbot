/**
 * @file ConversationAgent.ts
 * @description Profile-aware Q&A agent. Handles all user turns after intent routing.
 *
 * Architectural Role:
 * - Owns no data — fetches all ERP data from ProfileAgent via bridge.ask (black-box A2A).
 * - Uses a private ToolRegistry<ConversationContext> — single public intent: ANSWER_PROFILE_QA.
 * - Reads bounded context from bridge.log.getRecentTurns(6) for follow-up coherence.
 * - Local-First: deterministic resolver produces answers at 0 tokens (LOCAL_DETERMINISTIC tier).
 * - AI-Last: optional ScopedLlmSynthesizer callback enables escalation (AI_ESCALATED tier).
 *
 * Public intents (via ToolRegistry):
 *   ANSWER_PROFILE_QA — answers any ERP or general question using profile data + history.
 */

import type { InternalAgentBridge } from '../bridge/AgentBridge'
import type { ConversationTurn, TurnResponse, ResolutionTier } from '../bridge/AgentBridge'
import { ToolRegistry } from '../bridge/ToolRegistry'
import { PROFILE_AGENT_ID } from './ProfileAgent'
import type {
  CustomerIdentityDTO,
  FinancialHealthDTO,
  TodayIndentsDTO,
  CutoffCheckDTO,
  MonthlySummaryDTO,
} from '../tools/CustomerProfileTool'
import { classifyLLMEligibility } from '../llm/LLMEligibilityClassifier'

export const CONVERSATION_AGENT_ID = 'ConversationAgent'

// ── LLM synthesiser hook ──────────────────────────────────────────────────────

/**
 * Optional callback injected at registration time.
 * When provided, complex multi-metric queries are escalated to the LLM.
 * When absent, the deterministic local resolver is used as fallback.
 */
export type ScopedLlmSynthesizer = (
  query: string,
  context: {
    identity: CustomerIdentityDTO
    financialHealth: FinancialHealthDTO
    todayIndents: TodayIndentsDTO
    cutoffs: CutoffCheckDTO
    monthlySummary: MonthlySummaryDTO
    recentTurns: ConversationTurn[]
  }
) => Promise<{ text: string; tokensUsed: number }>

// ── Agent context ─────────────────────────────────────────────────────────────

interface ConversationContext {
  bridge: InternalAgentBridge
  llm?: ScopedLlmSynthesizer
}

// ── Payload type ──────────────────────────────────────────────────────────────

interface QAPayload {
  query: string
}

// ── Deterministic local resolver ──────────────────────────────────────────────

function buildLocalAnswer(
  query: string,
  identity: CustomerIdentityDTO,
  health: FinancialHealthDTO,
  indents: TodayIndentsDTO,
  cutoffs: CutoffCheckDTO,
  monthly: MonthlySummaryDTO,
  history: ConversationTurn[]
): string {
  const lower = query.toLowerCase().trim()
  const name = identity.customerName

  // ── Circuit-breaker: conversational noise ───────────────────────────────────
  // Short meaningless inputs that carry no intent — reply with a brief nudge
  // rather than dumping the full snapshot. Saves compute and reads naturally.
  const CIRCUIT_BREAKERS = [
    'nothing', 'nope', 'no', 'nah', 'never mind', 'nevermind', 'nm',
    'ok', 'okay', 'k', 'kk', 'fine', 'sure', 'alright', 'got it',
    'thanks', 'thank', 'ty', 'thx',
    'yes', 'yeah', 'yep', 'yup', 'sure',
    'bye', 'goodbye', 'later', 'cya',
    'hmm', 'hm', 'ah', 'oh', 'uh', 'um',
    'lol', 'haha', 'ha', 'stop', 'cancel', 'denie',
  ]
  if (CIRCUIT_BREAKERS.includes(lower) || (lower.length <= 3 && !/\d/.test(lower))) {
    return `Got it, **${name}**! Let me know if you need anything — balance, indent, cutoffs, or monthly summary.`
  }

  // ── Bot identity ─────────────────────────────────────────────────────────────
  if (
    lower.includes('who are you') ||
    lower.includes('who are you?') ||
    lower.includes('tell me about yourself') ||
    lower.includes('tell me about your self') ||
    lower.includes('give me intro') ||
    lower.includes('introduce yourself') ||
    lower.includes('what are you') ||
    lower.includes('what are you?') ||
    lower.includes('your name')
  ) {
    return [
      `I am **Vashi** — *Vasista Hybrid Intelligence*, your personal ERP System Assistant.`,
      `You can call me **Vashi**.`,
      ``,
      `I can help you with your daily ERP data — balance, today's indent, cutoffs, monthly summary, and product lookups — all without leaving this screen.`,
    ].join('\n')
  }

  // ── Greeting / social ───────────────────────────────────────────────────────
  if (lower.match(/^(hi|hello|hey|good\s*(morning|afternoon|evening)|namaste)/)) {
    const isReturn = history.filter((t) => t.role === 'assistant').length > 0
    return isReturn
      ? `Welcome back, **${name}**! How can I help you?`
      : `Hello **${name}**! Ask me about your balance, orders, or products.`
  }
  if (lower.includes('thank')) {
    return `You're welcome, **${name}**! Let me know if there's anything else.`
  }
  if (lower.match(/^(bye|goodbye|see you)/)) {
    return `Goodbye, **${name}**! Have a great day.`
  }
  if (lower.includes('help') || lower.includes('what can you')) {
    return [
      `I can help you with:`,
      `• **Balance** — advance balance, security deposit, outstanding`,
      `• **Today's Indent** — qty, amount, item list`,
      `• **Daily Cutoffs** — advance-order items and exposure risk`,
      `• **Monthly Summary** — month-to-date totals`,
      `• **Profile** — customer ID, route, city`,
    ].join('\n')
  }

  // ── 11AM cutoff ─────────────────────────────────────────────────────────────
  if (lower.includes('time') || lower.includes('cutoff') || lower.includes('cut-off') || lower.includes('cut off') || lower.includes('before 11') || lower.includes('time left') || lower.includes('remaining')) {
    const { cutoffItems, exposurePercentage, isPastCutoff, minutesUntilCutoff, display } = cutoffs

    // Build the time-status line
    let timeStatus: string
    if (isPastCutoff) {
      const minsAgo = Math.abs(minutesUntilCutoff)
      const hrsAgo = Math.floor(minsAgo / 60)
      const minPart = minsAgo % 60
      const agoStr = hrsAgo > 0 ? `${hrsAgo}h ${minPart}m` : `${minsAgo} min`
      timeStatus = `⚠️ The **${display.cutoffTime}** cutoff has **already passed** — ${agoStr} ago. Advance orders are closed.`
    } else {
      const h = Math.floor(minutesUntilCutoff / 60)
      const m = minutesUntilCutoff % 60
      const remaining = h > 0 ? `${h}h ${m}m` : `${minutesUntilCutoff} min`
      timeStatus = `🟢 Cutoff: **${display.cutoffTime}** — **${remaining} remaining**. You can still place advance orders.`
    }

    if (cutoffItems.length === 0) {
      return [`No advance-order items found in today's indent, **${name}**.`, timeStatus].join('\n')
    }
    const lines = [
      `**${display.cutoffTime} Advance-Order Items** for **${name}**:`,
      timeStatus,
      `At-risk amount: **${display.atRiskAmount}** (${exposurePercentage}% of today's indent)`,
      ``,
      `Items:`,
    ]
    cutoffItems.forEach((item) => {
      lines.push(`• **${item.productName}** — Qty: ${item.quantity}`)
    })
    return lines.join('\n')
  }

  // ── Balance / advance / financial ───────────────────────────────────────────
  if (lower.includes('balance') || lower.includes('advance') || lower.includes('financial') || lower.includes('health')) {
    const { display, hasSufficientAdvance, outStandingBalanceDate } = health
    const lines = [
      `**Financial Health — ${name}**`,
      `Advance balance: **${display.advanceBalance}**`,
      `Security deposit: **${display.securityDeposit}**`,
    ]
    if (health.outStandingBalance > 0) {
      lines.push(`Outstanding: **${display.outstandingBalance}**${outStandingBalanceDate ? ` (as on ${outStandingBalanceDate})` : ''}`)
    }
    lines.push(`Today's order value: **${display.todayOrderValue}**`)
    lines.push(`Net payable after advance: **${display.netPayable}**`)
    lines.push(hasSufficientAdvance
      ? `✅ Advance balance is sufficient to cover today's orders.`
      : `⚠️ Advance balance may be insufficient for today's orders.`)
    return lines.join('\n')
  }

  // ── Security deposit only ───────────────────────────────────────────────────
  if (lower.includes('deposit') || lower.includes('security')) {
    return `Your security deposit is **${health.display.securityDeposit}**, **${name}**.`
  }

  // ── Monthly summary — typo-tolerant ('moth', 'to date', 'mtd') ─────────────
  if (
    lower.includes('month') || lower.includes('monthly') || lower.includes('moth') ||
    lower.includes('mtd') || lower.includes('to date')
  ) {
    const lines = [
      `**Month-to-Date Summary**`,
      `Total quantity: **${monthly.monthlyQty}**`,
      `Total amount: **${monthly.display.monthlyAmount}**`,
    ]
    if (monthly.products.length > 0) {
      lines.push(``)
      lines.push(`Product breakdown:`)
      monthly.products.slice(0, 8).forEach((p) => {
        lines.push(`• **${p.productName}** — Qty: ${p.quantity}`)
      })
      if (monthly.products.length > 8) lines.push(`…and ${monthly.products.length - 8} more.`)
    }
    return lines.join('\n')
  }

  // ── Today's indent / orders ─────────────────────────────────────────────────
  if (lower.includes('today') || lower.includes('indent') || lower.includes('order') || lower.includes('daily')) {
    const lines = [
      `**Today's Indent — ${name}**`,
      `Total items: **${indents.totalQty}** across **${indents.itemCount}** products`,
      `Total amount: **${indents.display.totalAmount}**`,
      ``,
      `Products:`,
    ]
    indents.items.slice(0, 8).forEach((item) => {
      lines.push(`• **${item.productName}** — Qty: ${item.quantity} (${item.shift})`)
    })
    if (indents.items.length > 8) lines.push(`…and ${indents.items.length - 8} more.`)
    return lines.join('\n')
  }

  // ── Profile / identity ──────────────────────────────────────────────────────
  if (lower.includes('profile') || lower.includes('who am i') || lower.includes('my id') || lower.includes('customer id') || lower.includes('account')) {
    return [
      `**Customer Profile**`,
      `Name: **${identity.customerName}**`,
      `Customer ID: **${identity.customerId}**`,
      `Route: **${identity.routeName}**`,
      `City: **${identity.city}**`,
    ].join('\n')
  }
  if (lower.includes('route')) return `You are on route **${identity.routeName}**, **${name}**.`
  if (lower.includes('city')) return `Your registered city is **${identity.city}**, **${name}**.`

  // ── Context-aware follow-up ─────────────────────────────────────────────────
  // Consult the last assistant reply to resolve pronouns and vague references.
  const lastAssistant = history.filter((t) => t.role === 'assistant').slice(-1)[0]
  const lastText = lastAssistant?.text.toLowerCase() ?? ''

  // "more" / "details" / "tell me more" after any previous answer
  if (lower.match(/^(more|details?|tell me more|expand|elaborate|show more|and\??)$/) && lastAssistant) {
    return `${lastAssistant.text}\n\nIs there anything specific you'd like to know more about, **${name}**?`
  }

  // Follow-up on balance context
  if (lastText.includes('balance') && (lower.includes('enough') || lower.includes('sufficient') || lower.includes('cover') || lower.includes('short'))) {
    return health.hasSufficientAdvance
      ? `✅ Yes, your advance balance of **${health.display.advanceBalance}** is sufficient to cover today's order of **${health.display.todayOrderValue}**, **${name}**.`
      : `⚠️ No, your advance balance of **${health.display.advanceBalance}** may not cover today's order of **${health.display.todayOrderValue}**. Net gap: **${health.display.netPayable}**.`
  }

  // Simple repeat / "again" — re-send last answer
  if (lower.match(/^(again|repeat|show again|resend|same)$/) && lastAssistant) {
    return lastAssistant.text
  }

  // Generic "balance" follow-up — only when the user message actually refers back
  // (contains a pronoun, follow-up word, or balance domain keyword).
  // Without this guard ANY unrecognised input after a balance answer inherits
  // balance context — e.g. "leave it" would return a balance figure.
  const refersBack =
    /\b(it|that|this|the amount|the balance|enough|more|again|still|so)\b/.test(lower) ||
    lower.includes('balance') || lower.includes('advance')

  if (lastText.includes('balance') && refersBack) {
    return `Your current advance balance is **${health.display.advanceBalance}**. Need anything else?`
  }

  // ── Out-of-scope vs. empty query ─────────────────────────────────────────────
  // If the message looks like a specific question (has a question mark, starts with
  // a question word, or is long enough to be an intent), reply with a polite
  // "I don't know" rather than dumping the generic summary.
  // Reserve the summary dump only for truly empty/vague inputs (e.g. bare "?", "ok").
  const looksLikeQuestion =
    lower.includes('?') ||
    /\b(what|when|where|why|how|who|which|am|can|could|do|does|did|is|are|was|were|will|shall|should|would|have|has|had|may|might|forgott?ing|missing|forgot?)\b/.test(lower)

  if (looksLikeQuestion) {
    return [
      `I'm not sure how to answer that, **${name}**.`,
      `I can help you with:`,
      `• **Balance** — advance balance, security deposit, outstanding`,
      `• **Today's Indent** — qty, amount, item list`,
      `• **Products** — "curd?", "paneer 500 ml?", "anything with 200 gms?"`,
      `• **Daily Cutoffs** — advance-order items and exposure risk`,
      `• **Monthly Summary** — month-to-date totals`,
    ].join('\n')
  }

  // ── Fallback snapshot (truly vague input) ───────────────────────────────────
  return [
    `Here's a quick snapshot for **${name}**:`,
    `• Advance balance: **${health.display.advanceBalance}**`,
    `• Today's indent: **${indents.totalQty} items** (${indents.display.totalAmount})`,
    `• ${cutoffs.display.cutoffTime} cutoff items: **${cutoffs.cutoffItems.length}** (${cutoffs.display.atRiskAmount} at risk)`,
    ``,
    `Ask about your balance, indent, cutoffs, monthly summary, or any product.`,
  ].join('\n')
}

// ── Tool handler ──────────────────────────────────────────────────────────────

async function answerProfileQA(
  ctx: ConversationContext,
  payload: QAPayload
): Promise<TurnResponse> {
  const { query } = payload
  const history = ctx.bridge.log.getRecentTurns(10)
  const startMs = performance.now()

  // Fetch all needed data from ProfileAgent in parallel via bridge (black-box A2A)
  const [identity, health, indents, cutoffs, monthly] = await Promise.all([
    ctx.bridge.ask<CustomerIdentityDTO>({
      from: CONVERSATION_AGENT_ID, to: PROFILE_AGENT_ID, intent: 'GET_CUSTOMER_IDENTITY',
    }),
    ctx.bridge.ask<FinancialHealthDTO>({
      from: CONVERSATION_AGENT_ID, to: PROFILE_AGENT_ID, intent: 'GET_FINANCIAL_HEALTH',
    }),
    ctx.bridge.ask<TodayIndentsDTO>({
      from: CONVERSATION_AGENT_ID, to: PROFILE_AGENT_ID, intent: 'GET_TODAY_INDENTS',
    }),
    ctx.bridge.ask<CutoffCheckDTO>({
      from: CONVERSATION_AGENT_ID, to: PROFILE_AGENT_ID, intent: 'CHECK_11AM_CUTOFFS',
    }),
    ctx.bridge.ask<MonthlySummaryDTO>({
      from: CONVERSATION_AGENT_ID, to: PROFILE_AGENT_ID, intent: 'GET_MONTHLY_SUMMARY',
    }),
  ])

  let text: string
  let resolutionTier: ResolutionTier = 'LOCAL_DETERMINISTIC'
  let tokensUsed = 0

  // AI-Last: escalate only when a synthesiser is injected AND the query is eligible.
  // LLMEligibilityClassifier gates every call — greetings, single-metric lookups,
  // high-confidence structural answers, and vague inputs are always resolved locally.
  if (ctx.llm) {
    const eligibility = classifyLLMEligibility(query)

    if (eligibility.eligible) {
      try {
        const llmResult = await ctx.llm(query, { identity, financialHealth: health, todayIndents: indents, cutoffs, monthlySummary: monthly, recentTurns: history })
        text = llmResult.text
        tokensUsed = llmResult.tokensUsed
        resolutionTier = 'AI_ESCALATED'
      } catch {
        // LLM unavailable — fall back to deterministic resolver
        text = buildLocalAnswer(query, identity, health, indents, cutoffs, monthly, history)
      }
    } else {
      // Ineligible — local resolver is high-confidence for this query type
      text = buildLocalAnswer(query, identity, health, indents, cutoffs, monthly, history)
    }
  } else {
    text = buildLocalAnswer(query, identity, health, indents, cutoffs, monthly, history)
  }

  const durationMs = Math.round((performance.now() - startMs) * 100) / 100

  return {
    text,
    agentId: CONVERSATION_AGENT_ID,
    resolutionTier,
    tokensUsed,
    durationMs,
  }
}

// ── Agent registration ────────────────────────────────────────────────────────

/**
 * Mounts ConversationAgent onto the shared InternalAgentBridge.
 *
 * @param bridge  Active in-process A2A message bus.
 * @param llm     Optional LLM synthesiser for AI_ESCALATED tier.
 */
export function registerConversationAgent(
  bridge: InternalAgentBridge,
  llm?: ScopedLlmSynthesizer
): void {
  const registry = new ToolRegistry<ConversationContext>()

  registry.register<QAPayload, TurnResponse>({
    descriptor: {
      intent: 'ANSWER_PROFILE_QA',
      name: 'Profile Q&A',
      description: 'Answers ERP and general questions using live profile data and conversation history.',
      costType: llm ? 'LLM_SCOPED' : 'LOCAL_ZERO_TOKEN',
    },
    handler: (ctx, p) => answerProfileQA(ctx, p as QAPayload),
  })

  bridge.registerAgent(
    {
      agentId: CONVERSATION_AGENT_ID,
      role: 'Profile-aware Q&A agent. Local-First with optional LLM escalation.',
      publicIntents: registry.getPublicIntents(),
      tools: registry.getDescriptors(),
    },
    (req) => registry.invoke(req.intent, { bridge, llm }, req.payload)
  )
}
