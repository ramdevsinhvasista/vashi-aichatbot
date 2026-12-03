import { registerBootstrapAgent } from "./agents/bootstrap_agent/BootstrapAgent";
import { toolRegistry } from "./registry/ToolRegistry";
import { agentRegistry } from "./registry/AgentRegistry";
import { registerGreetingAgent } from "../Phase2/agents/greeting_agent/GreetingAgent";

async function main() {
    registerBootstrapAgent();
    registerGreetingAgent();

    console.log('Tool Catalog:', toolRegistry.listCatalog());
    console.log('Agent Catalog:', agentRegistry.listAgents());

    // Fetch the registered instance from the registry and run
    const agent = agentRegistry.get('greeting-agent');
    const response = await agent.generate('Hey');

    console.log('--- RESPONSE ---');
    console.log('Response:', response.text);
    console.log('Usage:', response.usage);
    // console.log('Steps:', response.steps);
    console.log('Steps:', response.toolResults);
}

main();