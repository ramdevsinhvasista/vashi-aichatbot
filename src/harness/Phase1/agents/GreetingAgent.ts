import { sarvamModel } from '../../Phase2/llm/sarvam_llm/SarvamModelProvider';
import { toolRegistry } from '../../Phase2/registry/ToolRegistry';
import { agentRegistry } from '../../Phase2/registry/AgentRegistry';
import { customerProfileTool } from '../../Phase2/tools/CustomerInfoTool';
import { timeAwarenessTool } from '../../Phase2/tools/TimeAwarenessTool';
import { cutoffTimeTool } from '../../Phase2/tools/CheckCutOffTool';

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
Line 2: Exact cutoffLine
Do not add extra commentary, poems, or altered numbers.`,
    model: sarvamModel,
  });
}

/**
 * Deterministic 3-tool pipeline -> Single LLM synthesis pass.
 * - API is called ONCE (CustomerProfileTool).
 * - TimeAwarenessTool & CutOffTimeTool read that exact response.
 * - Sarvam AI runs ONCE to render the final greeting.
 */
export async function runGreetingTurn() {
  const authorizedTools = toolRegistry.getToolsForAgent(GREETING_AGENT_ID);

  // 1. Fetch profile ONCE
  const profile = await authorizedTools.customerProfileTool.execute({});

  // 2. Feed fetched profile fields into the other 2 tools in parallel (0 API calls)
  const [timeResult, cutoffResult] = await Promise.all([
    authorizedTools.timeAwarenessTool.execute({ customerName: profile.customerName }),
    authorizedTools.cutOffTimeTool.execute({ cutOffTime: profile.cutOffTime }),
  ]);

  // 3. Single LLM pass with aligned tool outputs
  const agent = agentRegistry.get(GREETING_AGENT_ID);
  const response = await agent.generate(
    `Render the startup greeting using these verified tool outputs:\n` +
      `- salutationLine: "${timeResult.salutationLine}"\n` +
      `- cutoffLine: "${cutoffResult.cutoffLine}"`
  );

  return {
    text: response.text,
    agentId: GREETING_AGENT_ID,
    resolutionTier: 'AI_ESCALATED' as const,
    tokensUsed: response.usage?.totalTokens ?? 0,
  };
}