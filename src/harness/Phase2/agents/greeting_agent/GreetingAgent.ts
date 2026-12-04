import { sarvamModel } from '../../llm/sarvam_llm/SarvamModelProvider';
import { toolRegistry } from '../../registry/ToolRegistry';
import { agentRegistry } from '../../registry/AgentRegistry';
import { identityTool } from '../../tools/IdentityTool';
import { timeAwarenessTool } from '../../tools/TimeAwarenessTool';
import { cutoffTool } from '../../tools/CutoffTool';

export const GREETING_AGENT_ID = 'greeting-agent';

export interface OfflineGreetingResult {
  message: string;
  cutoffAlert: 'none' | 'warning' | 'danger';
  cutoffTimeDisplay: string;
  minutesUntilCutoff: number;
}

/**
 * Deterministic 0-token greeting using Phase 2 tools directly (no LLM call).
 */
export async function runOfflineGreeting(isRepeatedSession = false): Promise<OfflineGreetingResult> {
  const [identity, cutoff] = await Promise.all([
    identityTool.execute!({} as never, {} as never) as Promise<{
      customerName: string;
      cutOffTime: string;
    }>,
    cutoffTool.execute!({} as never, {} as never) as Promise<{
      isPastCutoff: boolean;
      minutesUntilCutoff: number;
      severity: 'SAFE' | 'WARNING' | 'DANGER' | 'EXPIRED';
      display: { cutoffTime: string; cutoffLine: string };
    }>,
  ]);

  const timeRes = (await timeAwarenessTool.execute!(
    { customerName: identity.customerName, isRepeatedSession },
    {} as never,
  )) as { salutationLine: string };

  const cutoffAlert: 'none' | 'warning' | 'danger' =
    cutoff.severity === 'EXPIRED' || cutoff.severity === 'DANGER'
      ? 'danger'
      : cutoff.severity === 'WARNING'
        ? 'warning'
        : 'none';

  const message = cutoff.display.cutoffLine
    ? `${timeRes.salutationLine}\n${cutoff.display.cutoffLine}`
    : timeRes.salutationLine;

  return {
    message,
    cutoffAlert,
    cutoffTimeDisplay: cutoff.display.cutoffTime,
    minutesUntilCutoff: cutoff.minutesUntilCutoff,
  };
}

export function registerGreetingAgent() {
  toolRegistry.register('customerProfileTool', identityTool, {
    domain: 'PROFILE',
    allowedAgentIDs: [GREETING_AGENT_ID],
  });
  toolRegistry.register('timeAwarenessTool', timeAwarenessTool, {
    domain: 'SYSTEM',
    allowedAgentIDs: [GREETING_AGENT_ID],
  });
  toolRegistry.register('cutOffTimeTool', cutoffTool, {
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