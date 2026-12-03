import type { Tool } from '@mastra/core/tools';
export type ToolDomain = 'PROFILE' | 'ORDERS' | 'FINANCE' | 'SYSTEM';

/** Tool<any,any,any,any> with `execute` guaranteed non-optional. */
export type RunnableTool = Omit<Tool<any, any, any, any>, 'execute'> & {
    execute: NonNullable<Tool<any, any, any, any>['execute']>;
};

export interface ToolCatalogEntry {
    tool: Tool<any, any, any, any>;
    domain: ToolDomain;
    allowedAgentIDs: string[];
}

export class ToolRegistry {
    private readonly tools = new Map<string, ToolCatalogEntry>();

    register(
        key: string,
        tool: Tool<any, any, any, any>,
        options: {domain: ToolDomain; allowedAgentIDs: string[]}
    ): void {
        if (this.tools.has(key)) {
            throw new Error(`[Tool Registry] Duplicate Key blocked : "${key}"`);
        }
        this.tools.set(key, {
            tool,
            domain: options.domain,
            allowedAgentIDs: options.allowedAgentIDs,
        });
    }

    getToolsForAgent(agentID: string): Record<string, RunnableTool> {
        const granted: Record<string, RunnableTool> = {};
        for (const [key, entry] of this.tools.entries()) {
            if (entry.allowedAgentIDs.includes('*') || entry.allowedAgentIDs.includes(agentID)) {
                granted[key] = entry.tool as RunnableTool;
            }
        }

        return granted;
    }

    listCatalog() {
        return Array.from(this.tools.entries()).map(([key, entry]) => ({
            key,
            toolId: entry.tool.id,
            domain: entry.domain,
            allowedAgentIds: entry.allowedAgentIDs,
        }));
    }
}

export const toolRegistry = new ToolRegistry();