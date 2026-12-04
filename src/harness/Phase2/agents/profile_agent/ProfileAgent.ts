import { sarvamModel } from '../../llm/sarvam_llm/SarvamModelProvider';
import { toolRegistry } from '../../registry/ToolRegistry';
import { agentRegistry } from '../../registry/AgentRegistry';
import { identityTool } from '../../tools/IdentityTool';

export const PROFILE_AGENT_ID = 'profile-agent';

export function registerProfileAgent() {
  toolRegistry.register('identityTool', identityTool, {
    domain: 'PROFILE',
    allowedAgentIDs: [PROFILE_AGENT_ID],
  });

  return agentRegistry.register({
    id: PROFILE_AGENT_ID,
    name: 'ProfileAgent',
    description: 'Answers questions about the customer profile, distributor identity, route, city, and cutoff schedule.',
    instruction: `You are ProfileAgent for VAShi.
Always call identityTool to fetch the live customer profile before answering.
Present customerId, customerName, routeName, city, and cutOffTime accurately and concisely.`,
    model: sarvamModel,
  });
}
