/**
 * @file GreetingAgent.ts
 * @description Session-aware startup greeting agent operating purely on local silicon (0 tokens).
 *
 * Architectural Role:
 * - Registered on InternalAgentBridge with a private ToolRegistry.
 * - Strictly decoupled from CustomerProfile services and CustomerProfileTools.
 * - Fetches customer identity strictly via bridge.ask → ProfileAgent (GET_CUSTOMER_IDENTITY).
 * - Also fetches CHECK_11AM_CUTOFFS to append a cutoff status line when within 1 hour.
 * - Combines identity with SessionTool to produce a time-aware fresh vs. same-day greeting.
 *
 * Public intents (via ToolRegistry):
 *   GENERATE_STARTUP_GREETING — returns GreetingResult (message, isReloadSameDay, timeGreeting, cutoffAlert)
 */

import type { InternalAgentBridge } from '../bridge/AgentBridge'
import type { CustomerIdentityDTO, CutoffCheckDTO } from '../tools/CustomerProfileTool'
import { ToolRegistry } from '../bridge/ToolRegistry'
import { PROFILE_AGENT_ID } from './ProfileAgent'
import {
  resolveTimeGreeting,
  checkAndMarkSameDaySession,
  type TimeGreeting,
} from '../tools/SessionTool'

export const GREETING_AGENT_ID = 'GreetingAgent'

// ── Output type ───────────────────────────────────────────────────────────────

/** Visual urgency signal for the greeting bubble. */
export type CutoffAlertLevel = 'none' | 'warning' | 'danger'

/** Structured output returned by GENERATE_STARTUP_GREETING. */
export interface GreetingResult {
  /** Final synthesized greeting string rendered in the Copilot chat. */
  message: string
  /** True when the customer already opened the workspace earlier today. */
  isReloadSameDay: boolean
  /** Time-of-day salutation used in template selection. */
  timeGreeting: TimeGreeting
  /**
   * Cutoff alert level for the greeting bubble:
   * - 'warning' → within 60 min of cutoff (green accent)
   * - 'danger'  → past cutoff (red accent)
   * - 'none'    → more than 60 min away (no accent)
   */
  cutoffAlert: CutoffAlertLevel
  /** Minutes remaining until (or since, negative) 11 AM cutoff. */
  minutesUntilCutoff: number
  /** Formatted 12-hour cutoff time string, e.g. "11:38 PM". Sourced from CutoffCheckDTO.display.cutoffTime. */
  cutoffTimeDisplay: string
}

// ── Context type for GreetingAgent's ToolRegistry ────────────────────────────

/** GreetingAgent's private context — the bridge reference needed to call ProfileAgent. */
interface GreetingContext {
  bridge: InternalAgentBridge
}

// ── Tool implementation ───────────────────────────────────────────────────────

async function generateStartupGreeting(ctx: GreetingContext): Promise<GreetingResult> {
  // A2A: fetch identity + cutoff status from ProfileAgent — GreetingAgent never imports CustomerProfileTool
  const [{ customerId, customerName }, cutoffs] = await Promise.all([
    ctx.bridge.ask<CustomerIdentityDTO>({
      from: GREETING_AGENT_ID,
      to: PROFILE_AGENT_ID,
      intent: 'GET_CUSTOMER_IDENTITY',
    }),
    ctx.bridge.ask<CutoffCheckDTO>({
      from: GREETING_AGENT_ID,
      to: PROFILE_AGENT_ID,
      intent: 'CHECK_11AM_CUTOFFS',
    }),
  ])

  const timeGreeting = resolveTimeGreeting()
  const { isReloadSameDay } = checkAndMarkSameDaySession(customerId)

  const freshTemplates = [
    `Hello ${customerName}, How may I help you?`,
    `${timeGreeting} ${customerName}`,
  ]
  const reloadTemplates = [
    `Welcome Back! ${customerName}, How may I help you?`,
    `${timeGreeting} ${customerName}, Welcome Back!`,
  ]

  const pool = isReloadSameDay ? reloadTemplates : freshTemplates
  let message = pool[Math.floor(Math.random() * pool.length)]

  // Always introduce Vashi after the greeting line
  message += `\nI am Vashi, How may I help you?`

  // Append cutoff status line when within 1 hour of cutoff or already past it
  const { minutesUntilCutoff, isPastCutoff, display } = cutoffs
  let cutoffAlert: CutoffAlertLevel = 'none'

  if (isPastCutoff) {
    cutoffAlert = 'danger'
    const minsAgo = Math.abs(minutesUntilCutoff)
    message += `\n⚠️ The ${display.cutoffTime} cutoff has passed — ${minsAgo} min ago. Advance orders are now closed.`
  } else if (minutesUntilCutoff <= 60) {
    cutoffAlert = 'warning'
    message += `\n🟢 ${display.cutoffTime} cutoff in ${minutesUntilCutoff} min — place advance orders now!`
  }

  return { message, isReloadSameDay, timeGreeting, cutoffAlert, minutesUntilCutoff, cutoffTimeDisplay: display.cutoffTime }
}

// ── Agent registration ────────────────────────────────────────────────────────

/**
 * Mounts GreetingAgent onto the shared InternalAgentBridge with its full manifest.
 *
 * @param bridge  Active in-process A2A message bus.
 */
export function registerGreetingAgent(bridge: InternalAgentBridge): void {
  const registry = new ToolRegistry<GreetingContext>()

  registry.register<undefined, GreetingResult>({
    descriptor: {
      intent: 'GENERATE_STARTUP_GREETING',
      name: 'Startup Greeting',
      description: 'Generates a time-aware fresh or same-day reload greeting using customer identity. 0 tokens.',
      costType: 'LOCAL_ZERO_TOKEN',
    },
    handler: (ctx) => generateStartupGreeting(ctx),
  })

  bridge.registerAgent(
    {
      agentId: GREETING_AGENT_ID,
      role: 'Session-aware startup greeting agent. Runs entirely on local silicon.',
      publicIntents: registry.getPublicIntents(),
      tools: registry.getDescriptors(),
    },
    (req) => registry.invoke(req.intent, { bridge }, req.payload)
  )
}
