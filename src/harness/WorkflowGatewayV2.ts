import {
    mapLangTelemetry,
    mapToolTraces,
    type RawChatApiResponse,
} from './telementry/WorkflowTelementry';

import type { CustomerProfile } from './services/CustomerProfile/CustomerProfileService';
import type { BridgeTrace, TurnResponse } from './shared/copilotTypes';
import type { CopilotSession } from './WorkflowGateway';
import { MultilingGateway } from './multiling';

export type { CopilotSession };

export type RouteTarget = 'nmt_then_agent' | 'direct_agent';
export type DeliveryTarget = 'nmt_then_ui' | 'direct_ui';

export interface RouteDecision {
    target: RouteTarget;
    agentId: string;
}

export interface DeliveryDecision {
    target: DeliveryTarget;
    payload: TurnResponse;
}

const MASTRA_API_URL =
    ((import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_MASTRA_API_URL) ??
    'http://localhost:3001';

const multiling = new MultilingGateway();

// Pure router: inspects raw user text and decides where to route it
export function decodeRoute(rawText: string, defaultAgentId = 'supervisorAgent'): RouteDecision {
    const hasNonAscii = /[^\x00-\x7F]/.test(rawText);
    return {
        target: hasNonAscii ? 'nmt_then_agent' : 'direct_agent',
        agentId: defaultAgentId,
    };
}

// Pure router: inspects agent reply + detected language and decides how to deliver it
export function decideDelivery(response: TurnResponse, detectedLang: string): DeliveryDecision {
    return {
        target: detectedLang === 'en' ? 'direct_ui' : 'nmt_then_ui',
        payload: response,
    };
}

// Orchestrates one full turn: Ingress -> Main LLM -> Egress
export async function executeTurnV2(
    rawText: string,
    callAgent: (prompt: string, agentId: string) => Promise<TurnResponse>,
    defaultAgentId = 'supervisorAgent'
): Promise<DeliveryDecision> {
    const route = decodeRoute(rawText, defaultAgentId);

    // 1. Ingress: normalize to Canonical English (Fast-Path vs 1-Hop Sarvam)
    const ingress = await multiling.ingress({ rawText });

    // 2. Main LLM: always receives clean Canonical English
    const agentResponse = await callAgent(ingress.canonicalEnglish, route.agentId);

    // 3. Egress: localize back to user's language/script if non-English, and restore entities
    const delivery = decideDelivery(agentResponse, ingress.detectedLang);
    let egressResult;
    if (delivery.target === 'nmt_then_ui') {
        egressResult = await multiling.egress(agentResponse.text, ingress);
        delivery.payload = { ...agentResponse, text: egressResult.localizedText };
    }

    delivery.payload = {
        ...delivery.payload,
        langTelemetry: mapLangTelemetry(ingress, egressResult),
    };

    return delivery;
}

// Drop-in replacement for WorkflowGateway.ts's initializeCopilotWorkflow
export async function initializeCopilotWorkflow(_profile: CustomerProfile): Promise<CopilotSession> {
    let lastTraces: BridgeTrace[] = [];

    let initialGreeting = {
        message: 'Hello! V2 Copilot is ready.',
        cutoffAlert: 'none' as 'none' | 'warning' | 'danger',
        cutoffTimeDisplay: '11:00 AM',
        minutesUntilCutoff: 0,
    };
    try {
        const res = await fetch(`${MASTRA_API_URL}/api/greeting`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({}),
        });
        const data = (await res.json()) as Partial<typeof initialGreeting>;
        if (data.message) initialGreeting.message = data.message;
        if (data.cutoffAlert) initialGreeting.cutoffAlert = data.cutoffAlert;
        if (data.cutoffTimeDisplay) initialGreeting.cutoffTimeDisplay = data.cutoffTimeDisplay;
        if (typeof data.minutesUntilCutoff === 'number') initialGreeting.minutesUntilCutoff = data.minutesUntilCutoff;
    } catch {
        // Keep default offline greeting if server is unreachable
    }

    const sendMessage = async (text: string) => {
        const delivery = await executeTurnV2(text, async (prompt, agentId) => {
            const start = performance.now();
            const res = await fetch(`${MASTRA_API_URL}/api/chat`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ message: prompt, agentId }),
            });
            const data = (await res.json()) as RawChatApiResponse;
            const durationMs = Math.round(performance.now() - start);
            return {
                text: data.answer ?? data.error ?? '(No response)',
                agentId,
                resolutionTier: 'LLM_SYNTHESIS',
                tokensUsed: data.usage?.total ?? 0,
                durationMs,
                traces: mapToolTraces(data, agentId, durationMs),
            };
        });
        lastTraces = delivery.payload.traces ?? [];
        return delivery.payload;
    };

    return {
        initialGreeting,
        sendMessage,
        reviewLastAnswer: async (originalQuery: string) => {
            return sendMessage(`${originalQuery} (Please provide a detailed breakdown)`);
        },
        getTurns: () => [],
        getTraces: () => lastTraces,
        getRegistry: () => [],
    };
}