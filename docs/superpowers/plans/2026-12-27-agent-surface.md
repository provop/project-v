# Project V Browser Agent Surface Implementation Plan

> **For agentic workers:** Executing inline in this session after owner approval (`go`). Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Expose a permission-gated WebMCP + `window.projectV` browser-agent tool surface and a live **Agent Console** drawer in Project V, defaulting to `review` mode for new users.

**Architecture:** Isolate agent policy (`src/agent/policy.ts`), JSON-Schema tool catalog + validation/mutation helpers (`src/agent/tools.ts`), and WebMCP / `window.projectV` registration (`src/agent/bridge.ts`) from React UI (`src/AgentConsole.tsx` + `src/AgentConsole.css`). Reuse `repository`, `saveItem`, `removeItems`, `removeProject`, `sortItems`, and `contextPack`; extend `repository.update` with `protectedVideoIds` so deleting a local video Blob can be undone safely without copying video bytes.

**Tech Stack:** React 19, TypeScript 6, Vite 8, IndexedDB (`idb`), Lucide icons, Vitest + `fake-indexeddb`, Playwright (Chrome + Firefox).

**Spec:** `docs/superpowers/specs/2026-12-27-agent-surface-design.md`

## Global Constraints

- Default permission mode for new users is `'review'`.
- Modes: `'off' | 'read-only' | 'review' | 'co-pilot' | 'full'`, persisted in `localStorage` under `project-v-agent-mode-v1`.
- `window.projectV` never exposes `setMode` or any permission-escalation method.
- Zero new dependencies; zero IndexedDB schema version bump (remains `v2`).
- Existing binary `image`/`video`/`poster` fields are never overwritten by agent `save_item` calls.
- Respect `prefers-reduced-motion: reduce`, 320–1440 px layout (no horizontal overflow), and zero serious/critical axe violations.

---

### Task 1: Workspace video protection for Undo (`src/db/workspace.ts`)
- [x] Spec reviewed and saved.
- [x] Add optional `protectedVideoIds?: ReadonlySet<string>` to `repository.update` and `pruneUnusedVideos(protectedVideoIds?: ReadonlySet<string>)` so Undo snapshots preserve deleted `idb-video:` Blobs without copying bytes.

### Task 2: Agent policy, tool catalog, and bridge (`src/agent/`)
- [x] Write failing unit tests in `tests/agent.test.ts` covering:
  - 5-mode × 3-kind `decideAction` matrix and default `'review'` mode persistence.
  - Tool validation (unknown tool, bad input types, missing refs, protecting `image`/`video`/`poster` on `save_item` edit).
  - `export_context_pack` omitting raw base64 media by default.
  - Video-safe Undo snapshot restoration with `protectedVideoIds` and cleanup after eviction.
  - WebMCP registration/unregistration on `document.modelContext` (and `navigator.modelContext` fallback).
  - Absence of `setMode` on `window.projectV`.
- [x] Implement `src/agent/policy.ts`, `src/agent/tools.ts`, and `src/agent/bridge.ts`.
- [x] Run `npx vitest run tests/agent.test.ts` and confirm all pass.

### Task 3: Agent Console drawer & `src/App.tsx` integration
- [x] Create `src/AgentConsole.tsx` and `src/AgentConsole.css` using Project V tokens (`--paper`, `--night`, `--red`, `--ash`, `--line`, `--mono`).
- [x] Wire live agent state, activity log, pending review queue (Accept/Reject/Accept all/Reject all), bounded Undo (max 10 snapshots), 3 playground actions (*Inspect library*, *Draft sample prompt*, *Find untagged items*), Copy tool guide, and subtle highlight pulse on agent-changed cards in `src/App.tsx` + `src/App.css`.
- [x] Add Agent Console documentation note to `README.md`.

### Task 4: Browser E2E & full verification
- [x] Add E2E tests in `e2e/workspace.e2e.ts` covering default `review` staging, Accept/Reject, mode switching (`read-only`, `co-pilot` + Undo, `full` + Undo, `off`), playground action, 320 px & 1440 px layout + axe scan.
- [x] Run `npm run lint`, `npm run build`, `npm test`, and `npm run test:e2e`.
- [x] Visually verify the live Agent Console in Chrome.
