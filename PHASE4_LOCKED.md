# Phase 4 — Locked State
**Locked:** 2 Dec 2026, 18:16 IST  
**Build:** `npx tsc -b --noEmit` → 0 errors · `npm run build` → 58 modules, 288.92 kB, 93 ms

---

## Features Delivered

### 1. JSON-Driven Cutoff Time
- `"cutOffTime": "11:00 pm"` added inside `customerDetailsMap` in `CustomerProfileResponse.json`
- `parseCutoffTime()` in `CustomerProfileTool.ts` — single source of truth; parses `"HH:MM am/pm"` or 24h; falls back to `11:00`
- `CutoffCheckDTO` enriched: `minutesUntilCutoff`, `cutoffHour`, `cutoffMinute`, `display.cutoffTime` (12-hour formatted, e.g. `"11:00 PM"`)
- `CustomerProfile` model carries `cutOffTime: string`; threaded through `CustomerProfileService.ts` parser

### 2. Greeting — Green/Red Accent (on refresh ≤1hr / post-cutoff)
- `GreetingAgent` parallel-fetches `CHECK_11AM_CUTOFFS` via `bridge.ask` alongside identity
- Appends cutoff line to greeting message:
  - `minutesUntilCutoff ≤ 60` → `🟢 … cutoff in X min` → `cutoffAlert: 'warning'`
  - `isPastCutoff` → `⚠️ … cutoff passed X min ago` → `cutoffAlert: 'danger'`
- `GreetingResult` carries `cutoffAlert: CutoffAlertLevel` and `cutoffTimeDisplay: string`
- `ChatPane` applies `.chat-bubble-cutoff-warning` (green left border) or `.chat-bubble-cutoff-danger` (red left border)

### 3. 10-Minute Proactive Reminder
- `ChatPane` `useEffect` on harness mount: if `minutesUntilCutoff > 10` → `setTimeout` fires at `(minutes − 10) × 60s`
- If already within 10-min window at load → bubble injected immediately
- Bubble text uses `greeting.cutoffTimeDisplay` — no hardcoded time

### 4. Ask → Exact Cutoff Time + Remaining
- `ConversationAgent` cutoff branch triggers on: `11am`, `cutoff`, `cut-off`, `cut off`, `before 11`, `time left`, `remaining`
- Pre-cutoff: `🟢 Cutoff: 11:00 PM — 47 min remaining`
- Post-cutoff: `⚠️ The 11:00 PM cutoff has already passed — 2h 15m ago`

### 5. HomeView Profile Card — Live Cutoff Badge (right side)
- `computeCutoffInfo(profile)` delegates to `check11AmCutoffs()` — no duplicate parsing
- Badge updates every 60s via `setInterval`
- 4 states:

| Status | Trigger | Colour | Display |
|---|---|---|---|
| `ok` | > 60 min | 🟢 Green | `11:00 PM` |
| `warning` | ≤ 60 min | 🟡 Yellow | `11:00 PM` |
| `critical` | ≤ 10 min | 🔴 Red + pulse | `11:00 PM` |
| `exceeded` | Past | 🔴 Red | `Cut-Off Exceeded` |

---

## Files Changed

| File | Change |
|---|---|
| `CustomerProfileResponse.json` | Added `"cutOffTime"` inside `customerDetailsMap` |
| `CustomerDetailsMap.ts` | Added `cutOffTime: string` |
| `CustomerProfile.ts` | Added `cutOffTime: string` with JSDoc |
| `CustomerProfileService.ts` | Parser threads `d.cutOffTime ?? '11:00 am'` |
| `CustomerProfileTool.ts` | `parseCutoffTime()`, enriched `CutoffCheckDTO`, `display.cutoffTime` 12h format, `formatCutoffs()` uses `display.cutoffTime` |
| `GreetingAgent.ts` | Parallel fetch `CHECK_11AM_CUTOFFS`; `cutoffAlert` + `cutoffTimeDisplay` on `GreetingResult` |
| `ConversationAgent.ts` | Cutoff branch with remaining/elapsed time; `display.cutoffTime` replaces all hardcoded `"11AM"` |
| `SarvamAIProvider.ts` | `offlineFallback()` uses `display.cutoffTime` |
| `ChatPane.tsx` | Greeting bubble CSS class from `cutoffAlert`; 10-min `setTimeout` reminder; `cutoffTimeDisplay` from `GreetingResult` |
| `ChatPane.css` | `.chat-bubble-cutoff-warning` (green), `.chat-bubble-cutoff-danger` (red) |
| `HomeView.tsx` | `computeCutoffInfo()` delegates to `check11AmCutoffs()`; cutoff badge JSX in customer card |
| `HomeView.css` | 4 badge modifier classes + pulse animation |
| `AIChatBot-Presentation.md` | 7 factual corrections (enum labels, DTO names, escalation owner, boot order) |

---

## Architecture Invariants — All Preserved

| Rule | Status |
|---|---|
| **2-FILE RULE** — domain logic only in `CustomerProfileTool.ts` + `ProfileAgent.ts` | ✅ |
| **STRICT BLACK-BOX A2A** — no agent imports another agent | ✅ |
| **HARNESS BOOT ORDER** — `ProfileAgent → GreetingAgent → ConversationAgent → UIAgent → SupervisorAgent` | ✅ |
| **FORMATTERS ON THE BRIDGE** — `ProfileAgent` publishes all formatters at boot | ✅ |
| **ZERO-TOKEN LOCAL-FIRST** — all cutoff logic is `LOCAL_DETERMINISTIC`, 0 tokens | ✅ |
| **UI reads, never computes domain** — `HomeView` calls `check11AmCutoffs()`, does not duplicate parsers | ✅ |
