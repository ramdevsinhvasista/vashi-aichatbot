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
import {
  FINANCE_STATUS_AGENT_ID,
  registerFinanceStatusAgent,
} from '../harness/Phase2/agents/finance_status_agent/FinanceStatusAgent';
import {
  ORDERS_AGENT_ID,
  registerOrdersAgent,
} from '../harness/Phase2/agents/orders_agent/OrdersAgent';
import {
  PROFILE_AGENT_ID,
  registerProfileAgent,
} from '../harness/Phase2/agents/profile_agent/ProfileAgent';
import {
  SUPERVISOR_AGENT_ID,
  registerSupervisorAgent,
} from '../harness/Phase2/agents/supervisor_agent/SupervisorAgent';
import { agentRegistry } from '../harness/Phase2/registry/AgentRegistry';

registerBootstrapAgent();
registerGreetingAgent();
registerFinanceStatusAgent();
registerOrdersAgent();
registerProfileAgent();
registerSupervisorAgent();

export const mastra = new Mastra({
  storage: new InMemoryStore(),
  agents: {
    bootstrapAgent: agentRegistry.get(BOOTSTRAP_AGENT_ID),
    greetingAgent: agentRegistry.get(GREETING_AGENT_ID),
    financeStatusAgent: agentRegistry.get(FINANCE_STATUS_AGENT_ID),
    ordersAgent: agentRegistry.get(ORDERS_AGENT_ID),
    profileAgent: agentRegistry.get(PROFILE_AGENT_ID),
    supervisorAgent: agentRegistry.get(SUPERVISOR_AGENT_ID),
  },
});