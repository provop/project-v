import { useEffect, useRef } from 'react'
import { gsap } from 'gsap'
import { useGSAP } from '@gsap/react'
import {
  Bot,
  Check,
  Copy,
  Play,
  Search,
  Sparkles,
  Undo2,
  X,
} from 'lucide-react'
import { AGENT_MODES } from './agent/policy'
import type { AgentMode } from './agent/policy'
import type { PreparedAgentCall } from './agent/tools'
import { useSpotlightDelegation } from './motion'
import './AgentConsole.css'

gsap.registerPlugin(useGSAP)

export interface PendingAgentAction {
  id: string
  prepared: PreparedAgentCall
  createdAt: string
}

export interface AgentLogEntry {
  id: string
  tool: string
  status: 'ok' | 'pending_review' | 'denied' | 'error' | 'rejected' | 'undone'
  summary: string
  detail?: string
  at: string
}

interface AgentConsoleProps {
  mode: AgentMode
  webMcpAvailable: boolean
  pending: PendingAgentAction[]
  log: AgentLogEntry[]
  undoCount: number
  lastUndoLabel?: string
  busy: boolean
  onModeChange: (mode: AgentMode) => void
  onAccept: (id: string) => void
  onReject: (id: string) => void
  onAcceptAll: () => void
  onRejectAll: () => void
  onUndo: () => void
  onPlayground: (action: 'inspect' | 'sample' | 'untagged') => void
  onCopyGuide: () => void
  onClearLog: () => void
  onClose: () => void
}

const statusLabels: Record<AgentLogEntry['status'], string> = {
  ok: 'Ran',
  pending_review: 'Review',
  denied: 'Blocked',
  error: 'Error',
  rejected: 'Rejected',
  undone: 'Undone',
}

export default function AgentConsole({
  mode,
  webMcpAvailable,
  pending,
  log,
  undoCount,
  lastUndoLabel,
  busy,
  onModeChange,
  onAccept,
  onReject,
  onAcceptAll,
  onRejectAll,
  onUndo,
  onPlayground,
  onCopyGuide,
  onClearLog,
  onClose,
}: AgentConsoleProps) {
  const panelRef = useRef<HTMLElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const activeMode = AGENT_MODES.find((entry) => entry.id === mode) ?? AGENT_MODES[2]

  useSpotlightDelegation(bodyRef, '.agent-pending-card')

  useGSAP(
    () => {
      const panel = panelRef.current
      if (
        !panel ||
        typeof window.matchMedia !== 'function' ||
        !window.matchMedia('(prefers-reduced-motion: no-preference)').matches
      ) {
        return
      }

      gsap
        .timeline({ defaults: { ease: 'power3.out' } })
        .fromTo(
          panel,
          { x: 28, autoAlpha: 0.92 },
          {
            x: 0,
            autoAlpha: 1,
            duration: 0.32,
            clearProps: 'transform,opacity,visibility',
          },
        )
        .fromTo(
          '.agent-section',
          { y: 10, autoAlpha: 0.01 },
          {
            y: 0,
            autoAlpha: 1,
            duration: 0.28,
            stagger: 0.045,
            clearProps: 'transform,opacity,visibility',
          },
          '-=0.22',
        )
        .fromTo(
          '.agent-playground button',
          { y: 6, autoAlpha: 0.01 },
          {
            y: 0,
            autoAlpha: 1,
            duration: 0.24,
            stagger: 0.035,
            clearProps: 'transform,opacity,visibility',
          },
          '-=0.2',
        )
    },
    { scope: panelRef },
  )

  useEffect(() => {
    heading.current?.focus({ preventScroll: true })
  }, [])

  return (
    <aside
      id="agent-console"
      ref={panelRef}
      className="agent-console"
      role="dialog"
      aria-modal="false"
      aria-labelledby="agent-console-title"
    >
      <header className="agent-header">
        <div>
          <span className="agent-eyebrow mono">
            <span className="agent-status-dot" aria-hidden="true" />
            <Bot size={14} aria-hidden="true" /> WebMCP {webMcpAvailable ? 'ready' : 'bridge ready'}
          </span>
          <h2 id="agent-console-title" ref={heading} tabIndex={-1}>
            Agent console
          </h2>
        </div>
        <button type="button" className="agent-close" aria-label="Close agent console" onClick={onClose}>
          <X size={18} />
        </button>
      </header>

      <div className="agent-body" ref={bodyRef}>
        <section className="agent-section">
          <label htmlFor="agent-mode-select">
            Permission mode
          </label>
          <select
            id="agent-mode-select"
            name="agentMode"
            value={mode}
            onChange={(event) => onModeChange(event.target.value as AgentMode)}
          >
            {AGENT_MODES.map((entry) => (
              <option key={entry.id} value={entry.id}>
                {entry.label}
              </option>
            ))}
          </select>
          <p className="agent-hint">{activeMode.description}</p>
          <div className="agent-quick-row">
            <button type="button" onClick={onCopyGuide}>
              <Copy size={15} aria-hidden="true" /> Copy tool guide
            </button>
            <button type="button" disabled={busy || undoCount === 0} onClick={onUndo} title={lastUndoLabel}>
              <Undo2 size={15} aria-hidden="true" /> Undo{undoCount > 0 ? ` (${undoCount})` : ''}
            </button>
          </div>
        </section>

        <section className="agent-section" aria-labelledby="agent-playground-label">
          <h3 id="agent-playground-label">Try an example</h3>
          <p className="agent-hint">Runs through the live agent pipeline using your selected mode.</p>
          <div className="agent-playground">
            <button type="button" disabled={busy} onClick={() => onPlayground('inspect')}>
              <Play size={14} aria-hidden="true" /> Inspect library
            </button>
            <button type="button" disabled={busy} onClick={() => onPlayground('sample')}>
              <Sparkles size={14} aria-hidden="true" /> Draft sample prompt
            </button>
            <button type="button" disabled={busy} onClick={() => onPlayground('untagged')}>
              <Search size={14} aria-hidden="true" /> Find untagged
            </button>
          </div>
        </section>

        {pending.length > 0 && (
          <section className="agent-section" aria-labelledby="agent-pending-label">
            <div className="agent-section-head">
              <h3 id="agent-pending-label">Waiting for review ({pending.length})</h3>
              {pending.length > 1 && (
                <div className="agent-bulk-review">
                  <button type="button" disabled={busy} onClick={onRejectAll}>
                    Reject all
                  </button>
                  <button type="button" className="primary" disabled={busy} onClick={onAcceptAll}>
                    Accept all
                  </button>
                </div>
              )}
            </div>
            <ul className="agent-pending-list">
              {pending.map((entry) => {
                const { prepared } = entry
                const destructive = prepared.tool.kind === 'destructive'
                return (
                  <li
                    key={entry.id}
                    className={'agent-pending-card spotlight-card' + (destructive ? ' destructive' : '')}
                  >
                    <div className="agent-card-meta">
                      <span className="mono">{prepared.tool.name}</span>
                      {destructive && <span className="agent-pill danger">Delete</span>}
                    </div>
                    <strong>{prepared.summary}</strong>
                    {prepared.preview && (
                      <div className="agent-diff">
                        {prepared.preview.beforeTitle !== undefined && (
                          <p className="agent-diff-before">
                            <span>Before:</span> {prepared.preview.beforeTitle}
                            {prepared.preview.beforeContent ? ` — ${prepared.preview.beforeContent}` : ''}
                          </p>
                        )}
                        {prepared.preview.afterTitle !== undefined && (
                          <p className="agent-diff-after">
                            <span>{prepared.preview.beforeTitle !== undefined ? 'After:' : 'Draft:'}</span>{' '}
                            {prepared.preview.afterTitle}
                            {prepared.preview.afterContent ? ` — ${prepared.preview.afterContent}` : ''}
                          </p>
                        )}
                      </div>
                    )}
                    <div className="agent-card-actions">
                      <button type="button" disabled={busy} onClick={() => onReject(entry.id)}>
                        Reject
                      </button>
                      <button
                        type="button"
                        className={destructive ? 'danger' : 'primary'}
                        disabled={busy}
                        onClick={() => onAccept(entry.id)}
                      >
                        <Check size={15} aria-hidden="true" /> Accept
                      </button>
                    </div>
                  </li>
                )
              })}
            </ul>
          </section>
        )}

        <section className="agent-section" aria-labelledby="agent-activity-label">
          <div className="agent-section-head">
            <h3 id="agent-activity-label">Activity</h3>
            {log.length > 0 && (
              <button type="button" className="agent-link" onClick={onClearLog}>
                Clear
              </button>
            )}
          </div>
          {log.length === 0 ? (
            <p className="agent-hint">
              No calls yet. Try an example above, or call <code>window.projectV.callTool()</code> from an
              agent or DevTools.
            </p>
          ) : (
            <ul className="agent-log">
              {log.map((entry) => (
                <li key={entry.id} className={'agent-log-item status-' + entry.status}>
                  <div className="agent-card-meta">
                    <span className="mono">{entry.tool}</span>
                    <span className={'agent-pill ' + entry.status}>{statusLabels[entry.status]}</span>
                  </div>
                  <p>{entry.summary}</p>
                  {entry.detail && <small>{entry.detail}</small>}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </aside>
  )
}
