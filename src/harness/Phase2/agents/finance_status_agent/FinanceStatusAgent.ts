import { sarvamModel } from '../../llm/sarvam_llm/SarvamModelProvider';
import { toolRegistry } from '../../registry/ToolRegistry';
import { agentRegistry } from '../../registry/AgentRegistry';
import { financeTool } from '../../tools/FinanceTool';

export const FINANCE_STATUS_AGENT_ID = 'finance-status-agent';

export function registerFinanceStatusAgent() {
  toolRegistry.register('financeTool', financeTool, {
    domain: 'FINANCE',
    allowedAgentIDs: [FINANCE_STATUS_AGENT_ID],
  });

  return agentRegistry.register({
    id: FINANCE_STATUS_AGENT_ID,
    name: 'FinanceStatusAgent',
    description: 'Answers questions about customer balance, deposit, credit limit, and financial status.',
    instruction: `You are FinanceStatusAgent for VAShi.
Always call financeTool to fetch live balance, deposit, and credit data before answering.
Present exact INR figures from the tool output clearly and concisely. Do not invent numbers.`,
    model: sarvamModel,
  });
}
