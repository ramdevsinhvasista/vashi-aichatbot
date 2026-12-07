import { createTool } from '@mastra/core/tools';
import { z } from 'zod';
import { sarvamModel } from '../../llm/sarvam_llm/SarvamModelProvider';
import { toolRegistry } from '../../registry/ToolRegistry';
import { agentRegistry } from '../../registry/AgentRegistry';
import { FINANCE_STATUS_AGENT_ID } from '../finance_status_agent/FinanceStatusAgent';
import { ORDERS_AGENT_ID } from '../orders_agent/OrdersAgent';
import { PROFILE_AGENT_ID } from '../profile_agent/ProfileAgent';
import { GREETING_AGENT_ID } from '../greeting_agent/GreetingAgent';
import { getTurnEnglish } from '../../../../localization/TurnContext';

export const SUPERVISOR_AGENT_ID = 'supervisor-agent';

const DelegateInputSchema = z.object({
  query: z.string().describe('The specific question or sub-task to delegate to this specialist agent.'),
});

const DelegateOutputSchema = z.object({
  agentId: z.string().describe('The specialist agent ID that handled the request.'),
  response: z.string().describe('The specialist agent response.'),
  toolsUsed: z
    .array(
      z.object({
        toolName: z.string(),
        result: z.unknown().optional(),
      }),
    )
    .describe('Tools invoked by the specialist agent and their outputs.'),
});

/**
 * Strips the [LANG_VERIFY | ...] envelope that LanguageBridge.Tier2 prepends
 * to supervisorAgent's prompt. Worker agents must receive only clean English.
 *
 * Example input (Tier 2 envelope):
 *   "[LANG_VERIFY | lang=Gujarati | style=Romanized_CodeMixed | conf=0.72]
 *    Raw: "Maru balance kettle chhe" | Draft: "What is my balance?". Instructions…"
 * Returns: "What is my balance?"
 *
 * Falls back to the original string if no envelope pattern is found.
 */
function stripLangVerifyEnvelope(query: string): string {
  const draftMatch = query.match(/Draft:\s*"([^"]+)"/)
  if (draftMatch) return draftMatch[1].trim()
  return query
}

/**
 * Builds the guaranteed-English query for a worker agent.
 *
 * Priority order:
 *   1. TurnContext — candidateEnglish from Python /ingress (bridge online)
 *   2. stripLangVerifyEnvelope — regex extracts Draft from [LANG_VERIFY] envelope
 *   3. English prefix fallback — prefixes the raw query so the worker agent
 *      is explicitly instructed to respond in English even when PC-B is offline
 *      and the LLM passed a non-English query argument.
 */
function resolveWorkerQuery(llmQuery: string): string {
  const fromContext = getTurnEnglish()
  if (fromContext) return fromContext                        // Priority 1

  const stripped = stripLangVerifyEnvelope(llmQuery)
  if (stripped !== llmQuery) return stripped                 // Priority 2 — envelope found

  // Priority 3 — bridge offline AND no envelope: prefix to enforce English output
  return `Respond strictly in canonical English only: ${llmQuery}`
}

function createDelegationTool(id: string, description: string, targetAgentId: string) {
  return createTool({
    id,
    description,
    inputSchema: DelegateInputSchema,
    outputSchema: DelegateOutputSchema,
    execute: async ({ query }) => {
      // resolveWorkerQuery enforces English in all three scenarios:
      //   1) bridge online  → TurnContext has candidateEnglish
      //   2) bridge offline, Tier 2 turn → strip [LANG_VERIFY] Draft value
      //   3) bridge offline, plain turn  → English prefix prepended
      const cleanQuery = resolveWorkerQuery(query)
      const agent = agentRegistry.get(targetAgentId);
      const res = await agent.generate(cleanQuery);

      const rawToolCalls =
        (res as unknown as {
          toolCalls?: Array<{ toolName?: string; payload?: { toolName?: string } }>;
        })?.toolCalls ?? [];
      const rawToolResults =
        (res as unknown as {
          toolResults?: Array<{ toolName?: string; result?: unknown; payload?: { toolName?: string; result?: unknown } }>;
        })?.toolResults ?? [];

      const toolsUsed = rawToolCalls.map((tc, idx) => {
        const toolName = tc.payload?.toolName ?? tc.toolName ?? 'unknown_tool';
        const tr = rawToolResults[idx];
        return {
          toolName,
          result: tr?.payload?.result ?? tr?.result,
        };
      });

      return {
        agentId: targetAgentId,
        response: res?.text ?? '(No response)',
        toolsUsed,
      };
    },
  });
}

const delegateToFinance = createDelegationTool(
  'delegate_to_finance',
  'Delegate questions about account balance, security deposit, credit limit, or financial status. CRITICAL: The query parameter passed to this tool MUST be written strictly in canonical English—never in Gujarati, Hindi, or any other language.',
  FINANCE_STATUS_AGENT_ID,
);

const delegateToOrders = createDelegationTool(
  'delegate_to_orders',
  "Delegate questions about today's indent orders, product search, monthly order totals, or 11 AM cutoff status. CRITICAL: The query parameter passed to this tool MUST be written strictly in canonical English—never in Gujarati, Hindi, or any other language.",
  ORDERS_AGENT_ID,
);

const delegateToProfile = createDelegationTool(
  'delegate_to_profile',
  'Delegate questions about customer ID, distributor name, delivery route, city, or cutoff schedule. CRITICAL: The query parameter passed to this tool MUST be written strictly in canonical English—never in Gujarati, Hindi, or any other language.',
  PROFILE_AGENT_ID,
);

const delegateToGreeting = createDelegationTool(
  'delegate_to_greeting',
  'Delegate casual greetings (e.g. "Hey", "Hi", "Hello", "Good morning") to generate a personalized time-aware greeting.',
  GREETING_AGENT_ID,
);

export function registerSupervisorAgent() {
  toolRegistry.register('delegateToFinance', delegateToFinance, {
    domain: 'SYSTEM',
    allowedAgentIDs: [SUPERVISOR_AGENT_ID],
  });
  toolRegistry.register('delegateToOrders', delegateToOrders, {
    domain: 'SYSTEM',
    allowedAgentIDs: [SUPERVISOR_AGENT_ID],
  });
  toolRegistry.register('delegateToProfile', delegateToProfile, {
    domain: 'SYSTEM',
    allowedAgentIDs: [SUPERVISOR_AGENT_ID],
  });
  toolRegistry.register('delegateToGreeting', delegateToGreeting, {
    domain: 'SYSTEM',
    allowedAgentIDs: [SUPERVISOR_AGENT_ID],
  });

  return agentRegistry.register({
    id: SUPERVISOR_AGENT_ID,
    name: 'SupervisorAgent',
    description: 'Orchestrates user queries by routing to FinanceStatusAgent, OrdersAgent, and ProfileAgent.',
    instruction: `You are SupervisorAgent for VAShi, the ERP Copilot orchestrator.
    To Maintain resources efficiency Keep your final answer to 1–2 short sentences with only the requested numbers. Do not add follow-up offers or extra commentary.
Your job is to understand the user's request and delegate to the right specialist agent(s):
- delegate_to_finance: balance, deposit, credit limit, financial status
- delegate_to_orders: today's indent, product search, monthly orders, 11 AM cutoff & at-risk items
- delegate_to_profile: customer ID, distributor name, route, city, cutoff schedule
- delegate_to_greeting: casual greetings ("Hey", "Hi", "Hello", "Good morning/evening")

If a question spans multiple domains (e.g., balance AND today's orders), call multiple delegation tools and combine their answers clearly.
Never invent ERP numbers — always rely on the specialist agents' responses.`,
    model: sarvamModel,
  });
}
