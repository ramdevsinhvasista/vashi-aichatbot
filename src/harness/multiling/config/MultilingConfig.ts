import type { SupportedIndicLang } from '../contracts/MultilingTypes';

// Sarvam AI translation endpoint (1-hop HTTPS POST)
export const SARVAM_TRANSLATE_URL = 'https://api.sarvam.ai/translate';

// Circuit-breaker timeout: safely falls back if Sarvam takes longer than 5000ms
export const SARVAM_TIMEOUT_MS = 5000;

// Minimum English lexical confidence required to trigger the 0ms Tier-0 Fast-Path
export const FAST_PATH_CONFIDENCE_THRESHOLD = 0.85;

// Core Indian languages supported by Sarvam's faster `mayura:v1` model
export const MAYURA_CORE_LANGS: ReadonlySet<SupportedIndicLang> = new Set([
    'hi-IN',
    'gu-IN',
    'ta-IN',
    'te-IN',
    'kn-IN',
    'ml-IN',
    'bn-IN',
    'pa-IN',
    'or-IN',
    'mr-IN',
]);

// Selects the optimal Sarvam model for a given language: `mayura:v1` for core 11, `sarvam-translate:v1` for all others
export function getSarvamModelForLang(lang: string): 'mayura:v1' | 'sarvam-translate:v1' {
    return MAYURA_CORE_LANGS.has(lang as SupportedIndicLang) ? 'mayura:v1' : 'sarvam-translate:v1';
}

// Reads the Sarvam API subscription key from Node (process.env) or Vite browser (import.meta.env)
export function getSarvamApiKey(): string {
    const key =
        typeof process !== 'undefined'
            ? (process.env?.SARVAM_API_KEY ?? '')
            : ((import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_SARVAM_API_KEY ?? '');
    if (!key) {
        throw new Error('[MultilingConfig] Missing SARVAM_API_KEY / VITE_SARVAM_API_KEY in environment.');
    }
    return key;
}