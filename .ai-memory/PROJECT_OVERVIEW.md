# VASHI-AIChatBot — Project Overview

## Purpose
A React + TypeScript + Vite ERP Copilot application built to practice **Agentic AI system workflows**:
- **Phase 1**: Retired and deleted (`src/harness/Phase1/` removed).
- **Phase 2 (`src/harness/Phase2/`, `src/mastra/`, `src/server/mastraServer.ts`)**: Live **Mastra (`@mastra/core`) + Sarvam AI** multi-agent architecture.
- **Phase 3**: Next phase — ready for new directives.

## Architecture (Current Live State)
- **Backend (`npm run server` on `:3001`)**: `src/server/mastraServer.ts` hosts `mastra` (`greetingAgent`, `supervisorAgent`, `financeStatusAgent`, `ordersAgent`, `profileAgent`, `bootstrapAgent`).
  - `POST /api/greeting` → runs offline 0-token `runOfflineGreeting()`
  - `POST /api/chat` → runs `supervisorAgent` (LLM) and returns `{ answer, agentId, durationMs, usage, toolCalls, toolResults }`
- **Gateway (`src/harness/WorkflowGateway.ts`)**: Decouples React UI (`:5173`) from Mastra over HTTP, forwarding `tokensUsed`, `durationMs`, and formatted `BridgeTrace[]` (`A2A Bridge Traces`).
- **Shared UI (`src/harness/shared/`)**: `SessionTool.ts` (auth) and `copilotTypes.ts` (UI types + `check11AmCutoffs`).

## Key Commands
- `npm run server` — Start Mastra Node.js API server (`http://localhost:3001`)
- `npm run dev` — Start Vite React UI (`http://localhost:5173`)
- `npx tsc -b --noEmit` — Type-check (currently 0 errors)
- `npm run build` — Production build
