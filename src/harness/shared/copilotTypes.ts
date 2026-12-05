/**
 * @file copilotTypes.ts
 * @description Shared UI-facing types and lightweight helpers decoupled from Phase 2 Mastra internals.
 */

import type { CustomerProfile } from '../services/CustomerProfile/CustomerProfileService'
import type { NavTab } from '../../ui/NavBar/NavBar'
import type { LangTelemetry } from '../../localization/types'

export type CutoffAlertLevel = 'none' | 'warning' | 'danger'

export type ResolutionTier =
  | 'LOCAL_DETERMINISTIC'
  | 'LOCAL_SYNTHESIS'
  | 'LLM_SYNTHESIS'

export interface BridgeTrace {
  from: string
  to: string
  intent: string
  durationMs: number
  status: 'ok' | 'error'
  hop?: string
  result?: unknown
}

export interface AgentManifest {
  agentId: string
  role: string
  tools: Array<{
    intent: string
    costType: 'LOCAL_ZERO_TOKEN' | 'LLM'
    description: string
  }>
}

export interface TurnResponse {
  text: string
  agentId: string
  resolutionTier: ResolutionTier
  tokensUsed: number
  durationMs: number
  traces?: BridgeTrace[]
  uiAction?: {
    type: 'OPEN_VIEW'
    view: NavTab
  }
  /** Populated when the Language Bridge processed this turn. Undefined if bridge offline. */
  langTelemetry?: LangTelemetry
}

export interface ConversationTurn {
  id: string
  role: 'user' | 'assistant'
  text: string
  response?: TurnResponse
  timestamp: string
}

export function classifyLLMEligibility(query: string): { eligible: boolean; reason: string } {
  const trimmed = query.trim()
  if (trimmed.length < 3) {
    return { eligible: false, reason: 'Query too short' }
  }
  return { eligible: true, reason: 'Eligible for copilot synthesis' }
}

function parseCutoffMinutes(cutOffTime: string): number {
  const match = cutOffTime.trim().match(/^(\d{1,2}):(\d{2})\s*(am|pm)$/i)
  if (!match) return 11 * 60
  let hours = parseInt(match[1], 10)
  const mins = parseInt(match[2], 10)
  const period = match[3].toLowerCase()
  if (period === 'am') {
    if (hours === 12) hours = 0
  } else if (hours !== 12) {
    hours += 12
  }
  return hours * 60 + mins
}

export function check11AmCutoffs(profile: CustomerProfile) {
  const now = new Date()
  const nowMins = now.getHours() * 60 + now.getMinutes()
  const cutoffMins = parseCutoffMinutes(profile.cutOffTime || '11:00 am')
  const minutesUntilCutoff = cutoffMins - nowMins
  const isPastCutoff = nowMins >= cutoffMins

  return {
    isPastCutoff,
    minutesUntilCutoff,
    display: {
      cutoffTime: profile.cutOffTime || '11:00 am',
    },
  }
}
