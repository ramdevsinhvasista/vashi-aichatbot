/**
 * @file runLangBridgeTest.ts
 * @description Terminal smoke-test for WorkflowGateway + LanguageBridge.
 *
 * Run:  npx tsx src/harness/Phase2/runLangBridgeTest.ts
 *
 * Tests (no browser, no Mastra agent calls):
 *   1. translationClient  — raw POST /ingress against the Python server
 *   2. LanguageBridge.ingress()  — tier selection + prompt building
 *   3. WorkflowGateway.sendMessage() — full turn (requires mastraServer on :3001)
 */

import 'dotenv/config';
import { ingress, egress } from '../../localization/LanguageBridge';
import { postIngress } from '../../localization/translationClient';

// ── ANSI helpers ──────────────────────────────────────────────────────────────
const G = (s: string) => `\x1b[32m${s}\x1b[0m`   // green
const Y = (s: string) => `\x1b[33m${s}\x1b[0m`   // yellow
const R = (s: string) => `\x1b[31m${s}\x1b[0m`   // red
const B = (s: string) => `\x1b[1m${s}\x1b[0m`    // bold

const GATEWAY_URL = process.env.VITE_MASTRA_API_URL ?? 'http://localhost:3001'

// ── Test cases ────────────────────────────────────────────────────────────────
const CASES = [
  { label: 'English (passthrough)',    input: 'What is the cut-off time?'    },
  { label: 'Gujarati Unicode',         input: 'મારુ બેલેન્સ કેટલું છે?'       },
  { label: 'Gujarati code-mixed',      input: 'મારુ balance કેટલું છે?'        },
  { label: 'Romanized Gujarati',       input: 'Maru balance kettle chhe'     },
]

// ── Test 1: raw translationClient ────────────────────────────────────────────
async function testTranslationClient() {
  console.log(B('\n── Test 1: translationClient.postIngress() ─────────────────'))
  for (const c of CASES) {
    try {
      const p = await postIngress(c.input)
      console.log(G('  PASS'), c.label)
      console.log(`       lang=${p.primary_language}  style=${p.script_style}  conf=${p.confidence}  latency=${p.latency_ms}ms`)
      console.log(`       candidate_english: "${p.candidate_english}"`)
    } catch (err) {
      console.log(R('  FAIL'), c.label, '—', (err as Error).message)
    }
  }
}

// ── Test 2: LanguageBridge.ingress() ─────────────────────────────────────────
async function testLangBridgeIngress() {
  console.log(B('\n── Test 2: LanguageBridge.ingress() (tier selection) ───────'))
  for (const c of CASES) {
    try {
      const profile = await ingress(c.input)
      const tierOk  = profile.tier_used === 'TIER_1_OFFLINE_DIRECT' || profile.tier_used === 'TIER_2_SINGLE_PASS_HYBRID'
      console.log(tierOk ? G('  PASS') : Y('  WARN'), c.label)
      console.log(`       tier=${profile.tier_used}`)
      console.log(`       agentPrompt preview: "${profile.agentPrompt.slice(0, 80)}…"`)
    } catch (err) {
      console.log(R('  FAIL'), c.label, '—', (err as Error).message)
    }
  }
}

// ── Test 3: WorkflowGateway via /api/chat HTTP ────────────────────────────────
async function testGatewayChat() {
  console.log(B('\n── Test 3: WorkflowGateway /api/chat (requires mastraServer) '))
  for (const c of CASES.slice(0, 2)) {       // only 2 to keep it fast
    try {
      const bridgeProfile = await ingress(c.input)
      const res = await fetch(`${GATEWAY_URL}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: bridgeProfile.agentPrompt, agentId: 'supervisorAgent' }),
      })
      const data = (await res.json()) as { answer?: string; error?: string }
      if (data.answer) {
        console.log(G('  PASS'), c.label)
        console.log(`       reply preview: "${data.answer.slice(0, 100)}…"`)
      } else {
        console.log(Y('  WARN'), c.label, '— no answer:', data.error)
      }
    } catch (err) {
      console.log(R('  FAIL'), c.label, '—', (err as Error).message)
    }
  }
}

// ── Run ───────────────────────────────────────────────────────────────────────
async function run() {
  console.log(B('=== LangBridge + WorkflowGateway Smoke Test ===\n'))
  console.log(`  GATEWAY   → ${GATEWAY_URL}`)
  console.log(`  TRANSLATE → ${process.env.TRANSLATION_API_URL ?? 'http://192.168.2.12:8000'}\n`)

  await testTranslationClient()
  await testLangBridgeIngress()
  await testGatewayChat()

  console.log(B('\n── Done ────────────────────────────────────────────────────\n'))
}

run().catch((err) => {
  console.error(R('Fatal:'), err)
  process.exit(1)
})

export async function runMastraWalkthroughWithInput(input: string) {
  try {
        const bridgeProfile = await ingress(input)
        const res = await fetch(`${GATEWAY_URL}/api/chat`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message: bridgeProfile.agentPrompt, agentId: 'supervisorAgent' }),
        })
        const data = (await res.json()) as { answer?: string; error?: string }
        if (data.answer) {
          console.log(G('  PASS'), input)
          console.log(`       reply preview: "${data.answer.slice(0, 100)}…"`)
        } else {
          console.log(Y('  WARN'), input, '— no answer:', data.error)
        }
      } catch (err) {

        console.log(R('  FAIL'), input, '—', (err as Error).message)
      }
    }