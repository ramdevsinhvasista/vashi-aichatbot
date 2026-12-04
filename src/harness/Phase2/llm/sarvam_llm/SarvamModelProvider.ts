import { createOpenAICompatible } from '@ai-sdk/openai-compatible';

/**
 * Reads an environment variable safely in both Vite (browser) and Node.js (tsx CLI).
 */
function readEnv(key: string): string | undefined {
  const viteEnv = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
  if (viteEnv && viteEnv[key] !== undefined) {
    return viteEnv[key];
  }
  const nodeEnv = (globalThis as unknown as { process?: { env?: Record<string, string | undefined> } }).process?.env;
  return nodeEnv?.[key];
}

// Configure the OpenAI-compatible provider adapter for Sarvam AI V2
const sarvam = createOpenAICompatible({
  name: 'sarvam',
  baseURL: readEnv('VITE_SARVAM_ENDPOINT') ?? '',
  apiKey: readEnv('VITE_SARVAM_API_KEY') ?? readEnv('SARVAM_API_KEY') ?? '',
});

export const sarvamModel = sarvam.chatModel(readEnv('VITE_SARVAM_MODEL') ?? '');
