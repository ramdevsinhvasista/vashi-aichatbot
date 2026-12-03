import { sarvamModel } from '../../llm/sarvam_llm/SarvamModelProvider';
import { toolRegistry } from '../../registry/ToolRegistry';
import { agentRegistry } from '../../registry/AgentRegistry';
import { customerProfileTool } from '../../tools/CustomerInfoTool';
import { timeAwarenessTool } from '../../tools/TimeAwarenessTool';
import { cutoffTimeTool } from '../../tools/CheckCutOffTool';

export const GREETING_AGENT_ID = 'greeting-agent';

export function registerGreetingAgent() {
  toolRegistry.register('customerProfileTool', customerProfileTool, {
    domain: 'PROFILE',
    allowedAgentIDs: [GREETING_AGENT_ID],
  });
  toolRegistry.register('timeAwarenessTool', timeAwarenessTool, {
    domain: 'SYSTEM',
    allowedAgentIDs: [GREETING_AGENT_ID],
  });
  toolRegistry.register('cutOffTimeTool', cutoffTimeTool, {
    domain: 'ORDERS',
    allowedAgentIDs: [GREETING_AGENT_ID],
  });

  return agentRegistry.register({
    id: GREETING_AGENT_ID,
    name: 'GreetingAgent',
    description: 'Synthesizes startup greeting from CustomerProfile, TimeAwareness, and CutOffTime tools.',
    instruction: `You are GreetingAgent for VAShi.
Format the provided tool context into a crisp 2-line startup greeting:
Line 1: Exact salutationLine
Line 2: Exact cutoffLine along with emoji as per the status
Do not add extra commentary, poems, or altered numbers.`,
    model: sarvamModel,
  });
}