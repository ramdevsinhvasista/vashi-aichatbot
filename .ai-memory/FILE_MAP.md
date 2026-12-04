# Project File Map

## Root & Server
- `package.json` — Scripts (`dev`, `server`, `build`, `lint`, `preview`)
- `src/server/mastraServer.ts` — Node.js HTTP server (`:3001`) exposing `/api/health`, `/api/greeting`, `/api/chat`
- `src/mastra/index.ts` — Mastra instance & agent registration
- `src/App.tsx` — Root React composition (`TopBar`, `SplitScreen` with `ErpPane` + `ChatPane`)

## Gateway & Shared (`src/harness/`)
- `src/harness/WorkflowGateway.ts` — HTTP bridge between React UI and `mastraServer.ts`
- `src/harness/shared/SessionTool.ts` — UI session management (`localStorage`)
- `src/harness/shared/copilotTypes.ts` — Shared UI types (`TurnResponse`, `BridgeTrace`, `CutoffAlertLevel`, etc.) & `check11AmCutoffs`

## Phase 2 Mastra Harness (`src/harness/Phase2/`)
- `agents/` — `supervisor_agent/SupervisorAgent.ts`, `greeting_agent/GreetingAgent.ts`, `finance_status_agent/FinanceStatusAgent.ts`, `orders_agent/OrdersAgent.ts`, `profile_agent/ProfileAgent.ts`, `bootstrap_agent/BootstrapAgent.ts`
- `tools/` — `CutoffTool.ts`, `FinanceTool.ts`, `IdentityTool.ts`, `IndentTool.ts`, `MonthlySummaryTool.ts`, `TimeAwarenessTool.ts`
- `registry/` — `AgentRegistry.ts`, `ToolRegistry.ts`
- `llm/sarvam_llm/SarvamModelProvider.ts` — Isomorphic Sarvam AI provider

## Domain Services & UI
- `src/harness/services/CustomerProfile/` — `CustomerProfileService.ts`, `CustomerProfileResponse.json`, `Models/`
- `src/ui/` — `ChatPane/`, `ErpPane/` (`HomeView`, `TodayView`, `MonthView`), `AuthGate/`, `TopBar/`, `NavBar/`, `SplitScreen/`, `SignInModal/`, `ConfirmDialog/`
