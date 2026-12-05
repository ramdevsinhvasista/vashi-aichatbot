/**
 * @file types.ts — domain: LOCALIZATION
 * @description Strict DTOs for the Python translation server contract.
 *
 * IngressProfile  → response from POST /ingress
 * LocalizedTurnResult → final shape returned to the UI / calling agent
 */

// ── Ingress ───────────────────────────────────────────────────────────────────

/** Shape returned by POST /ingress on the Python translation server. */
export interface IngressProfile {
  raw_input:          string;   // original user text as received
  primary_language:   string;   // detected language, e.g. "Telugu"
  script_style:       string;   // e.g. "Tenglish" | "Telugu-Script"
  candidate_english:  string;   // offline-translated English draft
  confidence:         number;   // 0.0–1.0 translation confidence score
  latency_ms:         number;   // time taken by /ingress in milliseconds
}

// ── Egress ────────────────────────────────────────────────────────────────────

/** Shape returned by POST /egress on the Python translation server. */
export interface EgressResult {
  localized_response: string;  // translated back to user's language
  latency_ms:         number;  // time taken by /egress in milliseconds
}

// ── Bridge Result ─────────────────────────────────────────────────────────────

/** Tier tag: which path was taken for this turn. */
export type TierUsed = 'TIER_1_OFFLINE_DIRECT' | 'TIER_2_SINGLE_PASS_HYBRID';

/** Final result returned from localizeOutput() back to the UI layer. */
export interface LocalizedTurnResult {
  final_response:         string;    // text ready to display to the user
  tier_used:              TierUsed;  // which confidence tier was activated
  tokens_saved_estimate:  number;    // estimated LLM tokens saved vs naive approach
  total_latency_ms:       number;    // cumulative ms (ingress + egress if any)
}

// ── Bridge Profile (passed through the pipeline per turn) ─────────────────────

/**
 * Returned by languageBridge.ingress().
 * Carries everything WorkflowGateway and ChatPane need for one conversation turn.
 */
export interface LangBridgeProfile {
  /** The prompt to pass into the agent (clean English or hybrid envelope). */
  agentPrompt:      string;
  /** Raw IngressProfile from the Python server for telemetry display. */
  ingress:          IngressProfile;
  /** Which tier was selected. */
  tier_used:        TierUsed;
}

// ── UI Telemetry (flat, UI-ready shape) ───────────────────────────────────────

/**
 * Flat, UI-facing telemetry object attached to each assistant message bubble.
 * Derived from LangBridgeProfile by WorkflowGateway before returning TurnResponse.
 */
export interface LangTelemetry {
  /** Which processing tier was used for this turn. */
  tier:             'TIER_1_OFFLINE' | 'TIER_2_HYBRID' | 'FALLBACK_ENGLISH';
  /** Detected language, e.g. "Gujarati", "Hindi", "English". */
  primaryLanguage:  string;
  /** Script style, e.g. "Gujarati_Unicode", "Romanized_CodeMixed". */
  scriptStyle:      string;
  /** Translation confidence score (0.0–1.0). */
  confidence:       number;
  /** Total Python /ingress + /egress round-trip latency in ms. */
  bridgeLatencyMs:  number;
  /** Canonical English string passed to the Supervisor agent. */
  candidateEnglish: string;
}
