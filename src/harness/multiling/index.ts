// Public orchestrator
export { MultilingGateway } from './gateway/MultilingGateway';

// Public DTOs and contracts for Step 2 -> Step 3 -> Step 4 & Egress
export type {
    EntityMap,
    MultilingAuthInput,
    MultilingEgressResult,
    MultilingEgressTelemetry,
    MultilingIngressResult,
    MultilingIngressTelemetry,
    ScriptStyle,
    SupportedIndicLang,
    SupportedLang,
} from './contracts/MultilingTypes';