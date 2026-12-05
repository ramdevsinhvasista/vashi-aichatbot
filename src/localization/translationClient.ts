/**
 * @file translationClient.ts — domain: LOCALIZATION
 * @description Raw HTTP client for the Python translation server.
 *
 * Reads VITE_TRANSLATION_API_URL (Vite) or TRANSLATION_API_URL (Node).
 * Exposes two functions: postIngress() and postEgress().
 * No external dependencies — uses native fetch only.
 */

import type { IngressProfile, EgressResult } from './types';

// ── Env helper (mirrors SarvamModelProvider pattern) ──────────────────────────

function readEnv(key: string): string | undefined {
  const viteEnv = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
  if (viteEnv?.[key] !== undefined) return viteEnv[key];
  const nodeEnv = (globalThis as unknown as { process?: { env?: Record<string, string | undefined> } }).process?.env;
  return nodeEnv?.[key];
}

// ── Base URL resolution ───────────────────────────────────────────────────────
//
// In the BROWSER: use the Vite dev-server proxy path /api/langbridge.
//   This avoids direct LAN fetch and all CORS issues — the browser talks to
//   localhost:5173/api/langbridge/* and Vite proxies it to 192.168.2.12:8000/*.
//
// In NODE (mastraServer running tsx): use the direct LAN IP from env or fallback.
//   The Node process is on the same LAN so no CORS applies.

const isBrowser = typeof window !== 'undefined'

const BASE_URL = isBrowser
  ? '/api/langbridge'
  : (readEnv('TRANSLATION_API_URL') ?? readEnv('VITE_TRANSLATION_API_URL') ?? 'http://192.168.2.12:8000')

// Log the resolved URL once at module load so it appears in devtools/console.
console.info(`[LangBridge] Translation server → ${BASE_URL} (${isBrowser ? 'browser proxy' : 'node direct'})`);

// ── HTTP helpers ──────────────────────────────────────────────────────────────

async function postJSON<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${BASE_URL}${path}`, {
    method:  'POST',
    headers: { 'Content-Type': 'application/json' },
    body:    JSON.stringify(body),
  });
  if (!res.ok) {
    const msg = `[LangBridge] ${path} → HTTP ${res.status} from ${BASE_URL}`
    console.warn(msg)
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

// ── Public API ────────────────────────────────────────────────────────────────

/** Sends raw user input to /ingress; returns IngressProfile. */
export function postIngress(rawInput: string): Promise<IngressProfile> {
  // Python server field: "text" (not "raw_input")
  return postJSON<IngressProfile>('/ingress', { text: rawInput });
}

/** Sends English agent reply to /egress; returns localized EgressResult. */
export async function postEgress(
  englishReply: string,
  profile:      IngressProfile,
): Promise<EgressResult> {
  // Python server fields: "english_text", "target_language" (not "english_reply", "primary_language")
  // Response field: "localized_text" (not "localized_response")
  const raw = await postJSON<{ localized_text: string; latency_ms: number }>('/egress', {
    english_text:    englishReply,
    target_language: profile.primary_language,
    script_style:    profile.script_style,
  });
  return {
    localized_response: raw.localized_text,
    latency_ms:         raw.latency_ms,
  };
}
