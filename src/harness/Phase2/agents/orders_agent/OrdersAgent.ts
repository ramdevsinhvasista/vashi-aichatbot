import { sarvamModel } from '../../llm/sarvam_llm/SarvamModelProvider';
import { toolRegistry } from '../../registry/ToolRegistry';
import { agentRegistry } from '../../registry/AgentRegistry';
import { todayIndentTool, productAuditTool } from '../../tools/IndentTool';
import { monthlySummaryTool } from '../../tools/MonthlySummaryTool';
import { cutoffTool } from '../../tools/CutoffTool';

export const ORDERS_AGENT_ID = 'orders-agent';

export function registerOrdersAgent() {
  toolRegistry.register('todayIndentTool', todayIndentTool, {
    domain: 'ORDERS',
    allowedAgentIDs: [ORDERS_AGENT_ID],
  });
  toolRegistry.register('productAuditTool', productAuditTool, {
    domain: 'ORDERS',
    allowedAgentIDs: [ORDERS_AGENT_ID],
  });
  toolRegistry.register('monthlySummaryTool', monthlySummaryTool, {
    domain: 'ORDERS',
    allowedAgentIDs: [ORDERS_AGENT_ID],
  });
  toolRegistry.register('cutoffTool', cutoffTool, {
    domain: 'ORDERS',
    allowedAgentIDs: [ORDERS_AGENT_ID],
  });

  return agentRegistry.register({
    id: ORDERS_AGENT_ID,
    name: 'OrdersAgent',
    description: "Answers questions about today's indent orders, product search, monthly order summaries, and 11 AM cutoff status.",
    instruction: `You are OrdersAgent for VAShi.
Use the appropriate order tools to fetch live data before answering:
- todayIndentTool for today's order/indent summary
- productAuditTool when searching for a specific product
- monthlySummaryTool for monthly order totals and history
- cutoffTool for 11 AM advance-order cutoff and at-risk items
Present exact figures and product names from the tool output concisely.`,
    model: sarvamModel,
  });
}
