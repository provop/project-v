export type AgentMode = 'off' | 'read-only' | 'review' | 'co-pilot' | 'full'
export type AgentToolKind = 'read' | 'write' | 'destructive'
export type AgentDecision = 'allow' | 'stage' | 'deny'

export const AGENT_MODE_STORAGE_KEY = 'project-v-agent-mode-v1'
export const DEFAULT_AGENT_MODE: AgentMode = 'review'

export const AGENT_MODES: readonly {
  id: AgentMode
  label: string
  description: string
}[] = [
  {
    id: 'off',
    label: 'Off',
    description: 'Unregisters WebMCP tools and blocks every agent call.',
  },
  {
    id: 'read-only',
    label: 'Read-only',
    description: 'Agents can inspect, search, export packs, and navigate.',
  },
  {
    id: 'review',
    label: 'Review',
    description: 'Every agent write or delete waits for Accept or Reject.',
  },
  {
    id: 'co-pilot',
    label: 'Co-pilot',
    description: 'Safe edits run right away with Undo; deletes need approval.',
  },
  {
    id: 'full',
    label: 'Full access',
    description: 'All agent actions run right away with Undo snapshots.',
  },
]

const modeSet = new Set<string>(AGENT_MODES.map((entry) => entry.id))

export function isAgentMode(value: unknown): value is AgentMode {
  return typeof value === 'string' && modeSet.has(value)
}

export function loadAgentMode(): AgentMode {
  try {
    const saved = localStorage.getItem(AGENT_MODE_STORAGE_KEY)
    return isAgentMode(saved) ? saved : DEFAULT_AGENT_MODE
  } catch {
    return DEFAULT_AGENT_MODE
  }
}

export function saveAgentMode(mode: AgentMode): void {
  try {
    localStorage.setItem(AGENT_MODE_STORAGE_KEY, mode)
  } catch {
    // Mode still applies for this session if storage is blocked.
  }
}

export function decideAction(mode: AgentMode, kind: AgentToolKind): AgentDecision {
  if (mode === 'off') return 'deny'
  if (kind === 'read') return 'allow'
  if (mode === 'read-only') return 'deny'
  if (mode === 'review') return 'stage'
  if (mode === 'co-pilot') return kind === 'destructive' ? 'stage' : 'allow'
  return 'allow'
}
