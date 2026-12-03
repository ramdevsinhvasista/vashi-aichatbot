/**
 * @file LLMEligibilityClassifier.ts
 * @description Stateless gate that decides whether a user query warrants LLM escalation.
 *
 * Architectural Role:
 * - Called by ConversationAgent BEFORE invoking ctx.llm.
 * - If eligible === false, ConversationAgent falls through to buildLocalAnswer,
 *   keeping tokensUsed = 0 and resolutionTier = 'LOCAL_DETERMINISTIC'.
 * - Knows nothing about the LLM provider, the bridge, or agent identities.
 *
 * EXCLUSION RULES (in evaluation order):
 *
 *   RULE 1 — GREETING / SOCIAL
 *     Pure social messages (hi, hello, thank you, bye, namaste) need no data lookup.
 *     The local resolver handles them with a personalised response.
 *
 *   RULE 2 — SINGLE-METRIC DIRECT LOOKUP
 *     "What is my balance?" / "Show today's indent" / "What is my customer ID?"
 *     These map 1-to-1 with a ProfileAgent DTO. buildLocalAnswer has high-confidence
 *     branches for all of them — no synthesis needed.
 *
 *   RULE 3 — HIGH-CONFIDENCE STRUCTURAL PATTERNS
 *     Queries that resolve entirely from one or two DTO fields:
 *       - 11AM cutoff questions
 *       - Security deposit only
 *       - Route / city identity
 *       - Monthly summary
 *     The local resolver produces structured, accurate markdown for these.
 *
 *   RULE 4 — VERY SHORT / VAGUE INPUT
 *     Single words, bare numbers, bare punctuation — the local fallback snapshot
 *     is more appropriate than an expensive LLM call.
 *
 *   RULE 5 — MULTI-METRIC / OPEN-ENDED QUESTIONS  → ELIGIBLE
 *     Anything that spans multiple DTOs, asks for comparison, asks "why", "how much
 *     more", "what should I do", or is long enough to be an analytical question.
 *     These are genuinely hard to answer deterministically — the LLM adds value.
 */

// ── Result type ───────────────────────────────────────────────────────────────

export type ExclusionReason =
  | 'GREETING'
  | 'DIRECT_SINGLE_METRIC'
  | 'HIGH_CONFIDENCE_STRUCTURAL'
  | 'TOO_SHORT_OR_VAGUE'

export interface EligibilityResult {
  /** true = escalate to LLM; false = use local deterministic resolver */
  eligible: boolean
  /** Only present when eligible === false */
  reason?: ExclusionReason
  /**
   * Estimated confidence that the LOCAL resolver will produce a good answer.
   * Range: 0–1.  Used for telemetry / future adaptive thresholds.
   */
  localConfidence: number
}

// ── Rule sets ─────────────────────────────────────────────────────────────────

/** RULE 1 — Greeting / social */
const GREETING_RE =
  /^(hi|hello|hey|good\s*(morning|afternoon|evening)|namaste|thank(s| you)?|bye|goodbye|see you)/i

/** RULE 2 — Single-metric direct lookups — matches the openings buildLocalAnswer handles */
const SINGLE_METRIC_PATTERNS: RegExp[] = [
  // Balance / financial
  /\b(what('?s| is)?|show|tell me|check|my)\b.*\b(balance|advance|financial|health|outstanding|payable)\b/i,
  // Today's indent / orders
  /\b(what('?s| is)?|show|give me|list|today'?s?|my)\b.*\b(indent|order|orders|daily|products today)\b/i,
  // Monthly summary
  /\b(what('?s| is)?|show|give me|my)\b.*\b(month(ly)?|mtd|month-to-date|this month)\b/i,
  // 11AM cutoff
  /\b(what('?s| is)?|show|check|are there|any)\b.*\b(cutoff|cut-?off|11\s*am|before 11|advance order)\b/i,
  // Security deposit
  /\b(what('?s| is)?|my)\b.*\b(security\s*deposit|deposit)\b/i,
  // Profile / identity
  /\b(what('?s| is)?|show|my)\b.*\b(profile|customer\s*id|account|who am i|name)\b/i,
  // Route / city
  /\b(what('?s| is)?|my|which)\b.*\b(route|city)\b/i,
]

/** RULE 3 — High-confidence structural patterns (single-domain, fully answerable locally) */
const STRUCTURAL_PATTERNS: RegExp[] = [
  // 11AM cutoff — entirely in CHECK_11AM_CUTOFFS DTO
  /\b(11\s*am|cutoff|cut-?off|before 11|advance order)\b/i,
  // Security deposit / deposit
  /\b(security\s*deposit|security)\b/i,
  // Route or city only
  /^(what('?s| is)?|my|which)?\s*(route|city)\b/i,
  // Monthly summary (mtd, to date)
  /\b(monthly|month\s*to\s*date|mtd|this month|month'?s?)\b/i,
  // Profile / identity block
  /\b(profile|who am i|my id|customer id|account number)\b/i,
  // Simple help query
  /\b(help|what can you|what do you do|capabilities)\b/i,
]

/** RULE 4 — Too short or vague */
const TOO_VAGUE_RE = /^[\w\s]{0,15}$/ // ≤ 15 chars (after trim)
const PURELY_VAGUE_WORDS = new Set([
  // Affirmatives / negatives
  'ok', 'okay', 'k', 'kk', 'yes', 'yeah', 'yep', 'yup',
  'no', 'nope', 'nah', 'nah',
  // Dismissals
  'nothing', 'never mind', 'nevermind', 'nm', 'fine', 'sure', 'alright', 'got it',
  // Filler
  'tell me', 'show', 'go', 'next', 'more', 'details',
  'hmm', 'hm', 'ah', 'oh', 'uh', 'um', 'lol', 'haha', 'ha',
  // Thanks / bye (also caught by GREETING_RE but belt-and-suspenders)
  'thanks', 'thank', 'ty', 'thx', 'bye', 'goodbye', 'later', 'cya',
])

// ── Multi-metric / analytical signals → eligible ──────────────────────────────

/**
 * RULE 5 — Positive signals that make the LLM worthwhile.
 * Any match here overrides Rules 2–4 (but NOT Rule 1 — greetings are always excluded).
 */
const ANALYTICAL_PATTERNS: RegExp[] = [
  // Comparison / gap analysis
  /\b(compare|vs|versus|difference|gap|how much more|short(fall)?|enough)\b/i,
  // Risk / action advice
  /\b(should i|what should|risk|at risk|exposure|advice|suggest|recommend)\b/i,
  // Causality / explanation
  /\b(why|how come|reason|because|explain|understand)\b/i,
  // Cross-domain questions (mentions two or more domains)
  /\b(balance|advance).*(indent|order|cutoff|month)/i,
  /\b(indent|order).*(balance|advance|cutoff|month)/i,
  /\b(cutoff).*(balance|indent|month)/i,
  // Open "what if" / projection
  /\b(what if|if i|scenario|projection|forecast)\b/i,
  // Long analytical question (> 10 words)
  // handled programmatically below, not via regex
]

// ── Classifier ────────────────────────────────────────────────────────────────

/**
 * Classifies whether the given user message should be escalated to the LLM.
 *
 * @param message  Raw user message text (verbatim).
 * @returns        EligibilityResult — check `.eligible` before calling the LLM.
 */
export function classifyLLMEligibility(message: string): EligibilityResult {
  const trimmed = message.trim()
  const lower   = trimmed.toLowerCase()
  const wordCount = trimmed.split(/\s+/).filter(Boolean).length

  // ── RULE 1: Greeting / social — always exclude ───────────────────────────
  if (GREETING_RE.test(lower)) {
    return { eligible: false, reason: 'GREETING', localConfidence: 0.99 }
  }

  // ── RULE 5 check (BEFORE rules 2-4): analytical signals override ─────────
  // If the query spans multiple domains or uses analytical language, escalate
  // regardless of single-metric patterns that might also partially match.
  const isAnalytical =
    ANALYTICAL_PATTERNS.some((p) => p.test(lower)) ||
    wordCount > 10 // long questions almost always benefit from synthesis

  if (isAnalytical) {
    return { eligible: true, localConfidence: 0.25 }
  }

  // ── RULE 2: Single-metric direct lookup ───────────────────────────────────
  if (SINGLE_METRIC_PATTERNS.some((p) => p.test(lower))) {
    return { eligible: false, reason: 'DIRECT_SINGLE_METRIC', localConfidence: 0.95 }
  }

  // ── RULE 3: High-confidence structural pattern ───────────────────────────
  if (STRUCTURAL_PATTERNS.some((p) => p.test(lower))) {
    return { eligible: false, reason: 'HIGH_CONFIDENCE_STRUCTURAL', localConfidence: 0.90 }
  }

  // ── RULE 4: Too short or vague ────────────────────────────────────────────
  const isPurelyVague =
    PURELY_VAGUE_WORDS.has(lower) ||
    (wordCount <= 2 && !lower.includes('?'))
  const isTooShort = TOO_VAGUE_RE.test(trimmed) && wordCount <= 3

  if (isPurelyVague || isTooShort) {
    return { eligible: false, reason: 'TOO_SHORT_OR_VAGUE', localConfidence: 0.80 }
  }

  // ── Default: eligible for LLM ─────────────────────────────────────────────
  // The query didn't match any exclusion rule — escalate.
  return { eligible: true, localConfidence: 0.40 }
}
