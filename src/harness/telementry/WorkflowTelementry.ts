import type { BridgeTrace } from '../shared/copilotTypes';
import type { LangTelemetry } from '../../localization/types';
import type { MultilingEgressResult, MultilingIngressResult } from '../multiling';

const langDisplay = new Intl.DisplayNames(['en'], { type: 'language' });

export interface RawChatApiResponse {
    answer?: string;
    error?: string;
    usage?: { prompt?: number; completion?: number; total?: number };
    toolCalls?: Array<{ toolName: string; args?: unknown }>;
    toolResults?: Array<{ toolName: string; result?: unknown }>;
}

// Maps Mastra /api/chat toolCalls & toolResults into UI BridgeTrace[]
export function mapToolTraces(data: RawChatApiResponse, agentId: string, durationMs: number): BridgeTrace[] {
    const calls = data.toolCalls ?? [];
    const results = data.toolResults ?? [];

    return calls.map((call, idx) => ({
        from: agentId,
        to: call.toolName,
        intent: call.toolName,
        durationMs: Math.round(durationMs / Math.max(1, calls.length)),
        status: 'ok',
        result: results[idx]?.result,
    }));
}

// Maps MultilingGateway ingress + egress telemetry into UI LangTelemetry
export function mapLangTelemetry(
    ingress: MultilingIngressResult,
    egress?: MultilingEgressResult
): LangTelemetry {
    const inTel = ingress.ingressTelemetry;
    const outTel = egress?.egressTelemetry;
    const baseCode = ingress.detectedLang.split('-')[0]; // e.g. 'gu-IN' -> 'gu'

    return {
        tier: inTel.fastPathHit ? 'TIER_1_OFFLINE' : inTel.fallbackUsed ? 'FALLBACK_ENGLISH' : 'TIER_2_HYBRID',
        primaryLanguage: langDisplay.of(baseCode) ?? ingress.detectedLang,
        scriptStyle: ingress.scriptStyle === 'romanized' ? 'Romanized_CodeMixed' : 'Native_Unicode',
        confidence: inTel.fallbackUsed ? 0 : 1,
        bridgeLatencyMs: inTel.ingressLatencyMs + (outTel?.egressLatencyMs ?? 0),
        candidateEnglish: ingress.canonicalEnglish,
    };
}