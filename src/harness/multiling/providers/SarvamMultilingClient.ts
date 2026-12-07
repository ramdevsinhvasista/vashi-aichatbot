import {
    SARVAM_TIMEOUT_MS,
    SARVAM_TRANSLATE_URL,
    getSarvamApiKey,
    getSarvamModelForLang,
} from '../config/MultilingConfig';
import type { ScriptStyle, SupportedIndicLang, SupportedLang } from '../contracts/MultilingTypes';

interface SarvamTranslateResponse {
    translated_text?: string;
    source_language_code?: string;
}

export class SarvamMultilingClient {
    // Node 3.3B: 1-Hop Ingress call (auto-detect source language -> Canonical English)
    async translateToEnglish(
        maskedText: string
    ): Promise<{ translatedText: string; detectedLang: SupportedLang }> {
        const data = await this.postTranslate({
            input: maskedText,
            source_language_code: 'auto',
            target_language_code: 'en-IN',
            model: 'mayura:v1', // Core 11 Indic languages + auto-LID
        });

        const rawLang = data.source_language_code;
        const detectedLang: SupportedLang =
            !rawLang || rawLang === 'en-IN' ? 'en' : (rawLang as SupportedLang);
        return {
            translatedText: data.translated_text ?? maskedText,
            detectedLang,
        };
    }

    // Node 3.6B: 1-Hop Egress call (English -> User's language + mirrored script)
    async localizeFromEnglish(
        maskedEnglish: string,
        targetLang: SupportedIndicLang,
        scriptStyle: ScriptStyle
    ): Promise<string> {
        const data = await this.postTranslate({
            input: maskedEnglish,
            source_language_code: 'en-IN',
            target_language_code: targetLang,
            model: getSarvamModelForLang(targetLang),
            output_script: scriptStyle === 'romanized' ? 'roman' : 'fully-native',
            mode: 'modern-colloquial',
        });

        return data.translated_text ?? maskedEnglish;
    }

    // Shared stateless fetch helper with 2500ms AbortController circuit breaker
    private async postTranslate(payload: Record<string, string>): Promise<SarvamTranslateResponse> {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), SARVAM_TIMEOUT_MS);

        try {
            const response = await fetch(SARVAM_TRANSLATE_URL, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'api-subscription-key': getSarvamApiKey(),
                },
                body: JSON.stringify(payload),
                signal: controller.signal,
            });

            if (!response.ok) {
                throw new Error(`Sarvam HTTP ${response.status}`);
            }

            return (await response.json()) as SarvamTranslateResponse;
        } finally {
            clearTimeout(timer); // Always clear timer so no dangling handles remain
        }
    }
}