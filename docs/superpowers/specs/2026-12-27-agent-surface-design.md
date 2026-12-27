# Project V — Browser Agent Surface & Agent Console Design

**Date:** 2026-12-27
**Status:** Approved by owner (design approved in chat)

## Goal

Make Project V directly usable by browser AI agents via WebMCP (`document.modelContext` with `navigator.modelContext` fallback) and a typed `window.projectV` bridge, paired with user-controlled permission modes (defaulting to `review` for new users) and a tactile **Agent Console** drawer for inspecting activity, approving or rejecting staged edits, undoing committed changes, and trying example agent workflows interactively.

## Non-Goals

- No backend, cloud sync, authentication, external API keys, or LLM calls inside the app.
- No binary image/video mutation through agent tools (`image`/`video`/`poster` bytes stay protected).
- No IndexedDB schema version bump (`v2` stays unchanged); activity log, review queue, and Undo stack are in-memory for the active session, and only the permission mode persists in `localStorage`.
- No new runtime or dev dependencies.

## Architecture & Module Boundaries

| File | Responsibility |
| --- | --- |
| `src/agent/policy.ts` | Permission mode union (`'off' \| 'read-only' \| 'review' \| 'co-pilot' \| 'full'`), `localStorage` persistence (`project-v-agent-mode-v1`, default `'review'`), and `decideAction(mode, kind)`. |
| `src/agent/tools.ts` | Typed JSON-Schema tool definitions (`annotations.readOnlyHint`, `annotations.destructiveHint`), runtime argument validation, human-readable summaries/diff snippets, and pure workspace mutation builders reusing `src/types/workspace.ts` and `src/db/portable.ts`. |
| `src/agent/bridge.ts` | Registers/unregisters active tools on WebMCP (`document.modelContext ?? navigator.modelContext`) and mounts a read-safe `window.projectV` facade (`listTools`, `callTool`, `getMode`, `getState`). |
| `src/AgentConsole.tsx` + `src/AgentConsole.css` | Accessible slide-over drawer matching Project V's warm paper, night charcoal, and brick-red design tokens. |
| `src/db/workspace.ts` | Adds optional `protectedVideoIds?: ReadonlySet<string>` to `repository.update` so orphaned `idb-video:` Blobs referenced by Undo snapshots are preserved until evicted. |
| `src/App.tsx` | Holds agent session state (mode, activity entries, pending review queue, bounded Undo stack of 10 snapshots, recently-changed highlight IDs), wires `bridge.ts`, renders masthead Agent button + `AgentConsole`. |

### Security Invariant

`window.projectV` never exposes a mode-mutation function (`setMode` does not exist on the global object or WebMCP tools). Only human interaction inside `AgentConsole` can change the permission mode.

`window.projectV.getState()` exposes only counts, current view, mode, pending count, and undo availability — never raw binary media URLs or sensitive backup dumps.

## Permission Matrix

| Mode | Read tools + `navigate_view` | Write tools (`destructiveHint: false`) | Destructive tools (`destructiveHint: true`) | WebMCP Registration |
| --- | --- | --- | --- | --- |
| `off` | `deny` | `deny` | `deny` | Unregistered |
| `read-only` | `allow` | `deny` | `deny` | Registered (read + navigate only) |
| `review` *(default)* | `allow` | `stage` | `stage` | Registered |
| `co-pilot` | `allow` | `allow` | `stage` | Registered |
| `full` | `allow` | `allow` | `allow` | Registered |

`callTool` returns one of:
- `{ status: 'ok', tool, summary, data? }`
- `{ status: 'pending_review', tool, requestId, summary }`
- `{ status: 'denied', tool, error }`
- `{ status: 'error', tool, error }`

## Tool Catalog

### Read tools (`readOnlyHint: true`)
1. `list_workspace` — Projects (id, name, itemCount), collections (id, name, itemCount), tags, and total counts. No binary payloads.
2. `search_items` — `{ query?, projectId?, collectionId?, type?, tag?, sort?, limit? }` returning compact metadata and truncated excerpts (`<= 240` chars), omitting `image`/`video`/`poster`.
3. `get_item` — `{ itemId }` returning full text fields, tags, versions (count + entries), collection IDs, `hasImage`, `hasVideo`, and `videoStorage` (`'inline' | 'local-blob' | null`).
4. `export_context_pack` — `{ name?, itemIds?, collectionId?, projectId? }` returning Markdown via `contextPack`. For inline image/video items, omits raw base64 unless `includeMedia` is explicitly `true` (default `false`) so agent context windows are never flooded.
5. `navigate_view` — `{ view: 'all' | 'project' | 'collection', id?, itemId? }` navigating the active workspace view or opening an item (respecting unsaved-draft confirmation when switching away from a dirty editor).

### Write tools (`destructiveHint: false`)
6. `create_project` — `{ name }`
7. `create_collection` — `{ name, itemIds? }`
8. `save_item` — `{ id?, projectId, type?: 'prompt' | 'note', title, content, tags?, collectionIds? }`. When editing an existing `image` or `video` item, preserves `image`, `video`, `poster`, and original `type`, updating only `projectId`, `title`, `content`, `tags`, and optional `collectionIds`.
9. `update_collection_items` — `{ collectionId, addItemIds?, removeItemIds?, orderedItemIds? }`

### Destructive tools (`destructiveHint: true`)
10. `delete_items` — `{ itemIds }`
11. `delete_project` — `{ projectId }`
12. `delete_collection` — `{ collectionId }`

## Review Queue, Video-Safe Undo & Playground

- **Staging (`stage`):** Generates a `requestId`, computes a human-readable summary and optional `before`/`after` text snippet (for `save_item` edits), stores the validated tool call in the pending queue, opens no blocking `window.confirm`, and returns `{ status: 'pending_review', requestId, summary }`.
- **Accept / Reject:** Accepting re-runs the tool handler inside `repository.update` against the latest committed IndexedDB state so concurrent cross-tab edits or deleted targets fail cleanly without corrupting data. Supports **Accept**, **Reject**, **Accept all**, and **Reject all**.
- **Undo (max 10 snapshots):** Before committing any agent mutation (direct or accepted), capture the previous `Workspace` snapshot. Calling **Undo** writes that snapshot back inside `repository.update` while passing all `idb-video:` IDs referenced by the remaining Undo stack as `protectedVideoIds`. `repository.update` skips deleting protected keys during orphan GC, so deleting a 1 GB video and clicking Undo restores it instantaneously with zero byte copying. When the Undo stack drops a snapshot (or resets on reload / backup import), orphaned blobs are freed on the next write (or immediately via `pruneUnusedVideos` when clearing Undo/importing).
- **Playground (inside `AgentConsole`):** Three 1-click buttons wired directly to the real `callTool` pipeline so the active permission mode is visibly demonstrated:
  1. **Inspect library** (`list_workspace`)
  2. **Draft sample prompt** (creates a `Demo studio` project if no project exists, then runs `save_item` with a clearly labeled demo prompt)
  3. **Find untagged items** (`search_items` filtered for items with `tags.length === 0`, reporting the count in the activity feed)
- **Visual feedback:** Newly created/modified item IDs receive a brief `agent-updated` highlight pulse in the library (disabled under `prefers-reduced-motion: reduce`), and a compact pending-count badge appears on the masthead **Agent** button.
- **Copy tool guide:** Copies a concise Markdown summary of the active mode and JSON tool schemas to the clipboard.

## Error Handling

- Invalid tool names, non-object arguments, unexpected types, empty required strings, duplicate IDs/tags, or missing target IDs return `{ status: 'error', error }` and append an error entry to the activity feed.
- If `repository.update` throws (e.g., `QuotaExceededError` or stale conflict), the transaction aborts atomically, no Undo snapshot is pushed, and the activity feed records the failure.
- `document.modelContext` / `navigator.modelContext` registration wraps feature detection and optional `unregisterTool` safely so browsers without WebMCP (or partial implementations) continue working via `window.projectV` with zero console errors.

## Testing Strategy

1. **Unit tests (`tests/agent.test.ts`):**
   - `decideAction` across all 5 modes × 3 action kinds.
   - Schema validation (unknown tool, bad arg types, empty strings, missing references, binary field protection on `save_item` edits to `image`/`video` items).
   - `export_context_pack` omits raw base64 media by default.
   - Undo snapshot restoration for deleted `idb-video:` items using `protectedVideoIds` (confirming the Blob survives delete + undo and is cleaned up after Undo stack drops it).
   - `window.projectV` surface exposes no mode-escalation method.
   - WebMCP register/unregister lifecycle against a mock `modelContext` object.
2. **Browser E2E tests (`e2e/workspace.e2e.ts`):**
   - Default `review` mode stages `window.projectV.callTool('save_item', ...)`, shows badge + pending entry, Accept commits item to library, Reject discards without mutation.
   - Mode switching to `read-only`, `co-pilot` (auto-save + 1-click Undo, staged delete), `full` (auto-delete + 1-click Undo), and `off` (calls denied).
   - Interactive playground button works live through `callTool`.
   - Responsive check at 320 px and 1440 px with zero horizontal overflow and zero serious/critical axe violations while `AgentConsole` is open.
   - Existing 42 E2E tests and 14 unit tests continue passing unchanged.
