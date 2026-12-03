import {Agent} from '@mastra/core/agent';
import { toolRegistry } from './ToolRegistry';

type MastraModel = ConstructorParameters<typeof Agent>[0]['model'];

export interface AgentSpec {
    id: string;
    name: string;
    description: string;
    instruction: string;
    model: MastraModel;
}

export class AgentRegistry {
    private readonly agents = new Map<string, {agent: Agent, description: string}>();

    register(spec: AgentSpec): Agent {
        if (this.agents.has(spec.id)) {
            throw new Error(`[AgentRegistry] Duplicate agent blocked: "${spec.id}"`);
        }

        // Automatically bind ONLY the tools authorized for this agent ID
        const authorizedTools = toolRegistry.getToolsForAgent(spec.id);

        const agent = new Agent({
            id: spec.id,
            name: spec.name,
            instructions: spec.instruction,
            model: spec.model,
            tools: authorizedTools
        });

        this.agents.set(spec.id, {agent, description: spec.description});

        return agent;
    }

    get(agentID: string): Agent {
        const record = this.agents.get(agentID);

        if (!record) {
            throw new Error(`[AgentRegistry] Unknown agent: "${agentID}"`);
        }

        return record.agent;
    }

    listAgents() {
        return Array.from(this.agents.entries()).map(([id, record]) => ({
            id,
            name: record.agent.name,
            desciption: record.description,
            boundTools: Object.keys(toolRegistry.getToolsForAgent(id)),
        }));
    }
}

export const agentRegistry = new AgentRegistry();