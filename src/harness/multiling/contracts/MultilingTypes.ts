// Tracks whether the user wrote in native script (e.g. Devanagari, English) or Romanized code-mixing (Hinglish/Gujlish)
export type ScriptStyle = 'native' | 'romanized';

// Strict union of BCP-47 Indian language codes supported by Sarvam AI
export type SupportedIndicLang =
    | 'hi-IN'
    | 'gu-IN'
    | 'ta-IN'
    | 'te-IN'
    | 'kn-IN'
    | 'ml-IN'
    | 'bn-IN'
    | 'pa-IN'
    | 'or-IN'
    | 'mr-IN';


// Any language NmtGateway can detect: English ('en') for Fast-Path, or an Indic language
export type SupportedLang = 'en' | SupportedIndicLang;

// Maps deterministic placeholders (e.g. "{{ENT_1}}") to original ERP tokens (e.g. "INV-904", "₹14,500")
export type EntityMap = Record<string, string>;

/// Step 2 (Verified User) -> Step 3 (MultilingGateway) input contract
export interface MultilingAuthInput {
    rawText: string;    // Raw user query before any normalization
    requestId?: string; // Optional per-turn trace ID for logs
}

// Ingress performance and routing telemetry
export interface MultilingIngressTelemetry {
    ingressLatencyMs: number; // Total time spent in Step 3 ingress
    apiHops: number;          // 0 for Tier-0 Fast-Path, 1 for Sarvam call
    fastPathHit: boolean;     // True when CASE_A (Pure English) bypassed cloud APIs
    fallbackUsed: boolean;    // True when Sarvam timed out/failed and fell back to maskedText
}

// Step 3 (MultilingGateway) -> Step 4 (Input GuardRails) output contract
export interface MultilingIngressResult {
    canonicalEnglish: string;                    // Normalized English text with {{ENT_n}} placeholders intact
    detectedLang: SupportedLang;                 // Detected language used later for Egress mirroring
    scriptStyle: ScriptStyle;                    // 'native' vs 'romanized' used later for Egress output_script
    entityMap: EntityMap;                        // Locked ERP tokens to restore on Egress
    ingressTelemetry: MultilingIngressTelemetry; // Observability metrics for this ingress turn
}

// Egress performance telemetry
export interface MultilingEgressTelemetry {
    egressLatencyMs: number;     // Total time spent in Step 3 egress
    egressApiHops: number;       // 0 for English pass-through, 1 for Sarvam localization
    egressFallbackUsed: boolean; // True when Sarvam egress failed and raw English was returned
}

// Step 3 (MultilingGateway) -> Final Delivery output contract
export interface MultilingEgressResult {
    localizedText: string;                     // Final user-facing text with all {{ENT_n}} tokens restored
    egressTelemetry: MultilingEgressTelemetry; // Observability metrics for this egress turn
}