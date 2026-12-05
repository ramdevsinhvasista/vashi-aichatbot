/**
 * @file TurnContext.ts — domain: LOCALIZATION
 * @description Per-turn shared store for the canonical English intent.
 *
 * WorkflowGateway calls setTurnEnglish(candidateEnglish) before invoking the
 * supervisorAgent. Each delegation tool calls getTurnEnglish() to override the
 * LLM-generated query with the guaranteed-clean English string, ensuring
 * worker agents (finance, orders, profile) always receive pure English.
 *
 * This is a module-level singleton — safe because the Node server handles
 * one request at a time per process for our demo setup.
 */

let _candidateEnglish: string | null = null

/** Set by WorkflowGateway before each agent.generate() call. */
export function setTurnEnglish(english: string): void {
  _candidateEnglish = english
}

/**
 * Returns the stored candidate English for the current turn.
 * Returns null when the bridge was offline (Tier 0 / English pass-through).
 */
export function getTurnEnglish(): string | null {
  return _candidateEnglish
}

/** Called by WorkflowGateway after the full turn completes to avoid bleed-through. */
export function clearTurnEnglish(): void {
  _candidateEnglish = null
}
