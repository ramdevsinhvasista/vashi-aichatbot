/**
 * @file QueryClassifier.ts
 * @description Stateless intent classifier — maps a user message to an agent + intent.
 *
 * Architectural Role:
 * - Owns ALL routing logic so SupervisorAgent has zero domain coupling.
 * - Four classification strategies work in order:
 *
 *   1a. PRODUCT TOKEN MATCHING (data-driven, primary audit strategy)
 *       Tokens are extracted from every registered product name at runtime.
 *       Two guards prevent false matches:
 *         SEMANTIC ANCHOR — every matching subset must contain ≥ 1 non-generic token
 *           (not a unit like "ml"/"kg", not a pure number like "500", not a filler).
 *           Prevents ["500","ml"] from CURD matching a Paneer query.
 *         SYNONYM NORMALISATION — both product tokens and the user message are run
 *           through a synonym map. Handles typos ("panner" → "paneer").
 *       "Do I ordered 500 ml curd"  → ["curd","500"] ✅
 *       "Paneer 500 ml?"            → ["paneer"] on PANNER via synonym ✅
 *
 *   1b. SIZE-BROWSE (bare size expression, no semantic anchor in message)
 *       "Anything with 500 ml?" / "What 5 kg products do I have?" →
 *       routes to AUDIT_PRODUCT_IN_INDENT with searchTerm "500 ml" / "5 kg".
 *       auditProductInIndent handles multi-match natively and lists all matches.
 *
 *   2.  QUESTION-FORM FALLBACK (grammar patterns, unknown products)
 *       "Is mango available?" — not in JSON → audit with best-effort searchTerm.
 *
 *   3.  KEYWORD MATCHING (data-driven, non-audit intents)
 *       Reads keywords[] from each ToolDescriptor. Add keywords to add a tool.
 *
 *   4.  FALLBACK → ConversationAgent for open-ended QA.
 */

import type { InternalAgentBridge } from './AgentBridge'
import type { CustomerProfile } from '../../services/CustomerProfile/CustomerProfileService'
import { UI_AGENT_ID } from '../agents/UIAgent'

// ── ClassifiedRoute ───────────────────────────────────────────────────────────

export interface ClassifiedRoute {
  agentId: string
  intent: string
  payload?: Record<string, unknown>
}

// ── Strategy 0: UI navigation intent patterns ─────────────────────────────────

/**
 * Phrases that mean "switch my view to Today's Orders".
 * Runs before any product/keyword matching — user clearly wants to navigate.
 */
const TODAY_VIEW_RE =
  /\b(show|open|take me to|go to|switch to|see|view)\b.*\b(today'?s?\s*(indent|order|orders|view)|today view|order view|indent view)\b/i

/**
 * Phrases that mean "switch my view to Month to Date".
 */
const MONTH_VIEW_RE =
  /\b(show|open|take me to|go to|switch to|see|view)\b.*\b(month'?s?\s*(view|summary|data)?|monthly\s*(view|summary)?|mtd\s*view|month to date\s*view)\b/i

/**
 * Phrases that mean "go back to the Home screen".
 */
const HOME_VIEW_RE =
  /\b(show|open|take me to|go to|switch to|back to|go home)\b.*\b(home|home\s*view|home\s*screen|dashboard)\b|\bgo\s*home\b/i

const FALLBACK_ROUTE = (conversationAgentId: string): ClassifiedRoute => ({
  agentId: conversationAgentId,
  intent: 'ANSWER_PROFILE_QA',
})

// ── Product token registry ────────────────────────────────────────────────────

/**
 * Generic (non-semantic) tokens that cannot anchor a product match on their own.
 * A matching token subset MUST contain at least one token NOT in this set,
 * otherwise size/unit-only matches like ["500","ml"] fire for any product that
 * happens to share that size — regardless of the product category the user asked for.
 *
 * Also used to strip "noise" words like "order", "before" from HERITAGE names.
 */
const GENERIC_TOKENS = new Set([
  // units
  'ml', 'kg', 'gms', 'gm', 'ltr', 'litre', 'liter', 'ltrs',
  // numbers — any purely-numeric token is treated as generic
  // (checked via regex in isGenericToken, not listed here)
  // filler words found in product names
  'order', 'before', 'of',
])

/** Returns true if a token is generic (unit, number, or filler). */
function isGenericToken(token: string): boolean {
  return GENERIC_TOKENS.has(token) || /^\d+$/.test(token)
}

/**
 * Synonym map — normalises both product-name tokens AND user message tokens
 * before matching. Handles common dairy-industry typos/variants.
 *
 * Key   = what the user might type (or what appears in the JSON as a typo)
 * Value = canonical form used for matching
 *
 * Both sides are lowercased before lookup.
 */
const SYNONYMS: Record<string, string> = {
  // JSON has "panner" — users type "paneer", "panir", "panner"
  panner: 'paneer',
  panir:  'paneer',
  // Possessive noise on brand names ("sid's" → "sids", "sid'd" → "sids")
  "sid's": 'sids',
  "sid'd": 'sids',
}

/** Normalises a single token through the synonym map. */
function normalise(token: string): string {
  return SYNONYMS[token] ?? token
}

/**
 * A generated pattern entry for one product.
 * Holds all meaningful token subsets extracted from the product name.
 */
interface ProductPattern {
  productName: string          // original product name (for display / searchTerm)
  semanticTokens: string[]     // normalised tokens that are NOT generic (category identifiers)
  tokenSets: string[][]        // all meaningful subsets of normalised tokens
}

/**
 * Builds a registry of product token patterns from the live CustomerProfile.
 *
 * HOW:
 *   1. Tokenise each product name: "SID'S CURD 500 ML" → ["sids","curd","500","ml"]
 *   2. Normalise through SYNONYMS: "SID'D PANNER 200 GMS" → ["sids","paneer","200","gms"]
 *   3. Identify semantic tokens (non-generic): ["sids","curd"] or ["sids","paneer"]
 *   4. Generate all subsets of size ≥ 2 (or 1 for single-token products)
 *   5. ONLY keep subsets that contain ≥ 1 semantic token
 *      → ["500","ml"] from CURD is DROPPED — it has no semantic anchor
 *      → ["curd","500"] is KEPT — "curd" is semantic
 *
 * RESULT: "paneer 500 ml" only matches PANNER products (via "paneer" semantic token),
 *         never CURD products (which have no "paneer" token at all).
 */
function buildProductPatterns(profile: CustomerProfile): ProductPattern[] {
  const seen = new Set<string>()
  const patterns: ProductPattern[] = []

  const allProducts = [
    ...profile.customerProductDetails,
    ...profile.monthlyProductDetails,
  ]

  for (const product of allProducts) {
    if (seen.has(product.productName)) continue
    seen.add(product.productName)

    // Tokenise + normalise: lowercase, split on whitespace, apply synonym map
    const tokens = product.productName
      .toLowerCase()
      .split(/\s+/)
      .filter((t) => t.length >= 2)
      .map(normalise)

    if (tokens.length === 0) continue

    // Identify which tokens are semantic (not generic)
    const semanticTokens = tokens.filter((t) => !isGenericToken(t))

    // Generate all non-empty subsets (power set minus empty set)
    const subsets: string[][] = []
    const count = 1 << tokens.length
    for (let mask = 1; mask < count; mask++) {
      const subset: string[] = []
      for (let i = 0; i < tokens.length; i++) {
        if (mask & (1 << i)) subset.push(tokens[i])
      }
      // Rule 2: subset must contain ≥ 1 semantic token (non-generic anchor)
      //         This prevents ["500","ml"] from CURD matching a Paneer query.
      const hasSemanticAnchor = subset.some((t) => !isGenericToken(t))

      // Rule 1 (revised): keep if ≥ 2 tokens, OR if it is a single SEMANTIC token.
      //   Single-semantic subsets like ["curd"] let "Curd?" match without needing "500 ml"
      //   alongside it. Single-generic subsets like ["ml"] are still dropped (Rule 2 blocks them).
      const meetsSize = subset.length >= 2 || tokens.length === 1 || (subset.length === 1 && hasSemanticAnchor)

      if (meetsSize && hasSemanticAnchor) {
        subsets.push(subset)
      }
    }

    patterns.push({ productName: product.productName, semanticTokens, tokenSets: subsets })
  }

  return patterns
}

/**
 * Checks whether a product's normalised tokens all appear in the (normalised) user message.
 * Returns the matched product name and the best-matching token set, or null.
 *
 * The message is also normalised through SYNONYMS so "paneer" matches "panner" in the JSON.
 */
function matchProductInMessage(
  lower: string,
  patterns: ProductPattern[]
): { productName: string; matchedTokens: string[] } | null {
  // Normalise message tokens so user spelling variants map to canonical forms
  const normalisedMessage = lower
    .split(/\s+/)
    .map(normalise)
    .join(' ')

  let bestMatch: { productName: string; matchedTokens: string[]; score: number } | null = null

  for (const pattern of patterns) {
    for (const tokenSet of pattern.tokenSets) {
      // All tokens in the subset must be present in the normalised message
      if (tokenSet.every((token) => normalisedMessage.includes(token))) {
        // Score = number of tokens matched; tiebreak by semantic token count
        const semanticCount = tokenSet.filter((t) => !isGenericToken(t)).length
        const score = tokenSet.length * 10 + semanticCount  // semantic tokens break ties
        if (!bestMatch || score > bestMatch.score) {
          bestMatch = { productName: pattern.productName, matchedTokens: tokenSet, score }
        }
      }
    }
  }

  return bestMatch ? { productName: bestMatch.productName, matchedTokens: bestMatch.matchedTokens } : null
}

// ── Size-browse detection ─────────────────────────────────────────────────────

/**
 * Matches a bare size expression like "500 ml", "200 gms", "5 kg", "10 kg"
 * when NO semantic product token (curd, paneer, heritage…) is present in the message.
 *
 * Purpose: "Anything with 500 ml?" should list ALL 500 ml products in the indent,
 * not fall through to the generic ConversationAgent summary.
 *
 * auditProductInIndent("500 ml") already handles multi-match and formats as a list —
 * so routing here is correct and free.
 */
const SIZE_BROWSE_RE = /\b(\d+)\s*(ml|kg|gms?|gm|ltr|litre|ltrs)\b/i

/**
 * Extracts the size term from the message if it looks like a size-only browse query.
 * Returns null if a semantic product word is also present (then Strategy 1 owns it).
 *
 * Normalises the captured size to "number unit" with exactly one space — handles
 * user input like "500ml" (no space) which would otherwise not match "500 ml" in the JSON.
 */
function extractSizeBrowseTerm(lower: string, patterns: ProductPattern[]): string | null {
  const sizeMatch = SIZE_BROWSE_RE.exec(lower)
  if (!sizeMatch) return null

  // Check if ANY semantic product token also appears in the message.
  // If yes, Strategy 1a (product token matching) should have handled it.
  const hasSemanticWord = patterns.some((p) =>
    p.semanticTokens.some((t) => lower.includes(t))
  )
  if (hasSemanticWord) return null

  // Normalise: always "number unit" with one space so auditProductInIndent
  // splits into ["500","ml"] and both match the product name independently.
  // e.g. "500ml" → "500 ml", "5kg" → "5 kg"
  const number = sizeMatch[1]
  const unit   = sizeMatch[2].toLowerCase()
  return `${number} ${unit}`
}

// ── Fallback: grammar-based question-form detection ───────────────────────────

/**
 * Hard-coded question-form patterns used as a FALLBACK when no product token
 * matched but the message looks like an audit question.
 * These handle open-ended queries like "Is mango available?" where the product
 * is not in the JSON — we still route to audit which will return ❌ not found.
 */
const QUESTION_PATTERNS = [
  /^(is|are|does|do\s+(i|we|you)|did\s+(i|we)|has|have|any|check if|is there)\s/i,
  /(in indent|in order|in today|available\?)/i,
]

/**
 * Fallback search term extractor — used when question-form is detected but
 * no product token match was found.
 * Strips grammatical framing to produce a best-effort search term.
 */
export function extractSearchTerm(message: string): string {
  return message
    .replace(/^(is|are|does|do\s+(i|we|you|you have|we have)|did\s+(i|we)|has|have|any|check if|is there)\s+/i, '')
    .replace(/^(ordered|order|placed|place|have)\s+/i, '')
    .replace(/\s+(ordered|placed|available|in today['s]*\s*(indent|order)?|in indent|in order|there).*$/i, '')
    .replace(/\?.*$/, '')
    .trim()
}

// ── Main classifier ───────────────────────────────────────────────────────────

/**
 * Classifies a user message into an agent + intent route.
 *
 * STRATEGY (in order):
 *
 *   1. PRODUCT TOKEN MATCH — scan all product names from the profile.
 *      If the message contains all tokens from any product's subset,
 *      route to AUDIT_PRODUCT_IN_INDENT with the matched tokens as searchTerm.
 *      This handles ANY phrasing without grammar rules.
 *
 *   2. KEYWORD MATCH — scan tool descriptors from the bridge registry.
 *      Match keywords[] from each tool descriptor against the message.
 *
 *   3. FALLBACK — route to ConversationAgent for open-ended QA.
 *
 * @param message              Raw user message text.
 * @param bridge               Active InternalAgentBridge (for registry access).
 * @param conversationAgentId  Agent ID to use as fallback.
 * @param profile              Optional CustomerProfile for product token matching.
 *                             When provided, enables data-driven audit routing.
 */
export function classify(
  message: string,
  bridge: InternalAgentBridge,
  conversationAgentId: string,
  profile?: CustomerProfile
): ClassifiedRoute {
  const lower = message.toLowerCase()

  // ── Strategy 0: UI navigation — runs before all domain strategies ─────────
  // "show me today's indent" / "open month view" / "go home" → switch tab.
  if (HOME_VIEW_RE.test(lower)) {
    return { agentId: UI_AGENT_ID, intent: 'OPEN_VIEW', payload: { view: 'home' } }
  }
  if (TODAY_VIEW_RE.test(lower)) {
    return { agentId: UI_AGENT_ID, intent: 'OPEN_VIEW', payload: { view: 'orders' } }
  }
  if (MONTH_VIEW_RE.test(lower)) {
    return { agentId: UI_AGENT_ID, intent: 'OPEN_VIEW', payload: { view: 'months' } }
  }

  // ── Strategy 1a: Product token matching (data-driven) ────────────────────
  // No grammar assumptions — works for any phrasing, any word order.
  // Semantic anchor guard ensures ["500","ml"]-only subsets never match.
  let patterns: ProductPattern[] = []
  if (profile) {
    patterns = buildProductPatterns(profile)
    const match = matchProductInMessage(lower, patterns)

    if (match) {
      for (const manifest of bridge.getRegistry()) {
        for (const tool of manifest.tools) {
          if (tool.requiresExtraction && bridge.hasCapability(manifest.agentId, tool.intent)) {
            return {
              agentId: manifest.agentId,
              intent: tool.intent,
              payload: { searchTerm: match.matchedTokens.join(' ') },
            }
          }
        }
      }
    }
  }

  // ── Strategy 1b: Size-browse (bare size, no semantic product word) ────────
  // "Anything with 500 ml?" / "What 5 kg products?" →
  // route to auditor with searchTerm "500 ml"; multi-match listed natively.
  if (profile) {
    const sizeTerm = extractSizeBrowseTerm(lower, patterns)
    if (sizeTerm) {
      for (const manifest of bridge.getRegistry()) {
        for (const tool of manifest.tools) {
          if (tool.requiresExtraction && bridge.hasCapability(manifest.agentId, tool.intent)) {
            return {
              agentId: manifest.agentId,
              intent: tool.intent,
              payload: { searchTerm: sizeTerm },
            }
          }
        }
      }
    }
  }

  // ── Strategy 2: Question-form fallback for unknown products ──────────────
  // e.g. "Is mango available?" — not in JSON but still an audit question
  const isQuestionForm = QUESTION_PATTERNS.some((p) => p.test(lower))
  if (isQuestionForm) {
    for (const manifest of bridge.getRegistry()) {
      for (const tool of manifest.tools) {
        if (
          tool.requiresExtraction &&
          bridge.hasCapability(manifest.agentId, tool.intent)
        ) {
          return {
            agentId: manifest.agentId,
            intent: tool.intent,
            payload: { searchTerm: extractSearchTerm(message) },
          }
        }
      }
    }
  }

  // ── Strategy 3: Keyword matching across all tool descriptors ─────────────
  for (const manifest of bridge.getRegistry()) {
    for (const tool of manifest.tools) {
      if (!tool.keywords?.length) continue
      if (!bridge.hasCapability(manifest.agentId, tool.intent)) continue
      if (tool.keywords.some((kw) => lower.includes(kw))) {
        return { agentId: manifest.agentId, intent: tool.intent }
      }
    }
  }

  // ── Strategy 4: Nothing matched → ConversationAgent ──────────────────────
  return FALLBACK_ROUTE(conversationAgentId)
}
