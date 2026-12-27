import type { AgentMode } from './policy'
import type { AgentToolResult, AgentToolSpec } from './tools'

export interface ModelContextLike {
  registerTool: (tool: {
    name: string
    title?: string
    description: string
    inputSchema: Record<string, unknown>
    annotations?: { readOnlyHint?: boolean; destructiveHint?: boolean }
    execute: (input: Record<string, unknown>) => Promise<string> | string
  }) => void
  unregisterTool?: (name: string) => void
}

export interface AgentWorkspaceState {
  mode: AgentMode
  view: { type: 'all' | 'project' | 'collection'; id?: string }
  projectCount: number
  collectionCount: number
  itemCount: number
  pendingCount: number
  undoCount: number
  activeItemId: string | null
}

export interface ProjectVBridge {
  version: 1
  listTools: () => AgentToolSpec[]
  getMode: () => AgentMode
  getState: () => AgentWorkspaceState
  callTool: (name: string, input?: Record<string, unknown>) => Promise<AgentToolResult>
}

type AgentWindow = Window & {
  projectV?: ProjectVBridge
  navigator: Navigator & { modelContext?: ModelContextLike }
}

type AgentDocument = Document & { modelContext?: ModelContextLike }

export function getModelContext(
  targetDocument?: AgentDocument,
  targetWindow?: AgentWindow,
): ModelContextLike | null {
  const doc = targetDocument ?? (typeof document !== 'undefined' ? (document as AgentDocument) : undefined)
  const win = targetWindow ?? (typeof window !== 'undefined' ? (window as AgentWindow) : undefined)
  const ctx = doc?.modelContext ?? win?.navigator?.modelContext
  return ctx && typeof ctx.registerTool === 'function' ? ctx : null
}

export function registerAgentBridge(options: {
  mode: AgentMode
  tools: readonly AgentToolSpec[]
  getState: () => AgentWorkspaceState
  callTool: (name: string, input?: Record<string, unknown>) => Promise<AgentToolResult>
  targetWindow?: AgentWindow
  targetDocument?: AgentDocument
}): () => void {
  const win = options.targetWindow ?? (typeof window !== 'undefined' ? (window as AgentWindow) : undefined)
  const bridge: ProjectVBridge = Object.freeze({
    version: 1,
    listTools: () =>
      options.mode === 'off'
        ? []
        : options.mode === 'read-only'
          ? options.tools.filter((tool) => tool.kind === 'read')
          : [...options.tools],
    getMode: () => options.mode,
    getState: options.getState,
    callTool: options.callTool,
  })
  if (win) win.projectV = bridge

  const registeredNames: string[] = []
  const modelContext = getModelContext(options.targetDocument, win)
  if (modelContext && options.mode !== 'off') {
    const activeTools =
      options.mode === 'read-only'
        ? options.tools.filter((tool) => tool.kind === 'read')
        : options.tools
    for (const tool of activeTools) {
      try {
        modelContext.registerTool({
          name: tool.name,
          title: tool.title,
          description: tool.description,
          inputSchema: tool.inputSchema,
          annotations: tool.annotations,
          execute: async (input) => JSON.stringify(await options.callTool(tool.name, input)),
        })
        registeredNames.push(tool.name)
      } catch {
        // Ignore partial or unsupported WebMCP browser implementations.
      }
    }
  }

  return () => {
    if (modelContext?.unregisterTool) {
      for (const name of registeredNames) {
        try {
          modelContext.unregisterTool(name)
        } catch {
          // Ignore teardown errors if the browser context already reset.
        }
      }
    }
    if (win && win.projectV === bridge) delete win.projectV
  }
}
