/**
 * @file TimeAwarenessTool.ts — domain: GREETING
 * @description Builds a time-of-day aware greeting line with an optional "Welcome Back!" check.
 */

import { createTool } from '@mastra/core/tools'
import { z } from 'zod'

// ── Schemas ───────────────────────────────────────────────────────────────────

const InputSchema = z.object({
  customerName: z.string().describe('Display name of the customer or distributor.'),
  isRepeatedSession: z.boolean().describe('True if the user has already logged in earlier today.'),
})

const OutputSchema = z.object({
  salutationLine: z.string().describe('Formatted time-aware greeting line.'),
})

// ── Helpers ───────────────────────────────────────────────────────────────────

type TimeSalutation = 'Good Morning' | 'Good Afternoon' | 'Good Evening' | 'Good Night'

function resolveSalutation(hour: number): TimeSalutation {
  if (hour >= 5 && hour < 12) return 'Good Morning'
  if (hour >= 12 && hour < 16) return 'Good Afternoon'
  if (hour >= 16 && hour < 22) return 'Good Evening'
  return 'Good Night'
}

// ── Tool ─────────────────────────────────────────────────────────────────────

export const timeAwarenessTool = createTool({
  id: 'time_awareness',
  description: 'Builds a time-aware greeting line with a "Welcome Back!" check for repeat sessions.',
  inputSchema: InputSchema,
  outputSchema: OutputSchema,

  execute: async ({ customerName, isRepeatedSession }) => {
    const salutation = resolveSalutation(new Date().getHours())
    const name = customerName.trim() || 'Customer'

    const salutationLine = isRepeatedSession
      ? `${salutation} ${name}, Welcome Back!`
      : `${salutation} ${name}!`

    return { salutationLine }
  },
})
