/**
 * @file PROFILE_LLM_TOOL_SCHEMAS.ts
 * @description OpenAI-compatible function/tool schemas for all 5 read-only ProfileAgent intents.
 *
 * Architectural Role:
 * - Used ONLY by LLM provider implementations to tell the LLM which tools it can call.
 * - Each schema maps 1-to-1 with a ProfileAgent intent so provider code can pass
 *   call.function.name directly to bridge.ask({ intent }) — no translation needed.
 * - Adding a new tool = add one entry here + update the provider's bridge.ask loop.
 *   No other LLM layer file changes.
 *
 * Note: AUDIT_PRODUCT_IN_INDENT is intentionally excluded — product search is handled
 * deterministically by QueryClassifier (Strategy 1) before LLM escalation occurs.
 * The LLM never needs to call it; the supervisor already resolved the product query
 * and would only escalate to ConversationAgent for open-ended questions.
 */

// ── OpenAI-compatible tool schema shape ───────────────────────────────────────

export interface LLMToolSchema {
  type: 'function'
  function: {
    name: string
    description: string
    parameters: {
      type: 'object'
      properties: Record<string, unknown>
      required: string[]
    }
  }
}

// ── Schema definitions ────────────────────────────────────────────────────────

export const PROFILE_LLM_TOOL_SCHEMAS: LLMToolSchema[] = [
  {
    type: 'function',
    function: {
      name: 'GET_CUSTOMER_IDENTITY',
      description:
        'Returns the customer\'s name, ID, route name, and city. ' +
        'Call this when the user asks about their profile, account, or location.',
      parameters: { type: 'object', properties: {}, required: [] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'GET_FINANCIAL_HEALTH',
      description:
        'Returns advance balance, security deposit, outstanding balance (with date), ' +
        "today's order value, net payable after advance, and a sufficiency flag. " +
        'Call this for any question involving money, balance, advance, or payments.',
      parameters: { type: 'object', properties: {}, required: [] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'GET_TODAY_INDENTS',
      description:
        "Returns today's total qty, total amount, item count, and full product list " +
        'with per-product qty, amount, and shift. ' +
        "Call this for today's orders, indent, or delivery questions.",
      parameters: { type: 'object', properties: {}, required: [] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'CHECK_11AM_CUTOFFS',
      description:
        'Identifies BEFORE-11AM advance-order items in today\'s indent, ' +
        'computes at-risk amount, exposure percentage, and whether the cutoff has passed. ' +
        'Call this for any question about the 11AM cutoff, advance orders, or time-sensitive items.',
      parameters: { type: 'object', properties: {}, required: [] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'GET_MONTHLY_SUMMARY',
      description:
        'Returns month-to-date total qty, total amount, product count, and product breakdown. ' +
        'Call this for monthly, MTD, or month-to-date questions.',
      parameters: { type: 'object', properties: {}, required: [] },
    },
  },
]
