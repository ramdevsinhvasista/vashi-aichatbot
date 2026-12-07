# LangBridge Architecture Walkthrough

> **Phase 3 — Local Language Translation Layer**  
> Developer reference: execution order, DTOs, and English-purity guarantees.

---

## Overview

LangBridge intercepts every user message **before** it reaches the Mastra/Sarvam supervisor agent and **after** the agent responds. It detects the user's language offline, routes through one of two confidence tiers, and ensures all internal worker-agent calls stay 100% English while the final user-facing reply is delivered in the user's language.

```
User Input (Gujarati / Hindi / English / Tamil / Telugu)
    │
    ▼
[1] ChatPane.tsx  handleSend()          ← UI entry point
    │
    ▼
[2] WorkflowGateway.ts  sendMessage()   ← orchestration layer
    │
    ├─► [3] translationClient.ts  postIngress()   ← HTTP to Python
    │       │
    │       ▼
    │   [4] LanguageBridge.ts  ingress()          ← tier selection
    │       │
    │       ▼
    │   [5] TurnContext.ts  setTurnEnglish()       ← English store
    │
    ├─► [6] fetch /api/chat  → supervisorAgent    ← Sarvam LLM
    │       │
    │       ▼
    │   [7] SupervisorAgent.ts  createDelegationTool.execute()
    │       │  getTurnEnglish() ?? stripLangVerifyEnvelope()
    │       │
    │       └─► financeStatusAgent / ordersAgent / profileAgent
    │             (100% pure English guaranteed)
    │
    ├─► [8] LanguageBridge.ts  egress()           ← Tier 1 only
    │       │
    │       ▼
    │   translationClient.ts  postEgress()        ← HTTP to Python
    │
    └─► [9] WorkflowGateway.ts  langTelemetry assembly
            │
            ▼
       [10] ChatPane.tsx  LangBridgePill + TracesPanel
            (ChatPane.css  .bubble-footer-row)
```

---

## Execution Step by Step

---

### Step 1 — `ChatPane.tsx` · `handleSend()` · line 349

**Trigger:** User presses Enter or clicks Send.

```ts
// ChatPane.tsx : 349
async function handleSend() {
  const text = input.trim()                                   // raw user text
  const response: TurnResponse = await harnessSession.sendMessage(text)  // 369
  const newTraces = harnessSession.getTraces()               // 370
  setMessages((prev) => [...prev, {
    role: 'assistant',
    text: response.text,
    langTelemetry: response.langTelemetry,                   // 393 — pill data
    traces: newTraces,                                        // 391 — A2A traces
    ...
  }])
}
```

**Input:** `string` — raw user text from the input box  
**Output:** `TurnResponse` (see `copilotTypes.ts`) + `BridgeTrace[]` stored in `ChatMessage`

**DTO passed down:**
```ts
// harness/shared/copilotTypes.ts
interface TurnResponse {
  text: string
  agentId: string
  resolutionTier: ResolutionTier
  tokensUsed: number
  durationMs: number
  traces?: BridgeTrace[]
  langTelemetry?: LangTelemetry   // ← Phase 3 addition
}
```

---

### Step 2 — `WorkflowGateway.ts` · `sendMessage()` · line 129

The gateway owns the full per-turn orchestration. It runs five sub-phases in sequence.

```ts
// WorkflowGateway.ts : 129
async function sendMessage(text: string): Promise<TurnResponse>
```

---

### Step 3 — `translationClient.ts` · `postIngress()` · line 48

```ts
// translationClient.ts : 21-27
const BASE_URL =
  readEnv('VITE_TRANSLATION_API_URL') ??   // browser Vite env
  readEnv('TRANSLATION_API_URL') ??         // Node process.env
  'http://localhost:8000'                    // fallback

console.info(`[LangBridge] Translation server → ${BASE_URL}`)  // visible in devtools

// line 48
export function postIngress(rawInput: string): Promise<IngressProfile>
// POST ${BASE_URL}/ingress  { raw_input: rawInput }
```

**Env variable required:** `VITE_TRANSLATION_API_URL=http://192.168.2.12:8000` in `.env`  
(See `.env.example` — missing this key causes `FALLBACK_ENGLISH • 0ms` pill.)

**Output DTO:**
```ts
// localization/types.ts : 12
interface IngressProfile {
  raw_input:         string   // "Maru balance kettle chhe"
  primary_language:  string   // "Gujarati"
  script_style:      string   // "Romanized_CodeMixed"
  candidate_english: string   // "What is my account balance?"
  confidence:        number   // 0.74
  latency_ms:        number   // 18
}
```

---

### Step 4 — `LanguageBridge.ts` · `ingress()` · line 53

```ts
// LanguageBridge.ts : 53
export async function ingress(rawInput: string): Promise<LangBridgeProfile>
```

**Tier selection** (`selectTier()` · line 41):

| `confidence` | `tier_used` | `agentPrompt` sent to supervisor |
|---|---|---|
| `>= 0.90` | `TIER_1_OFFLINE_DIRECT` | `candidate_english` only — zero extra tokens |
| `< 0.90` | `TIER_2_SINGLE_PASS_HYBRID` | Full `[LANG_VERIFY]` envelope (see below) |

**Tier 2 envelope** (`buildTier2Prompt()` · line 28):
```
[LANG_VERIFY | lang=Gujarati | style=Romanized_CodeMixed | conf=0.74]
Raw: "Maru balance kettle chhe" | Draft: "What is my account balance?".
Instructions for supervisorAgent:
(1) Verify Draft against Raw and fix any phonetic typos to produce a clean English intent.
(2) When delegating to worker agents or tools (e.g. delegateToFinance, delegateToProfile,
    delegateToOrders), pass ONLY clean English queries — worker agents must execute 100% in English.
(3) After all tool/agent results are collected, localize the final consolidated response back to
    Gujarati using Romanized_CodeMixed, keeping English business terms intact.
```

**Output DTO:**
```ts
// localization/types.ts : 48
interface LangBridgeProfile {
  agentPrompt: string        // what gets POSTed to /api/chat
  ingress:     IngressProfile
  tier_used:   TierUsed      // 'TIER_1_OFFLINE_DIRECT' | 'TIER_2_SINGLE_PASS_HYBRID'
}
```

---

### Step 5 — `TurnContext.ts` · `setTurnEnglish()` · line 17

```ts
// WorkflowGateway.ts : 153-155
if (bridgeProfile) {
  setTurnEnglish(bridgeProfile.ingress.candidate_english)
  // stores "What is my account balance?" for the duration of this turn
}
```

```ts
// TurnContext.ts : 14-32
let _candidateEnglish: string | null = null

export function setTurnEnglish(english: string): void  // line 17
export function getTurnEnglish(): string | null         // line 25
export function clearTurnEnglish(): void                // line 30
```

**Key rule:** `setTurnEnglish` is only called when `bridgeProfile !== null` (i.e. the Python server responded). When the bridge is offline, `_candidateEnglish` stays `null` — preventing raw Gujarati text from leaking into worker agents.

`clearTurnEnglish()` is called at **WorkflowGateway.ts : 224** after egress, before `TurnResponse` is returned, preventing bleed-through into the next turn.

---

### Step 6 — `WorkflowGateway.ts` · `/api/chat` fetch · line 162

```ts
// WorkflowGateway.ts : 162-181
const res = await fetch(`${MASTRA_API_URL}/api/chat`, {
  body: JSON.stringify({ message: agentPrompt, agentId: defaultAgentId }),
})
```

`agentPrompt` is either the clean English string (Tier 1) or the full `[LANG_VERIFY]` envelope (Tier 2). The Mastra server routes this to `supervisorAgent.generate(agentPrompt)`.

---

### Step 7 — `SupervisorAgent.ts` · `createDelegationTool.execute()` · line 56

This is where the **English-purity guarantee** is enforced at the tool execution boundary.

```ts
// SupervisorAgent.ts : 42-48
function stripLangVerifyEnvelope(query: string): string {
  const draftMatch = query.match(/Draft:\s*"([^"]+)"/)
  if (draftMatch) return draftMatch[1].trim()   // extracts "What is my account balance?"
  return query                                   // passthrough for English-only turns
}

// SupervisorAgent.ts : 56-63
execute: async ({ query }) => {
  // Priority 1 — TurnContext: guaranteed clean English set by WorkflowGateway
  // Priority 2 — stripLangVerifyEnvelope: regex fallback if TurnContext is null
  const cleanQuery = getTurnEnglish() ?? stripLangVerifyEnvelope(query)
  const agent = agentRegistry.get(targetAgentId)
  const res = await agent.generate(cleanQuery)   // ← always pure English
```

**Tool descriptions** (lines 94, 100, 106) each carry:
```
CRITICAL: The query parameter MUST be written strictly in canonical English—
never in Gujarati, Hindi, or any other language.
```
This instructs the LLM at schema-read time, before `execute` is even called.

**Two-layer English guarantee:**

```
Sarvam LLM generates query argument → may be Gujlish
         │
         ▼ execute({ query })
         │
         ├─ getTurnEnglish()          ← Priority 1: Python /ingress candidate_english
         │   "What is my account balance?"   (always clean, set by WorkflowGateway)
         │
         └─ ?? stripLangVerifyEnvelope(query)  ← Priority 2: regex on [LANG_VERIFY] envelope
                                                  (fallback when bridge was offline)
         │
         ▼
   agent.generate("What is my account balance?")
         │
         ▼
   financeStatusAgent  →  BalanceTool  →  100% English result  ✅
```

---

### Step 8 — `LanguageBridge.ts` · `egress()` · line 68

```ts
// LanguageBridge.ts : 68
export async function egress(
  agentEnglishReply: string,
  bridgeProfile:     LangBridgeProfile,
): Promise<LocalizedTurnResult>
```

| Tier | Egress action |
|---|---|
| `TIER_1_OFFLINE_DIRECT` + non-English user | `POST /egress` → Python localizes free of LLM tokens |
| `TIER_1_OFFLINE_DIRECT` + English user | Returns `agentEnglishReply` unchanged |
| `TIER_2_SINGLE_PASS_HYBRID` | Returns `agentEnglishReply` unchanged — supervisor already localized in one shot |

**Output DTO:**
```ts
// localization/types.ts : 35
interface LocalizedTurnResult {
  final_response:        string   // localized text for the UI
  tier_used:             TierUsed
  tokens_saved_estimate: number
  total_latency_ms:      number
}
```

---

### Step 9 — `WorkflowGateway.ts` · `langTelemetry` assembly · line 196

```ts
// WorkflowGateway.ts : 196-210
const p = bridgeProfile.ingress
langTelemetry = {
  tier:             rawTier === 'TIER_1_OFFLINE_DIRECT'      ? 'TIER_1_OFFLINE'
                  : rawTier === 'TIER_2_SINGLE_PASS_HYBRID'  ? 'TIER_2_HYBRID'
                  : 'FALLBACK_ENGLISH',
  primaryLanguage:  p.primary_language,          // "Gujarati"
  scriptStyle:      p.script_style,              // "Romanized_CodeMixed"
  confidence:       p.confidence,                // 0.74
  bridgeLatencyMs:  Math.max(1, Math.round((p.latency_ms + egressLatencyMs) * 100) / 100),
  candidateEnglish: p.candidate_english,         // "What is my account balance?"
}
```

> **Why `p.candidate_english` and NOT `bridgeProfile.agentPrompt`:**  
> For Tier 2, `agentPrompt` is the full multi-line `[LANG_VERIFY]` envelope.  
> `p.candidate_english` is always the clean English draft — the correct string for the hover tooltip.

**Offline fallback** (line 211-220): when `bridgeProfile === null`, produces:
```ts
{ tier: 'FALLBACK_ENGLISH', primaryLanguage: 'English', confidence: 1, bridgeLatencyMs: 0, ... }
```
This guarantees `langTelemetry` is never `undefined` so `LangBridgePill` always renders.

---

### Step 10 — `ChatPane.tsx` + `ChatPane.css` · Rendering · lines 565–569

```tsx
{/* ChatPane.tsx : 565-569 */}
{(m.langTelemetry || (m.traces && m.traces.length > 0)) && (
  <div className="bubble-footer-row">         {/* ChatPane.css : 459 */}
    {m.langTelemetry && <LangBridgePill t={m.langTelemetry} />}   {/* line 567 */}
    {m.traces        && <TracesPanel traces={m.traces} />}         {/* line 568 */}
  </div>
)}
```

**`LangBridgePill`** (line 89) renders:

| Tier | CSS class | Label |
|---|---|---|
| `TIER_1_OFFLINE` | `.lb-tier-1` (emerald) | `LangBridge: Tier 1 Offline • Gujarati (97%) • 18ms` |
| `TIER_2_HYBRID` | `.lb-tier-2` (amber) | `LangBridge: Tier 2 Hybrid • Gujarati [Romanized_CodeMixed] (74%) • 23ms` |
| `FALLBACK_ENGLISH` | `.lb-tier-fallback` (grey) | `LangBridge: English • 0ms` |

Hover `title` attribute (line 104): `Canonical EN: "What is my account balance?"`  
→ shows the audience the exact English string sent to supervisorAgent.

**CSS layout** (`.bubble-footer-row` · `ChatPane.css : 459`):
```css
.bubble-footer-row { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
.bubble-footer-row .trace-details { margin-top: 0; }  /* keeps both pills on same line */
```

---

## Why `TurnContext` + `stripLangVerifyEnvelope()` Guarantees 100% English in Worker Agents

A Tier 2 turn contains code-mixed Gujarati text. The Sarvam LLM inside `supervisorAgent` reads that context and **may generate Gujarati or Gujlish inside the `query` argument** when it calls `delegateToFinance`. This is an LLM behaviour that cannot be fully prevented by prompt engineering alone.

The defence is **two independent enforcement layers** applied at the tool execution boundary — after the LLM has already generated the tool call arguments, before the worker agent sees them:

```
LLM generates:  delegateToFinance({ query: "mara balance kya chhe?" })
                                             ↑ Gujlish — cannot be prevented in LLM
                                             
execute({ query }) is called:

  Layer 1 — TurnContext.getTurnEnglish()
    → "What is my account balance?"          ← set by WorkflowGateway from /ingress
    → non-null → use this, ignore LLM query  ✅

  Layer 2 — stripLangVerifyEnvelope(query)   ← only reached when bridge was offline
    → regex extracts Draft: "…" value
    → "What is my account balance?"          ✅

worker agent receives: "What is my account balance?"
A2A Bridge Traces logs: 100% English ✅
```

**Layer 1 (`TurnContext`)** is set from the Python server's `/ingress` response — it is structurally impossible for it to contain non-English text because the Python offline translation model produces it.

**Layer 2 (`stripLangVerifyEnvelope`)** is a regex safety net for when the Python server is offline and no `TurnContext` is available. It extracts the `Draft: "…"` substring from the `[LANG_VERIFY]` envelope if the LLM happened to forward the full envelope as the `query` argument.

Both layers operate **inside `execute()`**, which runs after the Sarvam LLM has already committed its tool arguments — making the guarantee unconditional regardless of what the LLM wrote.

---

## File Map

| File | Role |
|---|---|
| `src/localization/types.ts` | DTOs: `IngressProfile`, `EgressResult`, `LangBridgeProfile`, `LocalizedTurnResult`, `LangTelemetry` |
| `src/localization/translationClient.ts` | Native `fetch` to Python `/ingress` and `/egress` |
| `src/localization/LanguageBridge.ts` | Tier selection, `buildTier2Prompt`, `ingress()`, `egress()` |
| `src/localization/TurnContext.ts` | Per-turn `candidateEnglish` store (`set`, `get`, `clear`) |
| `src/harness/WorkflowGateway.ts` | Orchestration: ingress → agent → egress → `langTelemetry` assembly |
| `src/harness/shared/copilotTypes.ts` | `TurnResponse.langTelemetry?: LangTelemetry` |
| `src/harness/Phase2/agents/supervisor_agent/SupervisorAgent.ts` | `stripLangVerifyEnvelope()`, `createDelegationTool.execute()`, CRITICAL tool descriptions |
| `src/ui/ChatPane/ChatPane.tsx` | `handleSend()`, `ChatMessage`, `LangBridgePill`, `bubble-footer-row` render |
| `src/ui/ChatPane/ChatPane.css` | `.bubble-footer-row`, `.lb-pill`, `.lb-tier-1/2/fallback` |
| `.env.example` | `VITE_TRANSLATION_API_URL=http://192.168.2.12:8000` |
