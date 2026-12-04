import { Mastra } from '@mastra/core/mastra';
import { InMemoryStore } from '@mastra/core/storage';
import {
  BOOTSTRAP_AGENT_ID,
  registerBootstrapAgent,
} from '../harness/Phase2/agents/bootstrap_agent/BootstrapAgent';
import {
  GREETING_AGENT_ID,
  registerGreetingAgent,
} from '../harness/Phase2/agents/greeting_agent/GreetingAgent';
import { agentRegistry } from '../harness/Phase2/registry/AgentRegistry';

registerBootstrapAgent();
registerGreetingAgent();

export const mastra = new Mastra({
  storage: new InMemoryStore(),
  agents: {
    bootstrapAgent: agentRegistry.get(BOOTSTRAP_AGENT_ID),
    greetingAgent: agentRegistry.get(GREETING_AGENT_ID),
  },
});