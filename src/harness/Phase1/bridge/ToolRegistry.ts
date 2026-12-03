/**
 * @file ToolRegistry.ts
 * @description Generic agent-scoped capability registry.
 *
 * Architectural Role:
 * - Each black-box agent creates one private ToolRegistry<TContext>.
 * - Tools are discovered and invoked by intent string — no hardcoded switch blocks.
 * - Each tool optionally declares a format() function alongside its handler.
 *   This keeps formatters co-located with the data shape they describe, so
 *   SupervisorAgent never needs to import DTOs or write formatting logic.
 * - Publishes ToolDescriptor[] to AgentManifest so the bridge can gate-keep intents.
 */

// ── Cost tier ─────────────────────────────────────────────────────────────────

/** Declares how expensive a tool call is in terms of LLM token consumption. */
export type ToolCostType = 'LOCAL_ZERO_TOKEN' | 'LLM_SCOPED'

// ── Descriptor ────────────────────────────────────────────────────────────────

/**
 * Public metadata about a registered tool.
 * Published to the AgentManifest so the bridge can surface a capability catalogue.
 */
export interface ToolDescriptor {
  /** Intent string used as the routing key — must be unique within the registry. */
  intent: string
  /** Human-readable tool name for telemetry and UI display. */
  name: string
  /** Short description of what the tool computes or returns. */
  description: string
  /** Cost classification for the supervisor's Local-First routing decision. */
  costType: ToolCostType
  /**
   * Keyword hints used by SupervisorAgent's QueryClassifier to match user messages.
   * Keeping keywords here means adding a tool = adding keywords in one place only.
   */
  keywords?: string[]
  /**
   * When true, this intent requires a payload extracted from the user message
   * (e.g. a search term). The QueryClassifier will call extractPayload() if present.
   */
  requiresExtraction?: boolean
}

// ── Registered tool ───────────────────────────────────────────────────────────

/**
 * Full internal registration entry — descriptor, handler, and optional formatter.
 *
 * @template TContext  Agent-private context object (e.g. CustomerProfile).
 * @template TPayload  Optional structured parameters passed at call-time.
 * @template TResult   Shape of the value returned by the tool handler.
 */
export interface RegisteredTool<TContext, TPayload = unknown, TResult = unknown> {
  descriptor: ToolDescriptor
  /** Pure function that receives the agent's private context and an optional payload. */
  handler: (context: TContext, payload?: TPayload) => TResult | Promise<TResult>
  /**
   * Optional formatter — converts the tool result into a human-readable string.
   * When present, SupervisorAgent calls format(result) instead of maintaining
   * its own formatter functions. This keeps formatting co-located with the DTO.
   *
   * @param result   The value returned by handler().
   * @param payload  The original payload passed to the tool (useful for audit messages).
   */
  format?: (result: TResult, payload?: TPayload) => string
}

// ── ToolRegistry ──────────────────────────────────────────────────────────────

/**
 * Agent-scoped registry of typed capability tools.
 *
 * @template TContext  The agent's private context type (kept internal to the agent).
 */
export class ToolRegistry<TContext> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  readonly #tools = new Map<string, RegisteredTool<TContext, any, any>>()

  /**
   * Registers a new tool under its intent key.
   * Throws if an intent is registered twice (guard against accidental overwrites).
   */
  register<TPayload = unknown, TResult = unknown>(
    tool: RegisteredTool<TContext, TPayload, TResult>
  ): void {
    const { intent } = tool.descriptor
    if (this.#tools.has(intent)) {
      throw new Error(`[ToolRegistry] Intent "${intent}" is already registered.`)
    }
    this.#tools.set(intent, tool)
  }

  /**
   * Invokes the tool registered under the given intent.
   * Throws a descriptive error if the intent is not registered.
   */
  async invoke<TResult = unknown>(
    intent: string,
    context: TContext,
    payload?: unknown
  ): Promise<TResult> {
    const tool = this.#tools.get(intent)
    if (!tool) {
      throw new Error(
        `[ToolRegistry] Intent "${intent}" is not registered. ` +
        `Available: [${[...this.#tools.keys()].join(', ')}]`
      )
    }
    return tool.handler(context, payload) as Promise<TResult>
  }

  /**
   * Returns the formatter for the given intent, or undefined if none was registered.
   * SupervisorAgent calls this after bridge.ask() to format the result into text
   * without knowing anything about the result's shape.
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  getFormatter(intent: string): ((result: unknown, payload?: unknown) => string) | undefined {
    return this.#tools.get(intent)?.format
  }

  /** Returns the intent strings of all registered tools. */
  getPublicIntents(): string[] {
    return [...this.#tools.keys()]
  }

  /** Returns public descriptors for all registered tools. */
  getDescriptors(): ToolDescriptor[] {
    return [...this.#tools.values()].map((t) => t.descriptor)
  }
}
