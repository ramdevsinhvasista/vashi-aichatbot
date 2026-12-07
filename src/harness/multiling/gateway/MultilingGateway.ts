import type {
    MultilingAuthInput,
    MultilingEgressResult,
    MultilingIngressResult,
    SupportedIndicLang,
} from '../contracts/MultilingTypes';
import { maskEntities, unmaskEntities } from '../core/EntityMasker';
import { classifyScriptAndFastPath } from '../core/ScriptAndFastPath';
import { SarvamMultilingClient } from '../providers/SarvamMultilingClient';

export class MultilingGateway {
    private readonly sarvamClient: SarvamMultilingClient;

    constructor(sarvamClient = new SarvamMultilingClient()) {
        this.sarvamClient = sarvamClient;
    }
    // Step 2 -> Step 4: Masks entities, classifies script, and normalizes to Canonical English
    async ingress(authInput: MultilingAuthInput): Promise<MultilingIngressResult> {
        const start = performance.now();

        // Node 3.1: Lock ERP tokens (INV-904, ₹14,500, etc.) before any network call
        const { maskedText, entityMap } = maskEntities(authInput.rawText);

        // Node 3.2: <1ms local script & fast-path classification
        const classification = classifyScriptAndFastPath(maskedText);
        console.log('[Multiling][Detect]', classification);

        // Node 3.3A: Tier-0 Fast-Path Bypass (0ms, ₹0) for Pure English
        if (classification.route === 'CASE_A') {
            console.log('[Multiling][CASE_A] Fast-Path bypass (0ms, 0 hops)');
            return {
                canonicalEnglish: maskedText,
                detectedLang: 'en',
                scriptStyle: 'native',
                entityMap,
                ingressTelemetry: {
                    ingressLatencyMs: Math.round(performance.now() - start),
                    apiHops: 0,
                    fastPathHit: true,
                    fallbackUsed: false,
                },
            };
        }

        // Node 3.3B: Consolidated 1-Hop Sarvam Call with circuit-breaker fallback
        console.log('[Multiling][CASE_B] Redirecting to Sarvam Ingress...', { maskedText });
        try {
            const { translatedText, detectedLang } = await this.sarvamClient.translateToEnglish(maskedText);
            console.log('[Multiling][Sarvam][Ingress OK]', { detectedLang, translatedText });
            return {
                canonicalEnglish: translatedText,
                detectedLang,
                scriptStyle: detectedLang === 'en' ? 'native' : classification.scriptStyle,
                entityMap,
                ingressTelemetry: {
                    ingressLatencyMs: Math.round(performance.now() - start),
                    apiHops: 1,
                    fastPathHit: false,
                    fallbackUsed: false,
                },
            };
        } catch (err) {
            console.error('[Multiling][Sarvam][Ingress FAIL]', err);
            // Safe fallback: unmask entities so Step 4/6 receives real ERP values
            return {
                canonicalEnglish: unmaskEntities(maskedText, entityMap),
                detectedLang: 'en',
                scriptStyle: classification.scriptStyle,
                entityMap,
                ingressTelemetry: {
                    ingressLatencyMs: Math.round(performance.now() - start),
                    apiHops: 1,
                    fastPathHit: false,
                    fallbackUsed: true,
                },
            };
        }
    }

    // Step 6 / Step 4 Block -> Final Delivery: Localizes English reply (if non-English) and restores entities
    async egress(englishReply: string, turnContext: MultilingIngressResult): Promise<MultilingEgressResult> {
        const start = performance.now();

        // Node 3.5 & 3.6A: English Direct Pass-Through (<1ms, ₹0)
        if (turnContext.detectedLang === 'en') {
            return {
                localizedText: unmaskEntities(englishReply, turnContext.entityMap),
                egressTelemetry: {
                    egressLatencyMs: Math.round(performance.now() - start),
                    egressApiHops: 0,
                    egressFallbackUsed: false,
                },
            };
        }

        // Node 3.6B: Sarvam Script-Mirrored Egress + Node 3.7: Entity Unmasker
        try {
            const localized = await this.sarvamClient.localizeFromEnglish(
                englishReply,
                turnContext.detectedLang as SupportedIndicLang,
                turnContext.scriptStyle
            );
            return {
                localizedText: unmaskEntities(localized, turnContext.entityMap),
                egressTelemetry: {
                    egressLatencyMs: Math.round(performance.now() - start),
                    egressApiHops: 1,
                    egressFallbackUsed: false,
                },
            };
        } catch (err) {
            console.error('[Multiling][Sarvam][Egress FAIL]', err);
            // Safe fallback: restore entities on the raw English reply
            return {
                localizedText: unmaskEntities(englishReply, turnContext.entityMap),
                egressTelemetry: {
                    egressLatencyMs: Math.round(performance.now() - start),
                    egressApiHops: 1,
                    egressFallbackUsed: true,
                },
            };
        }
    }
}