# Agentic AI Workflows & Architecture

## Phase 1: Reference Implementation (`src/harness/Phase1/`)
> **Note:** Phase 1 is for **reference** and is currently **tightly wired to the React UI** (`src/App.tsx`, `src/ui/`). New agentic workflow development happens in **Phase 2**.

Designed for deterministic zero-token execution first, escalating to LLM synthesis only when needed.

### Boot Order & Agents
`ProfileAgent` → `GreetingAgent` → `ConversationAgent` → `UIAgent` → `SupervisorAgent`

1. **`ProfileAgent`**: Owns all domain data (`CustomerProfileTool.ts`) and publishes formatters onto `InternalAgentBridge` at boot.
2. **`GreetingAgent`**: Parallel-fetches identity and `CHECK_11AM_CUTOFFS` via `bridge.ask`, producing `GreetingResult` with `cutoffAlert` (`warning` / `danger`) and `cutoffTimeDisplay`.
3. **`ConversationAgent`**: Handles user queries; uses deterministic local branches (e.g., cutoff time checks) before falling back to `ScopedLlmSynthesizer` (`LLMBridge` → `SarvamAIProvider`).
4. **`UIAgent`**: Handles UI view/tab navigation requests.
5. **`SupervisorAgent`**: Routes incoming user turns from `HarnessEngine.sendMessage()` to the appropriate agent.

### Phase 1 Invariants (from `PHASE4_LOCKED.md`)
- **2-File Rule**: Domain logic lives only in `CustomerProfileTool.ts` + `ProfileAgent.ts`.
- **Strict Black-Box A2A**: No agent directly imports another agent; all communication goes through `InternalAgentBridge` (`bridge.ask`).
- **Zero-Token Local-First**: Deterministic checks (like 11 AM / JSON-driven cutoff) cost 0 LLM tokens.
- **UI Reads, Never Computes Domain**: UI components (e.g., `HomeView.tsx`) call `check11AmCutoffs()` rather than duplicating parsers.

---

## Phase 2: Active Development — Mastra + Sarvam + Registry (`src/harness/Phase2/` & `src/mastra/`)
> **Active target:** This is where the real agentic workflow development happens.

Framework-based agentic workflow using `@mastra/core`.

### Components
- **`src/mastra/index.ts`**: Instantiates `Mastra` with `InMemoryStore`, registers `bootstrapAgent` and `greetingAgent` from `AgentRegistry`.
- **Agents**:
  - `BootstrapAgent` (`src/harness/Phase2/agents/bootstrap_agent/BootstrapAgent.ts`): Handles 11:00 AM cut-off & indent exposure checks.
  - `GreetingAgent` (`src/harness/Phase2/agents/greeting_agent/GreetingAgent.ts`): Generates session greetings using time, customer profile, and cut-off tools.
- **Tools (`src/harness/Phase2/tools/`)**: `CheckCutOffTool.ts`, `CustomerInfoTool.ts`, `TimeAwarenessTool.ts`.
- **Registries (`src/harness/Phase2/registry/`)**: `AgentRegistry.ts` and `ToolRegistry.ts` for decoupled registration/lookup.
- **LLM Provider**: `SarvamModelProvider.ts` (`src/harness/Phase2/llm/sarvam_llm/SarvamModelProvider.ts`).
