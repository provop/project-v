import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import type { ChangeEvent, FormEvent, KeyboardEvent, ReactNode, RefObject } from 'react'
import { gsap } from 'gsap'
import { Flip } from 'gsap/Flip'
import { useGSAP } from '@gsap/react'
import { FilmGrain, Magnetic, TiltCard, useSpotlightDelegation } from './motion'
import Introduction from './Introduction'
import Mark from './Mark'
import {
  Archive,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Bot,
  Check,
  ArrowUpRight,
  Clapperboard,
  Compass,
  Copy,
  CopyPlus,
  Download,
  FileText,
  Folder,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  List,
  ListChecks,
  Menu,
  Monitor,
  PanelRight,
  Plus,
  Search,
  Sparkles,
  Upload,
  Play,
  Video,
  X,
} from 'lucide-react'
import { createRepository } from './db/workspace'
import { contextPack, isVideoRef, parseBackup, validImage, videoRefPrefix } from './db/portable'
import {
  emptyWorkspace,
  newId,
  now,
  removeItem,
  removeItems,
  removeProject,
  saveItem,
  sortItems,
} from './types/workspace'
import type { Item, ItemSort, Workspace } from './types/workspace'
import GuidedTour from './GuidedTour'
import AgentConsole from './AgentConsole'
import ThemeToggle from './ThemeToggle'
import type { AgentLogEntry, PendingAgentAction } from './AgentConsole'
import { decideAction, loadAgentMode, saveAgentMode } from './agent/policy'
import type { AgentMode } from './agent/policy'
import {
  agentToolSpecs,
  applyWriteTool,
  collectVideoRefIds,
  executeReadTool,
  formatToolGuide,
  getAgentTool,
  prepareAgentCall,
} from './agent/tools'
import type { AgentToolResult, PreparedAgentCall } from './agent/tools'
import { getModelContext, registerAgentBridge } from './agent/bridge'
import { prepareVideo } from './video'
import { hasSeenTour, markTourSeen, tourSteps } from './tour'
import './App.css'

gsap.registerPlugin(Flip)

const repository = createRepository()
const MAX_UNDO = 10
const MAX_LOG = 40

type View = { type: 'all' | 'project' | 'collection'; id?: string }
type NameForm = { type: 'project' | 'collection'; id?: string; name: string }
type UndoEntry = { id: string; label: string; snapshot: Workspace; at: string }

function protectedIdsOf(stack: readonly UndoEntry[], extra?: Workspace): Set<string> {
  const ids = new Set<string>()
  for (const entry of stack) {
    for (const id of collectVideoRefIds(entry.snapshot)) ids.add(id)
  }
  if (extra) {
    for (const id of collectVideoRefIds(extra)) ids.add(id)
  }
  return ids
}

function formatBytes(bytes: number) {
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`
  return `${bytes} B`
}

function download(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = name.replace(/[<>:"/\\|?*]/g, '-')
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function requireCurrentItem(data: Workspace, snapshot: Item) {
  const committed = data.items.find((item) => item.id === snapshot.id)
  if (!committed) throw new Error('This item was deleted in another tab. Reload before saving.')
  if (committed.updatedAt !== snapshot.updatedAt)
    throw new Error('This item changed in another tab. Reload it before saving.')
}

function useSlidingPill(
  containerRef: RefObject<HTMLElement | null>,
  activeSelector: string,
  deps: readonly unknown[],
) {
  useLayoutEffect(() => {
    const container = containerRef.current
    if (!container) return
    const measure = () => {
      const active = container.querySelector<HTMLElement>(activeSelector)
      if (!active || active.offsetWidth === 0) {
        container.style.setProperty('--pill-o', '0')
        return
      }
      container.style.setProperty('--pill-x', `${active.offsetLeft}px`)
      container.style.setProperty('--pill-y', `${active.offsetTop}px`)
      container.style.setProperty('--pill-w', `${active.offsetWidth}px`)
      container.style.setProperty('--pill-h', `${active.offsetHeight}px`)
      container.style.setProperty('--pill-o', '1')
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(container)
    const active = container.querySelector<HTMLElement>(activeSelector)
    if (active) observer.observe(active)
    return () => observer.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
}

// Mounts with the library list so useSpotlightDelegation always sees a non-null ref
// after initial load and after closing the editor (without touching src/motion.tsx).
function SpotlightList({
  listRef,
  className,
  children,
}: {
  listRef: RefObject<HTMLDivElement | null>
  className: string
  children: ReactNode
}) {
  useSpotlightDelegation(listRef, '.spotlight-card')

  function listKeyboard(event: KeyboardEvent<HTMLDivElement>) {
    if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return
    const buttons = Array.from(
      event.currentTarget.querySelectorAll<HTMLButtonElement>('.item-select'),
    )
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement)
    if (index < 0) return
    event.preventDefault()
    buttons[(index + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length]?.focus()
  }

  return (
    <div ref={listRef} onKeyDown={listKeyboard} className={className}>
      {children}
    </div>
  )
}

function App() {
  const [workspace, setWorkspace] = useState(emptyWorkspace)
  const [loaded, setLoaded] = useState(false)
  const [busy, setBusy] = useState(false)
  const [readingVideo, setReadingVideo] = useState(false)
  const [notice, setNotice] = useState('')
  const [view, setView] = useState<View>({ type: 'all' })
  const [query, setQuery] = useState('')
  const [typeFilter, setTypeFilter] = useState('all')
  const [tagFilter, setTagFilter] = useState('')
  const [sortOrder, setSortOrder] = useState<ItemSort>('recent')
  const [selectedIds, setSelectedIds] = useState<Set<string> | null>(null)
  const [bulkDestination, setBulkDestination] = useState('')
  const [draft, setDraft] = useState<Item | null>(null)
  const [pendingVideo, setPendingVideo] = useState<{ id: string; blob: Blob } | null>(null)
  const [loadedVideo, setLoadedVideo] = useState<{ key: string; url: string; mime: string } | null>(null)
  const [tags, setTags] = useState('')
  const [nameForm, setNameForm] = useState<NameForm | null>(null)
  const [mobileNav, setMobileNav] = useState(false)
  const [detailsOpen, setDetailsOpen] = useState(true)
  const [layout, setLayout] = useState<'list' | 'gallery'>('gallery')
  const [showOpening, setShowOpening] = useState(true)
  const [tourStep, setTourStep] = useState<number | null>(null)
  const [agentMode, setAgentMode] = useState<AgentMode>(loadAgentMode)
  const [agentOpen, setAgentOpen] = useState(false)
  const [pendingActions, setPendingActions] = useState<PendingAgentAction[]>([])
  const [agentLog, setAgentLog] = useState<AgentLogEntry[]>([])
  const [undoStack, setUndoStack] = useState<UndoEntry[]>([])
  const [highlightedIds, setHighlightedIds] = useState<Set<string>>(new Set())
  const [storageEstimate, setStorageEstimate] = useState<{ usage: number; quota?: number } | null>(
    null,
  )
  const workspaceStart = useRef<HTMLElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const mobileMenu = useRef<HTMLButtonElement>(null)
  const agentButton = useRef<HTMLButtonElement>(null)
  const importInput = useRef<HTMLInputElement>(null)
  const editorHeading = useRef<HTMLDivElement>(null)
  const editorTitle = useRef<HTMLTextAreaElement>(null)
  const editorSnapshot = useRef<Item | null>(null)
  const directoryRef = useRef<HTMLElement>(null)
  const viewSwitchRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const flipStateRef = useRef<Flip.FlipState | null>(null)
  const highlightTimer = useRef<number | null>(null)
  const undoStackRef = useRef<UndoEntry[]>([])
  const draftId = draft?.id
  const draftType = draft?.type
  const draftVideo = draft?.video
  const nameDialog = useRef<HTMLDialogElement>(null)
  const webMcpAvailable = typeof document !== 'undefined' && getModelContext() !== null

  useEffect(() => {
    if (nameDialog.current && !nameDialog.current.open) nameDialog.current.showModal()
  }, [nameForm?.type, nameForm?.id])

  useEffect(() => {
    if (draftType !== 'video' || !draftVideo || !isVideoRef(draftVideo)) return
    let active = true
    let objectUrl = ''
    const source =
      pendingVideo && draftVideo === videoRefPrefix + pendingVideo.id
        ? Promise.resolve(pendingVideo.blob)
        : repository.readVideo(draftVideo)
    source
      .then((blob) => {
        if (!active) return
        if (!blob) {
          setNotice('Could not load this local video from storage.')
          return
        }
        objectUrl = URL.createObjectURL(blob)
        setLoadedVideo({ key: draftVideo, url: objectUrl, mime: blob.type })
      })
      .catch((error) => {
        if (active)
          setNotice(
            'Could not load video: ' + (error instanceof Error ? error.message : String(error)),
          )
      })
    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [draftType, draftVideo, pendingVideo])

  useEffect(() => {
    return () => {
      if (highlightTimer.current !== null) window.clearTimeout(highlightTimer.current)
    }
  }, [])

  const dismissTour = useCallback(() => {
    markTourSeen()
    setTourStep(null)
    setMobileNav(false)
    window.requestAnimationFrame(() => workspaceStart.current?.focus({ preventScroll: true }))
  }, [])

  useEffect(() => {
    if (draftId) {
      window.scrollTo(0, 0)
      editorTitle.current?.focus({ preventScroll: true })
    }
  }, [draftId])

  useEffect(() => {
    if (!draftId) return
    const heading = editorHeading.current
    if (!heading) return
    let frame = 0
    const update = () => {
      frame = 0
      const max = Math.max(0, document.documentElement.scrollHeight - window.innerHeight)
      const ratio = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0
      heading.style.setProperty('--editor-progress', String(ratio))
    }
    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(update)
    }
    update()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll, { passive: true })
    return () => {
      if (frame) window.cancelAnimationFrame(frame)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
      heading.style.removeProperty('--editor-progress')
    }
  }, [draftId])

  useEffect(() => {
    let active = true
    repository
      .read()
      .then((data) => {
        if (active) {
          setWorkspace(data)
          setLoaded(true)
          if (data.projects.length || data.items.length || data.collections.length) {
            setShowOpening(false)
          }
        }
      })
      .catch((error) => {
        if (active) setNotice('Could not open local storage: ' + String(error))
      })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (!loaded || !navigator.storage?.estimate) return
    let active = true
    navigator.storage
      .estimate()
      .then((estimate) => {
        if (!active || typeof estimate.usage !== 'number') return
        setStorageEstimate({
          usage: estimate.usage,
          quota: typeof estimate.quota === 'number' && estimate.quota > 0 ? estimate.quota : undefined,
        })
      })
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [loaded, workspace])

  useEffect(() => {
    function shortcuts(event: globalThis.KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        if (nameForm) return
        flushSync(() => {
          setShowOpening(false)
          setMobileNav(false)
        })
        search.current?.focus()
      }
      if (event.key === 'Escape') {
        if (nameForm) {
          setNameForm(null)
          return
        }
        if (agentOpen) {
          setAgentOpen(false)
          window.requestAnimationFrame(() => agentButton.current?.focus())
          return
        }
        if (tourStep !== null) {
          dismissTour()
          return
        }
        if (selectedIds !== null) {
          setSelectedIds(null)
          setBulkDestination('')
          return
        }
        if (mobileNav) {
          setMobileNav(false)
          window.requestAnimationFrame(() => mobileMenu.current?.focus())
        }
      }
    }
    window.addEventListener('keydown', shortcuts)
    return () => window.removeEventListener('keydown', shortcuts)
  }, [tourStep, dismissTour, selectedIds, nameForm, mobileNav, agentOpen])

  const appendLog = useCallback(
    (entry: Omit<AgentLogEntry, 'id' | 'at'>) => {
      setAgentLog((current) =>
        [{ id: newId(), at: now(), ...entry }, ...current].slice(0, MAX_LOG),
      )
    },
    [],
  )

  const pulseItems = useCallback((ids: string[]) => {
    if (!ids.length) return
    setHighlightedIds(new Set(ids))
    if (highlightTimer.current !== null) window.clearTimeout(highlightTimer.current)
    highlightTimer.current = window.setTimeout(() => setHighlightedIds(new Set()), 2200)
  }, [])

  const openDraft = useCallback((next: Item | null) => {
    setDraft(next)
    setPendingVideo(null)
  }, [])

  async function persist(
    change: (data: Workspace) => void,
    message: string,
    pendingVideos?: Record<string, Blob>,
    protectedVideoIds?: ReadonlySet<string>,
  ) {
    setBusy(true)
    try {
      const data = await repository.update(
        change,
        pendingVideos,
        protectedVideoIds ?? protectedIdsOf(undoStackRef.current),
      )
      setWorkspace(data)
      setShowOpening(false)
      setNotice(message)
      return data
    } catch (error) {
      const reason =
        error instanceof DOMException && error.name === 'QuotaExceededError'
          ? 'Not enough storage space on this device.'
          : error instanceof Error
            ? error.message
            : String(error)
      setNotice('Could not save: ' + reason)
      return null
    } finally {
      setBusy(false)
    }
  }

  const project = workspace.projects.find((p) => p.id === view.id && view.type === 'project')
  const collection = workspace.collections.find((c) => c.id === view.id && view.type === 'collection')
  const viewName = project?.name ?? collection?.name ?? 'All items'
  const savedDraft = workspace.items.find((item) => item.id === draft?.id)
  const missingMedia =
    (draft?.type === 'image' && !draft.image) ||
    (draft?.type === 'video' && (!draft.video || readingVideo))
  const dirty =
    draft !== null &&
    (!savedDraft ||
      draft.title !== savedDraft.title ||
      draft.content !== savedDraft.content ||
      draft.projectId !== savedDraft.projectId ||
      draft.image !== savedDraft.image ||
      draft.video !== savedDraft.video ||
      tags !== savedDraft.tags.join(', '))
  useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  const liveRef = useRef({
    workspace,
    view,
    draft,
    dirty,
    agentMode,
    pendingActions,
    undoStack,
  })
  useEffect(() => {
    liveRef.current = {
      workspace,
      view,
      draft,
      dirty,
      agentMode,
      pendingActions,
      undoStack,
    }
  })

  const commitAgentAction = useCallback(
    async (prepared: PreparedAgentCall): Promise<AgentToolResult> => {
      const currentStack = undoStackRef.current
      let outcome: { summary: string; affectedIds: string[] } | null = null
      setBusy(true)
      try {
        // Read before update so Undo snapshot also protects any idb-video: blobs deleted by this call.
        const current = await repository.read()
        const beforeSnapshot = structuredClone(current)
        const protectedIds = protectedIdsOf(currentStack, beforeSnapshot)
        const updated = await repository.update(
          (data) => {
            outcome = applyWriteTool(prepared, data)
          },
          undefined,
          protectedIds,
        )
        const committed = outcome!
        setWorkspace(updated)
        setShowOpening(false)
        setNotice(committed.summary)
        const nextStack = [
          { id: newId(), label: committed.summary, snapshot: beforeSnapshot!, at: now() },
          ...undoStackRef.current,
        ]
        if (nextStack.length > MAX_UNDO) {
          const trimmed = nextStack.slice(0, MAX_UNDO)
          undoStackRef.current = trimmed
          setUndoStack(trimmed)
          void repository.pruneUnusedVideos(protectedIdsOf(trimmed)).catch(() => undefined)
        } else {
          undoStackRef.current = nextStack
          setUndoStack(nextStack)
        }
        pulseItems(committed.affectedIds)
        const activeDraft = liveRef.current.draft
        if (activeDraft) {
          const stillThere = updated.items.find((entry) => entry.id === activeDraft.id)
          if (!stillThere) openDraft(null)
          else if (committed.affectedIds.includes(activeDraft.id) && !liveRef.current.dirty) {
            editorSnapshot.current = stillThere
            openDraft({ ...stillThere })
            setTags(stillThere.tags.join(', '))
          }
        }
        appendLog({ tool: prepared.tool.name, status: 'ok', summary: committed.summary })
        return {
          status: 'ok',
          tool: prepared.tool.name,
          summary: committed.summary,
          data: { affectedIds: committed.affectedIds },
        }
      } catch (error) {
        const message =
          error instanceof DOMException && error.name === 'QuotaExceededError'
            ? 'Not enough storage space on this device.'
            : error instanceof Error
              ? error.message
              : String(error)
        appendLog({ tool: prepared.tool.name, status: 'error', summary: prepared.summary, detail: message })
        setNotice('Could not save: ' + message)
        return { status: 'error', tool: prepared.tool.name, error: message }
      } finally {
        setBusy(false)
      }
    },
    [appendLog, openDraft, pulseItems],
  )

  const callAgentTool = useCallback(
    async (name: string, input?: Record<string, unknown>): Promise<AgentToolResult> => {
      const mode = liveRef.current.agentMode
      const spec = getAgentTool(name)
      if (!spec) {
        const error = `Unknown tool: ${name}`
        appendLog({ tool: name, status: 'error', summary: 'Tool call failed.', detail: error })
        return { status: 'error', tool: name, error }
      }
      const decision = decideAction(mode, spec.kind)
      if (decision === 'deny') {
        const error =
          mode === 'off'
            ? 'Agent access is turned off.'
            : `Blocked in ${mode} mode. Switch permission mode in Agent console.`
        appendLog({ tool: name, status: 'denied', summary: spec.title, detail: error })
        return { status: 'denied', tool: name, error }
      }

      let prepared: PreparedAgentCall
      let latestWorkspace: Workspace
      try {
        latestWorkspace = await repository.read()
        prepared = prepareAgentCall(name, input, latestWorkspace)
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        appendLog({ tool: name, status: 'error', summary: spec.title, detail: message })
        return { status: 'error', tool: name, error: message }
      }

      if (decision === 'stage') {
        const requestId = newId()
        setPendingActions((current) => [
          { id: requestId, prepared, createdAt: now() },
          ...current,
        ])
        appendLog({
          tool: name,
          status: 'pending_review',
          summary: prepared.summary,
          detail: 'Waiting for approval in Agent console.',
        })
        return {
          status: 'pending_review',
          tool: name,
          requestId,
          summary: prepared.summary,
        }
      }

      if (spec.kind === 'read') {
        try {
          if (name === 'navigate_view') {
            if (liveRef.current.dirty && !window.confirm('Discard unsaved changes?')) {
              const error = 'Navigation cancelled to protect unsaved changes.'
              appendLog({ tool: name, status: 'denied', summary: prepared.summary, detail: error })
              return { status: 'denied', tool: name, error }
            }
            const args = prepared.args
            setShowOpening(false)
            setMobileNav(false)
            if (typeof args.itemId === 'string') {
              const item = latestWorkspace.items.find((entry) => entry.id === args.itemId)
              if (item) {
                editorSnapshot.current = item
                setDetailsOpen(true)
                openDraft({ ...item })
                setTags(item.tags.join(', '))
              }
            } else {
              const targetView = (args.view as View['type']) ?? 'all'
              const id = typeof args.id === 'string' ? args.id : undefined
              setView({ type: targetView, id })
              openDraft(null)
              setQuery('')
              setTypeFilter('all')
              setTagFilter('')
              setSelectedIds(null)
              setBulkDestination('')
            }
            appendLog({ tool: name, status: 'ok', summary: prepared.summary })
            return { status: 'ok', tool: name, summary: prepared.summary, data: args }
          }
          const data = executeReadTool(prepared, latestWorkspace)
          let detail: string | undefined
          if (name === 'list_workspace' && data && typeof data === 'object' && 'totals' in data) {
            const totals = (data as { totals: { projects: number; collections: number; items: number } }).totals
            detail = `${totals.projects} projects, ${totals.collections} collections, ${totals.items} items`
          } else if (name === 'search_items' && data && typeof data === 'object' && 'total' in data) {
            detail = `${(data as { total: number }).total} matching items`
          }
          appendLog({ tool: name, status: 'ok', summary: prepared.summary, detail })
          return { status: 'ok', tool: name, summary: prepared.summary, data }
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error)
          appendLog({ tool: name, status: 'error', summary: prepared.summary, detail: message })
          return { status: 'error', tool: name, error: message }
        }
      }

      return commitAgentAction(prepared)
    },
    [appendLog, commitAgentAction, openDraft],
  )

  useEffect(() => {
    if (!loaded) return
    return registerAgentBridge({
      mode: agentMode,
      tools: agentToolSpecs,
      getState: () => {
        const live = liveRef.current
        return {
          mode: live.agentMode,
          view: live.view,
          projectCount: live.workspace.projects.length,
          collectionCount: live.workspace.collections.length,
          itemCount: live.workspace.items.length,
          pendingCount: live.pendingActions.length,
          undoCount: live.undoStack.length,
          activeItemId: live.draft?.id ?? null,
        }
      },
      callTool: callAgentTool,
    })
  }, [loaded, agentMode, callAgentTool])

  function changeAgentMode(next: AgentMode) {
    saveAgentMode(next)
    setAgentMode(next)
  }

  async function acceptPending(id: string) {
    const entry = pendingActions.find((item) => item.id === id)
    if (!entry || busy) return
    setPendingActions((current) => current.filter((item) => item.id !== id))
    await commitAgentAction(entry.prepared)
  }

  function rejectPending(id: string) {
    const entry = pendingActions.find((item) => item.id === id)
    if (!entry) return
    setPendingActions((current) => current.filter((item) => item.id !== id))
    appendLog({
      tool: entry.prepared.tool.name,
      status: 'rejected',
      summary: entry.prepared.summary,
    })
  }

  async function acceptAllPending() {
    if (busy || !pendingActions.length) return
    const queue = [...pendingActions].reverse()
    setPendingActions([])
    for (const entry of queue) {
      await commitAgentAction(entry.prepared)
    }
  }

  function rejectAllPending() {
    if (!pendingActions.length) return
    const count = pendingActions.length
    setPendingActions([])
    appendLog({
      tool: 'review_queue',
      status: 'rejected',
      summary: `Rejected ${count} staged ${count === 1 ? 'change' : 'changes'}.`,
    })
  }

  async function undoAgent() {
    if (busy || !undoStackRef.current.length) return
    const [latest, ...rest] = undoStackRef.current
    setBusy(true)
    try {
      const protectedIds = protectedIdsOf(rest, latest.snapshot)
      const restored = await repository.update(
        (data) => Object.assign(data, latest.snapshot),
        undefined,
        protectedIds,
      )
      setWorkspace(restored)
      undoStackRef.current = rest
      setUndoStack(rest)
      setNotice(`Undid: ${latest.label}`)
      appendLog({ tool: 'undo', status: 'undone', summary: latest.label })
      const activeDraft = draft
      if (activeDraft) {
        const refreshed = restored.items.find((item) => item.id === activeDraft.id)
        if (!refreshed) openDraft(null)
        else if (!dirty) {
          editorSnapshot.current = refreshed
          openDraft({ ...refreshed })
          setTags(refreshed.tags.join(', '))
        }
      }
      void repository.pruneUnusedVideos(protectedIdsOf(rest)).catch(() => undefined)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      setNotice('Could not undo: ' + message)
      appendLog({ tool: 'undo', status: 'error', summary: latest.label, detail: message })
    } finally {
      setBusy(false)
    }
  }

  async function runPlayground(action: 'inspect' | 'sample' | 'untagged') {
    if (action === 'inspect') {
      await callAgentTool('list_workspace', {})
      return
    }
    if (action === 'untagged') {
      await callAgentTool('search_items', { untaggedOnly: true })
      return
    }
    const ws = await repository.read()
    let targetProjectId: string | undefined = project?.id ?? ws.projects[0]?.id
    if (!targetProjectId) {
      const created = await callAgentTool('create_project', { name: 'Demo studio' })
      if (created.status !== 'ok') return
      const data = created.data as { affectedIds?: string[] } | undefined
      targetProjectId = data?.affectedIds?.[0]
      if (!targetProjectId) return
    }
    await callAgentTool('save_item', {
      projectId: targetProjectId,
      type: 'prompt',
      title: 'Demo: golden hour study',
      content: 'Sample prompt drafted by the Agent console playground: warm sunset mist over dark ridges, 35mm lens, quiet composition.',
      tags: ['demo', 'lighting'],
    })
  }

  async function copyToolGuide() {
    try {
      await navigator.clipboard.writeText(formatToolGuide(agentMode))
      setNotice('Agent tool guide copied.')
    } catch {
      setNotice('Could not copy tool guide.')
    }
  }

  const allTags = [...new Set(workspace.items.flatMap((item) => item.tags))].sort()
  const scopedItems = collection
    ? collection.itemIds.flatMap((id) => workspace.items.find((item) => item.id === id) ?? [])
    : workspace.items.filter((item) => !project || item.projectId === project.id)
  const matchingItems = (query.trim() ? workspace.items : scopedItems).filter((item) => {
    const terms = [
      item.title,
      item.content,
      ...item.tags,
      workspace.projects.find((p) => p.id === item.projectId)?.name ?? '',
    ]
      .join(' ')
      .toLowerCase()
    return (
      terms.includes(query.trim().toLowerCase()) &&
      (typeFilter === 'all' || item.type === typeFilter) &&
      (!tagFilter || item.tags.includes(tagFilter))
    )
  })
  const orderedCollection = Boolean(collection && !query.trim())
  const visibleItems = orderedCollection ? matchingItems : sortItems(matchingItems, sortOrder)
  const selecting = selectedIds !== null
  const selectedItems = selecting ? visibleItems.filter((item) => selectedIds.has(item.id)) : []
  const effectiveLayout = collection ? 'list' : layout
  const draftOpen = Boolean(draftId)
  const filterKey = `${view.type}:${view.id ?? ''}:${typeFilter}:${tagFilter}:${sortOrder}`

  const switchLayout = (next: 'gallery' | 'list') => {
    if (next === layout) return
    if (
      !showOpening &&
      loaded &&
      !draftOpen &&
      listRef.current &&
      window.matchMedia('(prefers-reduced-motion: no-preference)').matches
    ) {
      const records = listRef.current.querySelectorAll('.record')
      if (records.length) flipStateRef.current = Flip.getState(records)
    }
    setLayout(next)
  }

  useSlidingPill(directoryRef, 'button[aria-current="page"]', [
    loaded,
    showOpening,
    mobileNav,
    view.type,
    view.id,
    workspace.projects,
    workspace.collections,
    workspace.items.length,
  ])

  useSlidingPill(viewSwitchRef, 'button[aria-pressed="true"]', [
    loaded,
    showOpening,
    draftOpen,
    workspace.projects.length > 0,
    collection?.id,
    layout,
  ])

  useGSAP(
    () => {
      if (!loaded || showOpening || draftOpen) return
      const mm = gsap.matchMedia()
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        if (!workspaceStart.current?.querySelector('.record')) return
        gsap.fromTo(
          '.record',
          { autoAlpha: 0, y: 12 },
          {
            autoAlpha: 1,
            y: 0,
            duration: 0.36,
            ease: 'power3.out',
            stagger: { amount: 0.18, from: 'start' },
            clearProps: 'transform,opacity,visibility',
          },
        )
      })
      return () => mm.revert()
    },
    { scope: workspaceStart, dependencies: [loaded, showOpening, draftOpen, filterKey], revertOnUpdate: true },
  )

  useGSAP(
    () => {
      const state = flipStateRef.current
      flipStateRef.current = null
      if (!state || !loaded || showOpening || draftOpen) return
      if (!window.matchMedia('(prefers-reduced-motion: no-preference)').matches) return
      Flip.from(state, {
        duration: 0.45,
        ease: 'power3.inOut',
        absolute: false,
        nested: true,
        prune: true,
        clearProps: 'transform',
      })
    },
    { scope: workspaceStart, dependencies: [loaded, showOpening, draftOpen, effectiveLayout], revertOnUpdate: true },
  )

  useGSAP(
    () => {
      if (!loaded || !mobileNav) return
      const mm = gsap.matchMedia()
      mm.add('(max-width: 940px) and (prefers-reduced-motion: no-preference)', () => {
        if (!workspaceStart.current?.querySelector('#directory.expanded')) return
        gsap.fromTo(
          '#directory.expanded',
          { x: -24 },
          { x: 0, duration: 0.28, ease: 'power3.out', clearProps: 'transform' },
        )
      })
      return () => mm.revert()
    },
    { scope: workspaceStart, dependencies: [loaded, mobileNav], revertOnUpdate: true },
  )
  const filtering = Boolean(query.trim() || typeFilter !== 'all' || tagFilter)
  const exportName = query.trim() ? 'Search results' : filtering ? viewName + ' - filtered' : viewName
  const clearFilters = () => {
    setQuery('')
    setTypeFilter('all')
    setTagFilter('')
    resetSelection()
  }

  function resetSelection() {
    setSelectedIds((current) => (current === null ? null : new Set()))
    setBulkDestination('')
  }

  function exitSelection() {
    setSelectedIds(null)
    setBulkDestination('')
  }

  function toggleSelected(id: string) {
    setSelectedIds((current) => {
      if (current === null) return current
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  async function updateSelected(change: (data: Workspace, ids: Set<string>) => void, message: string) {
    if (busy || !selectedItems.length) return
    const ids = new Set(selectedItems.map((item) => item.id))
    const result = await persist((data) => {
      const committed = new Map(data.items.map((item) => [item.id, item]))
      if (selectedItems.some((item) => committed.get(item.id)?.updatedAt !== item.updatedAt)) {
        throw new Error(
          'Selected items changed or were deleted in another tab. Reload before applying the action.',
        )
      }
      change(data, ids)
    }, message)
    if (result) resetSelection()
  }

  async function applyBulkDestination() {
    if (!bulkDestination) return
    const [kind, ...parts] = bulkDestination.split(':')
    const id = parts.join(':')
    await updateSelected(
      (data, ids) => {
        if (kind === 'project') {
          if (!data.projects.some((project) => project.id === id))
            throw new Error('Project no longer exists.')
          const updatedAt = now()
          data.items = data.items.map((item) =>
            ids.has(item.id) && item.projectId !== id ? { ...item, projectId: id, updatedAt } : item,
          )
        } else {
          const target = data.collections.find((collection) => collection.id === id)
          if (!target) throw new Error('Collection no longer exists.')
          target.itemIds = [...new Set([...target.itemIds, ...ids])]
        }
      },
      kind === 'project' ? 'Selected items moved.' : 'Selected items added to collection.',
    )
  }

  async function deleteSelected() {
    const count = selectedItems.length
    if (
      !count ||
      !window.confirm(`Delete ${count} selected ${count === 1 ? 'item' : 'items'} and their history?`)
    )
      return
    await updateSelected(removeItems, 'Selected items deleted.')
  }

  function canLeave() {
    return !dirty || window.confirm('Discard unsaved changes?')
  }

  function changeTourStep(index: number) {
    setTourStep(index)
    setMobileNav(tourSteps[index].navigation && window.matchMedia('(max-width: 940px)').matches)
  }

  function replayIntro() {
    if (!navigate({ type: 'all' })) return
    setTourStep(null)
    setAgentOpen(false)
    setShowOpening(true)
    window.scrollTo(0, 0)
  }

  function startTour() {
    setShowOpening(false)
    changeTourStep(0)
  }

  function enterWorkspace() {
    const enter = () => {
      flushSync(() => {
        if (hasSeenTour()) setShowOpening(false)
        else startTour()
      })
      window.scrollTo(0, 0)
      if (hasSeenTour()) workspaceStart.current?.focus({ preventScroll: true })
    }
    if (document.startViewTransition && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      document.startViewTransition(enter)
    } else {
      enter()
    }
  }

  function changeSearch(value: string) {
    if (draft) {
      if (!canLeave()) return
      openDraft(null)
    }
    setShowOpening(false)
    resetSelection()
    setQuery(value)
  }

  function navigate(next: View) {
    if (!canLeave()) return false
    setShowOpening(false)
    setNotice('')
    setView(next)
    setQuery('')
    setTypeFilter('all')
    setTagFilter('')
    openDraft(null)
    exitSelection()
    setMobileNav(false)
    return true
  }

  function selectItem(item: Item) {
    if (draft?.id === item.id) return
    if (!canLeave()) return
    setShowOpening(false)
    setNotice('')
    editorSnapshot.current = item
    setDetailsOpen(true)
    openDraft({ ...item })
    setTags(item.tags.join(', '))
  }

  function startItem(type: Item['type']) {
    if (!canLeave()) return
    setShowOpening(false)
    setNotice('')
    exitSelection()
    const projectId = project?.id ?? workspace.projects[0]?.id
    if (!projectId) {
      setNameForm({ type: 'project', name: '' })
      return
    }
    editorSnapshot.current = null
    setDetailsOpen(true)
    openDraft({
      id: newId(),
      projectId,
      title: '',
      content: '',
      type,
      tags: [],
      versions: [],
      updatedAt: now(),
    })
    setTags('')
  }

  async function submitName(event: FormEvent) {
    event.preventDefault()
    if (!nameForm || !nameForm.name.trim()) return
    const form = nameForm
    const id = form.id ?? newId()
    if (!form.id && !canLeave()) return
    const result = await persist(
      (data) => {
        if (form.type === 'project') {
          const existing = data.projects.find((p) => p.id === id)
          if (existing) existing.name = form.name.trim()
          else if (form.id)
            throw new Error('This project was deleted in another tab. Reload before renaming.')
          else data.projects.push({ id, name: form.name.trim(), createdAt: now() })
        } else {
          const existing = data.collections.find((c) => c.id === id)
          if (existing) existing.name = form.name.trim()
          else if (form.id)
            throw new Error('This collection was deleted in another tab. Reload before renaming.')
          else data.collections.push({ id, name: form.name.trim(), itemIds: [] })
        }
      },
      form.id ? 'Name updated.' : 'Created.',
    )
    if (result) {
      setNameForm(null)
      setMobileNav(false)
      if (!form.id) {
        exitSelection()
        setView({ type: form.type, id })
        openDraft(null)
        setQuery('')
        setTypeFilter('all')
        setTagFilter('')
        setMobileNav(false)
      }
    }
  }

  async function deleteView() {
    if (!project && !collection) return
    if (
      !window.confirm(
        project ? 'Delete this project and every item it contains?' : 'Delete this collection?',
      )
    )
      return
    if (!canLeave()) return
    const result = await persist((data) => {
      if (project) removeProject(data, project.id)
      else data.collections = data.collections.filter((c) => c.id !== collection?.id)
    }, 'Deleted.')
    if (result) {
      setView({ type: 'all' })
      openDraft(null)
      exitSelection()
    }
  }

  async function submitItem(event: FormEvent) {
    event.preventDefault()
    await commitDraft()
  }

  async function commitDraft(duplicate = false) {
    if (busy || !draft || !draft.title.trim() || missingMedia) return
    const item = {
      ...draft,
      id: duplicate ? newId() : draft.id,
      title: draft.title.trim() + (duplicate ? ' (copy)' : ''),
      tags: [
        ...new Set(
          tags
            .split(',')
            .map((tag) => tag.trim())
            .filter(Boolean),
        ),
      ],
    }
    const snapshot = editorSnapshot.current
    const pendingVideos =
      pendingVideo && item.video === videoRefPrefix + pendingVideo.id
        ? { [pendingVideo.id]: pendingVideo.blob }
        : undefined
    const data = await persist(
      (data) => {
        if (!data.projects.some((p) => p.id === item.projectId))
          throw new Error('Project no longer exists.')
        if (snapshot && !duplicate) requireCurrentItem(data, snapshot)
        saveItem(data, item)
        if (collection) {
          const target = data.collections.find((c) => c.id === collection.id)
          if (target && !target.itemIds.includes(item.id)) target.itemIds.push(item.id)
        }
      },
      duplicate ? 'Copy saved locally.' : 'Saved locally.',
      pendingVideos,
    )
    const saved = data?.items.find((i) => i.id === item.id)
    if (saved) {
      editorSnapshot.current = saved
      openDraft(saved)
      setTags(saved.tags.join(', '))
    }
  }

  async function deleteDraft() {
    if (!draft || !window.confirm('Delete this item and its history?')) return
    if (await persist((data) => removeItem(data, draft.id), 'Item deleted.')) openDraft(null)
  }

  async function toggleMembership(id: string, included: boolean) {
    if (!savedDraft) return
    await persist((data) => {
      const target = data.collections.find((c) => c.id === id)
      if (target)
        target.itemIds = included
          ? [...new Set([...target.itemIds, savedDraft.id])]
          : target.itemIds.filter((itemId) => itemId !== savedDraft.id)
    }, 'Collection updated.')
  }

  async function moveItem(id: string, direction: number) {
    if (!collection) return
    await persist((data) => {
      const target = data.collections.find((c) => c.id === collection.id)
      if (!target) return
      const index = target.itemIds.indexOf(id)
      const to = index + direction
      if (index >= 0 && to >= 0 && to < target.itemIds.length) {
        ;[target.itemIds[index], target.itemIds[to]] = [target.itemIds[to], target.itemIds[index]]
      }
    }, 'Collection order updated.')
  }

  async function uploadVideo(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget
    const file = input.files?.[0]
    input.value = ''
    if (!file || !draft || readingVideo) return
    setReadingVideo(true)
    setNotice('')
    try {
      const { blob, poster } = await prepareVideo(file)
      if (input.isConnected) {
        const videoId = newId()
        const ref = videoRefPrefix + videoId
        setPendingVideo({ id: videoId, blob })
        setDraft((current) => (current?.id === draft.id ? { ...current, video: ref, poster } : current))
        setNotice('Video ready. Save to keep it on this device.')
      }
    } catch (error) {
      if (input.isConnected) setNotice(error instanceof Error ? error.message : 'Could not read video.')
    } finally {
      setReadingVideo(false)
    }
  }

  function uploadImage(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget
    const file = input.files?.[0]
    input.value = ''
    if (!file || !draft) return
    if (file.size > 15 * 1024 * 1024) {
      setNotice('Choose an image smaller than 15 MB.')
      return
    }
    const id = draft.id
    const reader = new FileReader()
    reader.onload = () => {
      const image = reader.result
      if (validImage(image)) {
        setDraft((current) => (current?.id === id ? { ...current, image } : current))
        setNotice('')
      } else setNotice('Choose a PNG, JPEG, GIF, WebP or AVIF image.')
    }
    reader.onerror = () => setNotice('Could not read image.')
    reader.readAsDataURL(file)
  }

  async function exportBackup() {
    if (busy) return
    setBusy(true)
    try {
      const { backup, skippedVideos } = await repository.exportBackup()
      download('project-v-backup.json', JSON.stringify(backup, null, 2), 'application/json')
      if (skippedVideos > 0) {
        setNotice(
          `Backup exported (${skippedVideos} ${skippedVideos === 1 ? 'video' : 'videos'} over 50 MB omitted from JSON; download large clips from the editor).`,
        )
      }
    } catch (error) {
      setNotice('Export failed: ' + (error instanceof Error ? error.message : String(error)))
    } finally {
      setBusy(false)
    }
  }

  async function importBackup(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    try {
      const data = parseBackup(await file.text())
      if (!window.confirm('Replace the entire local workspace with this backup?')) return
      if (!canLeave()) return
      const result = await persist(
        (current) => Object.assign(current, data),
        'Backup imported.',
        undefined,
        new Set(),
      )
      if (result) {
        undoStackRef.current = []
        setUndoStack([])
        setPendingActions([])
        openDraft(null)
        exitSelection()
        setView({ type: 'all' })
        setMobileNav(false)
        setQuery('')
        setTagFilter('')
        setTypeFilter('all')
      }
    } catch (error) {
      setNotice('Import failed: ' + (error instanceof Error ? error.message : String(error)))
    }
  }

  if (!loaded)
    return (
      <div className="loading" role="status">
        <Mark />
        {notice || 'Opening your library…'}
      </div>
    )

  const kind = project ? 'project' : 'collection'
  const formats = { prompt: Sparkles, note: FileText, image: ImageIcon, video: Video }
  const empty = !visibleItems.length
  const activeVideo =
    draft?.type === 'video' && draft.video
      ? !isVideoRef(draft.video)
        ? {
            url: draft.video,
            mime: draft.video.startsWith('data:video/mp4') ? 'video/mp4' : 'video/webm',
          }
        : loadedVideo?.key === draft.video
          ? { url: loadedVideo.url, mime: loadedVideo.mime }
          : null
      : null

  const storageRatio =
    storageEstimate?.quota && storageEstimate.quota > 0
      ? Math.min(1, storageEstimate.usage / storageEstimate.quota)
      : null

  return (
    <>
      <FilmGrain />
      {showOpening && <Introduction enter={enterWorkspace} />}
      <main className="studio" ref={workspaceStart} tabIndex={-1}>
        <header className="masthead">
          <button
            ref={mobileMenu}
            className="menu"
            aria-label="Toggle navigation"
            aria-expanded={mobileNav}
            aria-controls="directory"
            data-tour="navigation"
            onClick={() => setMobileNav(!mobileNav)}
          >
            {mobileNav ? <X /> : <Menu />}
          </button>
          <button className="wordmark" aria-label="Project V" onClick={() => navigate({ type: 'all' })}>
            <Mark /> <span>Project V</span>
          </button>
          <div className="search" data-tour="search">
            <Search size={18} aria-hidden="true" />
            <input
              id="global-search"
              name="query"
              type="search"
              autoComplete="off"
              ref={search}
              aria-label="Global search"
              placeholder="Search your library"
              value={query}
              onChange={(e) => changeSearch(e.target.value)}
            />
            {query ? (
              <button aria-label="Clear search" onClick={() => changeSearch('')}>
                <X size={17} />
              </button>
            ) : (
              <kbd>Ctrl K</kbd>
            )}
          </div>
          <div className="utility" data-tour="backup">
            <span className="local">
              <Monitor size={15} /> On this device
            </span>
            <button
              ref={agentButton}
              className="agent-trigger"
              aria-label={
                pendingActions.length > 0
                  ? `Agent console (${pendingActions.length} pending)`
                  : 'Agent console'
              }
              aria-expanded={agentOpen}
              aria-controls="agent-console"
              title="Agent console"
              onClick={() => setAgentOpen((open) => !open)}
            >
              <Bot size={18} aria-hidden="true" />
              <span className="agent-trigger-label">Agent</span>
              {pendingActions.length > 0 && (
                <span className="agent-badge" aria-hidden="true">
                  {pendingActions.length}
                </span>
              )}
            </button>
            <button
              aria-label="Replay introduction"
              title="Replay introduction"
              onClick={replayIntro}
              disabled={busy}
            >
              <Clapperboard size={18} />
            </button>
            <ThemeToggle />
            <button aria-label="Guided tour" title="Guided tour" onClick={startTour} disabled={busy}>
              <Compass size={19} />
            </button>
            <button
              aria-label="Export backup"
              title="Export backup"
              disabled={busy}
              onClick={() => void exportBackup()}
            >
              <Download size={18} />
            </button>
            <button
              aria-label="Import backup"
              title="Import backup"
              disabled={busy}
              onClick={() => importInput.current?.click()}
            >
              <Upload size={18} />
            </button>
            <input
              id="import-backup"
              name="backup"
              ref={importInput}
              type="file"
              accept="application/json,.json"
              hidden
              onChange={importBackup}
            />
          </div>
        </header>
        {mobileNav && (
          <button className="scrim" aria-label="Close navigation" onClick={() => setMobileNav(false)} />
        )}
        <nav ref={directoryRef} id="directory" aria-label="Library" className={mobileNav ? 'expanded' : ''}>
          <button
            aria-current={view.type === 'all' ? 'page' : undefined}
            onClick={() => navigate({ type: 'all' })}
          >
            <Archive size={16} /> All items <small>{workspace.items.length}</small>
          </button>
          {(['project', 'collection'] as const).map((type) => (
            <section key={type} data-tour={type + 's'}>
              <div className="group-label">
                <h2>{type === 'project' ? 'Projects' : 'Collections'}</h2>
                <button
                  disabled={busy}
                  aria-label={'New ' + type}
                  title={'New ' + type}
                  onClick={() => setNameForm({ type, name: '' })}
                >
                  <Plus size={17} />
                </button>
              </div>
              {(type === 'project' ? workspace.projects : workspace.collections).map((entry) => (
                <button
                  key={entry.id}
                  title={entry.name}
                  aria-current={view.type === type && view.id === entry.id ? 'page' : undefined}
                  onClick={() => navigate({ type, id: entry.id })}
                >
                  {type === 'project' ? <Folder size={16} /> : <Layers size={16} />}
                  <span>{entry.name}</span>
                  <small>
                    {'itemIds' in entry
                      ? entry.itemIds.length
                      : workspace.items.filter((item) => item.projectId === entry.id).length}
                  </small>
                </button>
              ))}
            </section>
          ))}
          {storageEstimate && (
            <div
              className={'storage-status mono' + (storageRatio !== null && storageRatio >= 0.8 ? ' warn' : '')}
              title="Estimated browser storage used on this device"
            >
              {storageRatio !== null && (
                <span className="storage-meter" aria-hidden="true">
                  <span style={{ width: `${Math.max(2, Math.round(storageRatio * 100))}%` }} />
                </span>
              )}
              <span>
                {formatBytes(storageEstimate.usage)}
                {storageEstimate.quota ? ` / ${formatBytes(storageEstimate.quota)}` : ' used'}
              </span>
            </div>
          )}
        </nav>
        {nameForm && (
          <dialog
            ref={nameDialog}
            className="naming"
            aria-labelledby="name-label"
            onCancel={() => setNameForm(null)}
          >
            <form onSubmit={submitName} aria-label={nameForm.id ? 'Rename' : 'Create'}>
              <label id="name-label" htmlFor="name">
                {nameForm.id ? 'Rename' : 'New'} {nameForm.type}
              </label>
              <input
                id="name"
                name="name"
                autoComplete="off"
                required
                value={nameForm.name}
                readOnly={busy}
                placeholder={nameForm.type === 'project' ? 'Project name' : 'Collection name'}
                onChange={(e) => setNameForm({ ...nameForm, name: e.target.value })}
              />
              <button type="button" disabled={busy} onClick={() => setNameForm(null)}>
                Cancel
              </button>
              <button type="submit" className="primary" disabled={busy || !nameForm.name.trim()}>
                Save
              </button>
              {notice.startsWith('Could not') && (
                <p className="error" role="status">
                  {notice}
                </p>
              )}
            </form>
          </dialog>
        )}
        {!nameForm && (
          <p
            role="status"
            className={
              'notice' + (/failed|Could not|Choose an|Import failed/.test(notice) ? ' error' : '')
            }
          >
            {notice}
          </p>
        )}

        {!draft && (
          <section className="library" aria-label="Items">
            <div className="library-title" data-tour="workspace">
              <div>
                <h1>{query.trim() ? 'Search results' : viewName}</h1>
                {!empty && (
                  <span className="count mono">
                    {visibleItems.length} {visibleItems.length === 1 ? 'item' : 'items'}
                  </span>
                )}
              </div>
              {workspace.projects.length > 0 && !selecting && (
                <div className="create" data-tour="create">
                  {(Object.keys(formats) as Item['type'][]).map((type) => {
                    const Icon = formats[type]
                    const button = (
                      <button
                        key={type}
                        className={type === 'prompt' ? 'primary' : undefined}
                        disabled={busy}
                        onClick={() => startItem(type)}
                      >
                        <Icon size={17} />
                        {type[0].toUpperCase() + type.slice(1)}
                      </button>
                    )
                    return type === 'prompt' ? (
                      <Magnetic key={type} strength={0.22}>
                        {button}
                      </Magnetic>
                    ) : (
                      button
                    )
                  })}
                </div>
              )}
            </div>
            {(workspace.projects.length > 0 || collection) && (
              <div className="library-controls">
                <div className="filters">
                  <select
                    id="filter-type"
                    name="type"
                    aria-label="Filter item type"
                    value={typeFilter}
                    onChange={(e) => {
                      resetSelection()
                      setTypeFilter(e.target.value)
                    }}
                  >
                    <option value="all">All types</option>
                    <option value="prompt">Prompts</option>
                    <option value="note">Notes</option>
                    <option value="image">Images</option>
                    <option value="video">Videos</option>
                  </select>
                  <select
                    id="filter-tag"
                    name="tag"
                    aria-label="Filter tag"
                    value={tagFilter}
                    onChange={(e) => {
                      resetSelection()
                      setTagFilter(e.target.value)
                    }}
                  >
                    <option value="">All tags</option>
                    {allTags.map((tag) => (
                      <option key={tag}>{tag}</option>
                    ))}
                  </select>
                  {!orderedCollection && (
                    <select
                      id="sort-items"
                      name="sort"
                      aria-label="Sort items"
                      value={sortOrder}
                      onChange={(e) => setSortOrder(e.target.value as ItemSort)}
                    >
                      <option value="recent">Recently updated</option>
                      <option value="oldest">Oldest updated</option>
                      <option value="title-asc">Title A–Z</option>
                      <option value="title-desc">Title Z–A</option>
                    </select>
                  )}
                  {!collection && (
                    <div ref={viewSwitchRef} className="view-switch" aria-label="Library layout" role="group">
                      <button
                        className="icon-button"
                        aria-label="Gallery view"
                        aria-pressed={layout === 'gallery'}
                        onClick={() => switchLayout('gallery')}
                      >
                        <LayoutGrid size={17} />
                      </button>
                      <button
                        className="icon-button"
                        aria-label="List view"
                        aria-pressed={layout === 'list'}
                        onClick={() => switchLayout('list')}
                      >
                        <List size={18} />
                      </button>
                    </div>
                  )}
                </div>
                <div className="manage">
                  {(project || collection) && !selecting && (
                    <>
                      <button
                        disabled={busy}
                        onClick={() => setNameForm({ type: kind, id: view.id, name: viewName })}
                      >
                        Rename
                      </button>
                      <button disabled={busy} className="danger" onClick={deleteView}>
                        Delete
                      </button>
                    </>
                  )}
                  {(!empty || selecting) && (
                    <button
                      disabled={busy}
                      aria-pressed={selecting}
                      aria-label={selecting ? 'Done selecting' : 'Select items'}
                      onClick={() => (selecting ? exitSelection() : setSelectedIds(new Set()))}
                    >
                      <ListChecks size={17} />
                      {selecting ? 'Done' : 'Select'}
                    </button>
                  )}
                  {!empty && !selecting && (
                    <button
                      onClick={() =>
                        download(
                          exportName + '.md',
                          contextPack(exportName, visibleItems, workspace),
                          'text/markdown',
                        )
                      }
                    >
                      <Download size={16} /> Context pack
                    </button>
                  )}
                </div>
              </div>
            )}
            {selecting && (
              <div className="bulk-actions" role="group" aria-label="Selected item actions">
                <div className="bulk-selection">
                  <strong aria-live="polite">{selectedItems.length} selected</strong>
                  <button
                    aria-label="Select all visible"
                    disabled={busy || !visibleItems.length}
                    onClick={() => setSelectedIds(new Set(visibleItems.map((item) => item.id)))}
                  >
                    Select all
                  </button>
                  <button
                    aria-label="Clear selection"
                    disabled={busy || !selectedItems.length}
                    onClick={resetSelection}
                  >
                    Clear
                  </button>
                </div>
                <div className="bulk-destination">
                  <select
                    id="bulk-destination"
                    name="destination"
                    aria-label="Bulk destination"
                    value={bulkDestination}
                    disabled={busy || !selectedItems.length}
                    onChange={(e) => setBulkDestination(e.target.value)}
                  >
                    <option value="">Move or add…</option>
                    <optgroup label="Move to project">
                      {workspace.projects.map((entry) => (
                        <option key={entry.id} value={'project:' + entry.id}>
                          Move to {entry.name}
                        </option>
                      ))}
                    </optgroup>
                    {workspace.collections.length > 0 && (
                      <optgroup label="Add to collection">
                        {workspace.collections.map((entry) => (
                          <option key={entry.id} value={'collection:' + entry.id}>
                            Add to {entry.name}
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                  <button
                    className="primary"
                    disabled={busy || !selectedItems.length || !bulkDestination}
                    onClick={applyBulkDestination}
                  >
                    Apply
                  </button>
                </div>
                <div className="bulk-export">
                  <button
                    disabled={busy || !selectedItems.length}
                    onClick={() =>
                      download(
                        exportName + ' - selected.md',
                        contextPack(exportName + ' - selected', selectedItems, workspace),
                        'text/markdown',
                      )
                    }
                  >
                    <Download size={16} /> Export selected
                  </button>
                  <button
                    className="danger"
                    disabled={busy || !selectedItems.length}
                    onClick={deleteSelected}
                  >
                    Delete selected
                  </button>
                </div>
              </div>
            )}
            <SpotlightList listRef={listRef} className={'item-list ' + effectiveLayout}>
              {visibleItems.map((item, index) => {
                const Icon = formats[item.type]
                const chosen = selectedIds?.has(item.id)
                const media =
                  item.type === 'image' ? item.image : item.type === 'video' ? item.poster : undefined
                return (
                  <div
                    key={item.id}
                    className={
                      'record spotlight-card' +
                      (chosen ? ' chosen' : '') +
                      (highlightedIds.has(item.id) ? ' agent-updated' : '')
                    }
                  >
                    {orderedCollection && (
                      <span className="mono position">{String(index + 1).padStart(2, '0')}</span>
                    )}
                    <button
                      className={'item-select ' + item.type}
                      disabled={selecting && busy}
                      aria-pressed={selecting ? !!chosen : undefined}
                      onClick={() => (selecting ? toggleSelected(item.id) : selectItem(item))}
                    >
                      <span className="sr-only">{selecting ? 'Select' : 'Open'}</span>
                      <span className="cover">
                        {media ? (
                          <img src={media} alt="" loading="lazy" />
                        ) : effectiveLayout === 'list' ? (
                          <Icon size={23} />
                        ) : null}
                        {effectiveLayout === 'gallery' && (
                          <span
                            className={'cover-badge mono' + (media ? ' on-media' : '')}
                            aria-hidden="true"
                          >
                            <Icon size={12} /> {item.type}
                          </span>
                        )}
                        {!media && effectiveLayout === 'gallery' && (
                          <span className="cover-copy">{item.content || item.title}</span>
                        )}
                        {item.type === 'video' && (
                          <Play size={18} fill="currentColor" className="play" />
                        )}
                      </span>
                      <span className="record-info">
                        <span className="record-type">
                          <Icon size={14} /> {item.type} <span> / </span>
                          {workspace.projects.find((p) => p.id === item.projectId)?.name}
                        </span>
                        <strong>{item.title}</strong>
                        {effectiveLayout === 'list' && <span className="excerpt">{item.content}</span>}
                      </span>
                      <span className="record-meta">
                        <span className="tags">
                          {item.tags.slice(0, 3).map((tag) => (
                            <span key={tag}>{tag}</span>
                          ))}
                        </span>
                        <time dateTime={item.updatedAt}>
                          {new Date(item.updatedAt).toLocaleDateString(undefined, {
                            month: 'short',
                            day: 'numeric',
                          })}
                        </time>
                      </span>
                      {selecting ? (
                        <span className="tick">{chosen && <Check size={16} />}</span>
                      ) : (
                        <ArrowUpRight className="record-open" size={18} />
                      )}
                    </button>
                    {collection && orderedCollection && !selecting && (
                      <div className="order-controls">
                        <button
                          aria-label={'Move ' + item.title + ' up'}
                          disabled={busy || collection.itemIds[0] === item.id}
                          onClick={() => moveItem(item.id, -1)}
                        >
                          <ArrowUp size={15} />
                        </button>
                        <button
                          aria-label={'Move ' + item.title + ' down'}
                          disabled={busy || collection.itemIds.at(-1) === item.id}
                          onClick={() => moveItem(item.id, 1)}
                        >
                          <ArrowDown size={15} />
                        </button>
                      </div>
                    )}
                  </div>
                )
              })}
            </SpotlightList>
            {empty && (
              <div className={'empty' + (filtering ? ' filtered' : '')} data-tour="first-project">
                {!filtering && (
                  <TiltCard maxTilt={5} className="prints-tilt">
                    <div className="prints" aria-hidden="true">
                      {[0, 1, 2].map((index) => (
                        <div className={'print photo-' + index} key={index} />
                      ))}
                    </div>
                  </TiltCard>
                )}
                <div>
                  <h2>
                    {filtering
                      ? 'No matching items'
                      : !workspace.projects.length
                        ? 'Start with a project'
                        : collection
                          ? 'Collect your favorites'
                          : 'Ready for your first idea'}
                  </h2>
                  <p>
                    {filtering
                      ? 'Try a different search or clear your filters.'
                      : !workspace.projects.length
                        ? 'Create a project to keep your prompts, notes, images and videos together on this device.'
                        : collection
                          ? 'Open any saved item and add it here from Details, or select several in your library.'
                          : 'Choose a format above to add something to this project.'}
                  </p>
                  <div className="empty-actions">
                    {filtering ? (
                      <button className="primary" onClick={clearFilters}>
                        Clear filters
                      </button>
                    ) : !workspace.projects.length ? (
                      <>
                        <button
                          className="primary"
                          disabled={busy}
                          onClick={() => setNameForm({ type: 'project', name: '' })}
                        >
                          Create project <ArrowRight size={17} />
                        </button>
                        {tourStep === null && <button onClick={startTour}>Take guided tour</button>}
                      </>
                    ) : collection ? (
                      <button className="primary" onClick={() => navigate({ type: 'all' })}>
                        Browse library <ArrowRight size={17} />
                      </button>
                    ) : (
                      <button className="primary" onClick={() => startItem('prompt')}>
                        Write a prompt <ArrowRight size={17} />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </section>
        )}
        {draft && (
          <section className="editor" aria-label="Item editor">
            <form
              onSubmit={submitItem}
              onKeyDown={(event) => {
                if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
                  event.preventDefault()
                  if (!busy) event.currentTarget.requestSubmit()
                }
              }}
            >
              <div className="editor-heading" ref={editorHeading} data-tour="editor">
                <button
                  type="button"
                  className="editor-back"
                  aria-label="Close editor"
                  onClick={() => {
                    if (canLeave()) openDraft(null)
                  }}
                >
                  <ArrowLeft size={18} /> <span>Close editor</span>
                </button>
                <span className="editor-heading-title mono">
                  {savedDraft ? 'Editing' : 'New'} {draft.type}
                </span>
                <div className="editor-heading-actions">
                  <button
                    type="button"
                    className="details-toggle"
                    aria-label="Item details"
                    aria-expanded={detailsOpen}
                    aria-controls="inspector"
                    title={detailsOpen ? 'Hide item details' : 'Show item details'}
                    onClick={() => setDetailsOpen(!detailsOpen)}
                  >
                    <PanelRight size={17} />
                  </button>
                  <small>{busy ? 'Saving…' : dirty ? 'Unsaved changes' : 'Saved locally'}</small>
                  <button
                    type="submit"
                    className="primary"
                    disabled={busy || !draft.title.trim() || missingMedia}
                  >
                    <Check size={16} /> Save {draft.type}
                  </button>
                </div>
              </div>
              <div className="editor-layout">
                <div className="editor-document">
                  <label className="sr-only" htmlFor="item-title">
                    Title
                  </label>
                  <textarea
                    id="item-title"
                    name="title"
                    autoComplete="off"
                    ref={editorTitle}
                    required
                    readOnly={busy}
                    rows={1}
                    value={draft.title}
                    placeholder={'Untitled ' + draft.type}
                    onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                  />
                  {draft.type === 'image' && (
                    <div className="image-field">
                      <label htmlFor="image-upload">Reference image</label>
                      <div className="video-picker">
                        <Upload size={18} />
                        {draft.image ? 'Replace image' : 'Choose image'}
                        <input
                          id="image-upload"
                          name="image"
                          type="file"
                          disabled={busy}
                          accept="image/png,image/jpeg,image/gif,image/webp,image/avif"
                          onChange={uploadImage}
                        />
                      </div>
                      {draft.image && (
                        <img
                          className="reference-image"
                          src={draft.image}
                          alt={draft.title || 'Reference preview'}
                        />
                      )}
                    </div>
                  )}
                  {draft.type === 'video' && (
                    <div className="image-field">
                      <label htmlFor="video-upload">Reference video</label>
                      <div className="video-picker">
                        <Upload size={16} aria-hidden="true" />
                        <span id="video-action">{draft.video ? 'Replace video' : 'Choose video'}</span>
                        <input
                          id="video-upload"
                          name="video"
                          type="file"
                          accept="video/mp4,video/webm"
                          aria-describedby="video-action video-help"
                          disabled={busy || readingVideo}
                          onChange={uploadVideo}
                        />
                      </div>
                      <small id="video-help" aria-live="polite">
                        {readingVideo
                          ? 'Preparing video…'
                          : 'MP4 or WebM, up to 1 GB. Stored on this device.'}
                      </small>
                      {draft.video && activeVideo && (
                        <>
                          <video
                            className="reference-video"
                            controls
                            playsInline
                            preload="metadata"
                            aria-label={draft.title || 'Video preview'}
                            poster={draft.poster}
                            src={activeVideo.url}
                            onError={() =>
                              setNotice(
                                'Could not play this video in this browser. Download the original to open it elsewhere.',
                              )
                            }
                          />
                          <a
                            className="clip-download"
                            href={activeVideo.url}
                            download={
                              (draft.title.trim() || 'reference') +
                              (activeVideo.mime === 'video/mp4' ? '.mp4' : '.webm')
                            }
                          >
                            <Download size={15} /> Download original
                          </a>
                        </>
                      )}
                    </div>
                  )}
                  <label htmlFor="item-content">
                    {draft.type === 'image' || draft.type === 'video' ? 'Description' : 'Content'}
                  </label>
                  <textarea
                    id="item-content"
                    name="content"
                    readOnly={busy}
                    rows={8}
                    placeholder={draft.type === 'prompt' ? 'Write your prompt…' : 'Add your notes…'}
                    value={draft.content}
                    onChange={(e) => setDraft({ ...draft, content: e.target.value })}
                  />
                </div>
                <aside
                  id="inspector"
                  hidden={!detailsOpen}
                  className="editor-inspector"
                  aria-label="Item details"
                >
                  <h2>Details</h2>
                  <label htmlFor="item-project">Project</label>
                  <select
                    id="item-project"
                    name="projectId"
                    disabled={busy}
                    value={draft.projectId}
                    onChange={(e) => setDraft({ ...draft, projectId: e.target.value })}
                  >
                    {workspace.projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                  <label htmlFor="item-tags">Tags (comma separated)</label>
                  <input
                    id="item-tags"
                    name="tags"
                    autoComplete="off"
                    readOnly={busy}
                    placeholder="lighting, character"
                    value={tags}
                    onChange={(e) => setTags(e.target.value)}
                  />
                  {savedDraft && workspace.collections.length > 0 && (
                    <div className="editor-section">
                      <h2>Collections</h2>
                      {workspace.collections.map((c) => (
                        <label className="checkbox-label" key={c.id}>
                          <input
                            id={'collection-member-' + c.id}
                            name={'collection-' + c.id}
                            type="checkbox"
                            disabled={busy}
                            checked={c.itemIds.includes(savedDraft.id)}
                            onChange={(e) => toggleMembership(c.id, e.target.checked)}
                          />
                          {c.name}
                        </label>
                      ))}
                    </div>
                  )}
                  {savedDraft?.type === 'prompt' && (
                    <div className="editor-section">
                      <h2>Version history</h2>
                      {savedDraft.versions.length === 0 && (
                        <p className="history-empty">History starts after the first save.</p>
                      )}
                      {[...savedDraft.versions].reverse().map((v, index) => (
                        <div className="version" key={v.id}>
                          <div>
                            <strong>Version {savedDraft.versions.length - index}</strong>
                            <small>{new Date(v.savedAt).toLocaleString()}</small>
                            <p>{v.content}</p>
                          </div>
                          <button
                            type="button"
                            disabled={index === 0 || busy}
                            onClick={async () => {
                              if (canLeave()) {
                                const snapshot = editorSnapshot.current ?? savedDraft
                                const data = await persist((data) => {
                                  requireCurrentItem(data, snapshot)
                                  saveItem(data, {
                                    ...savedDraft,
                                    content: v.content,
                                  })
                                }, 'Version restored.')
                                const restored = data?.items.find((item) => item.id === savedDraft.id)
                                if (restored) {
                                  editorSnapshot.current = restored
                                  openDraft(restored)
                                  setTags(restored.tags.join(', '))
                                }
                              }
                            }}
                          >
                            {index === 0 ? 'Latest' : 'Restore'}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="editor-tools">
                    {savedDraft && (
                      <button
                        type="button"
                        disabled={busy || !draft.title.trim() || missingMedia}
                        onClick={() => void commitDraft(true)}
                      >
                        <CopyPlus size={16} /> Duplicate
                      </button>
                    )}
                    {draft.type !== 'image' && draft.type !== 'video' && (
                      <button
                        type="button"
                        disabled={!draft.content.trim()}
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(draft.content)
                            setNotice('Copied to clipboard.')
                          } catch {
                            setNotice('Could not copy. Select the content and copy it manually.')
                          }
                        }}
                      >
                        <Copy size={16} /> Copy
                      </button>
                    )}
                    {savedDraft && (
                      <button type="button" className="danger" disabled={busy} onClick={deleteDraft}>
                        Delete
                      </button>
                    )}
                  </div>
                </aside>
              </div>
            </form>
          </section>
        )}
        {agentOpen && (
          <AgentConsole
            mode={agentMode}
            webMcpAvailable={webMcpAvailable}
            pending={pendingActions}
            log={agentLog}
            undoCount={undoStack.length}
            lastUndoLabel={undoStack[0]?.label}
            busy={busy}
            onModeChange={changeAgentMode}
            onAccept={(id) => void acceptPending(id)}
            onReject={rejectPending}
            onAcceptAll={() => void acceptAllPending()}
            onRejectAll={rejectAllPending}
            onUndo={() => void undoAgent()}
            onPlayground={(action) => void runPlayground(action)}
            onCopyGuide={() => void copyToolGuide()}
            onClearLog={() => setAgentLog([])}
            onClose={() => {
              setAgentOpen(false)
              window.requestAnimationFrame(() => agentButton.current?.focus())
            }}
          />
        )}
      </main>
      {tourStep !== null && (
        <GuidedTour
          index={tourStep}
          hasProjects={workspace.projects.length > 0}
          editing={Boolean(draft)}
          navigationOpen={mobileNav}
          formOpen={Boolean(nameForm)}
          onStep={changeTourStep}
          onDismiss={dismissTour}
        />
      )}
    </>
  )
}

export default App
