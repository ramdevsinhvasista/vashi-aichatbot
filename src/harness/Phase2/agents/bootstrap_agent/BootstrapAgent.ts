import { sarvamModel } from "../../llm/sarvam_llm/SarvamModelProvider";
import { cutoffTimeTool } from "../../tools/CheckCutOffTool";
import { toolRegistry } from "../../registry/ToolRegistry";
import { agentRegistry } from "../../registry/AgentRegistry";

export const BOOTSTRAP_AGENT_ID = 'bootstrap-agent';

export function registerBootstrapAgent() {
    toolRegistry.register('checkCutoffTool', cutoffTimeTool, {
        domain:'ORDERS',
        allowedAgentIDs: ['bootstrap-agent']
    });

    agentRegistry.register({
        id: 'bootstrap-agent',
        name: 'BootstrapAgent',
        description: 'Checks 11 AM order cut-offs and urgent indent exposure.',
        instruction: `You are VAShi, a sovereign ERP copilot for distributor 35502.
                    RULE 1: Never guess ERP figures, cut-off times, or order amounts.
                    RULE 2: Always invoke your attached tools first to fetch ground-truth facts before answering.`,
        model: sarvamModel,
    });
}