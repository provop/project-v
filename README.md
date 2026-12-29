# Project V

Project V is an MIT-licensed, local-first creative workspace for prompts, notes, reference images, and up to **1 GB** local video clips — with a permission-gated **WebMCP** browser-agent bridge built directly into the UI.

**Live:** https://project-v.nvarchasva.workers.dev/  
No accounts, no backend, no hosted sync, no API keys required.

## Engineering Highlights

- **Local-first storage (`src/db/`):** IndexedDB v2 (`idb`) with separate `workspace` and `videos` object stores, atomic multi-store `readwrite` transactions, pre-transaction video header validation, and GC-safe blob retention tied to the Undo stack.
- **WebMCP agent bridge (`src/agent/`):** 12 typed JSON-Schema tools registered on `document.modelContext` (falling back to `navigator.modelContext`) and mirrored on a frozen `window.projectV` API.
- **Strict UI-only permission model:** 5 modes (`off`, `read-only`, `review` default, `co-pilot`, `full`) enforced at runtime with diff previews, staging queues, and 1-click Undo. Agents have **no** `setMode` method.
- **Offline-first PWA (`vite.config.ts`, `public/_headers`):** Build-time revisioned service worker avoiding redirected `/index.html` caching (prevents Cloudflare Workers `net::ERR_FAILED` reload failures), offline reload verified, and `navigator.storage.estimate()` quota meter.
- **Motion & UI craft:** Variable `DM Sans` + `IBM Plex Mono`, Lenis + GSAP `ScrollTrigger` single-ticker sync, GSAP `Flip` Gallery ↔ List morph, `ResizeObserver`-driven sliding pills, pointer-delegated spotlight glow, textured editorial covers, and a circular View Transitions dark-mode toggle.
- **Automated verification:** ESLint, TypeScript (`tsc -b`), `22` Vitest + `fake-indexeddb` unit tests, and `46` Playwright E2E tests (`23` scenarios × Chrome & Firefox) including `@axe-core/playwright` audits, offline reload, backup round trips, and video persistence.

## Architecture

```mermaid
flowchart LR
  UI["App / Introduction / AgentConsole"] --> Bridge["agent/bridge.ts (WebMCP + window.projectV)"]
  UI --> Repo["db/workspace.ts (IndexedDB v2)"]
  UI --> Theme["ThemeToggle.tsx (View Transitions)"]
  Agent["Browser AI Agent"] --> Bridge
  Bridge --> Policy["agent/policy.ts (5-mode gate)"]
  Bridge --> Tools["agent/tools.ts (12 typed tools)"]
  Tools --> Portable["db/portable.ts (Schema v1 + validation)"]
  Repo --> WS["IDB store: workspace"]
  Repo --> Vids["IDB store: videos (Blob <= 1 GB)"]
  Video["video.ts (Decode + header check)"] --> Repo
  Portable --> Repo
  SW["sw.js (vite.config.ts)"] -. "Offline app shell (./)" .-> UI
```

## WebMCP Bridge & Tool Surface (`src/agent/`)

Open **Agent** in the masthead to inspect the live **Agent console**, switch permission modes, copy the tool guide, review staged actions, undo commits, or run live example calls through the active mode.

- **WebMCP registration:** Registers tools on `document.modelContext` (`navigator.modelContext` fallback) when mode is not `off`. In `read-only` mode, only `read` tools are registered and exposed; in `off` mode, tools are unregistered and every call is denied.
- **Frozen JS mirror (`window.projectV`):** Exposes `Object.freeze({ version: 1, listTools, getMode, getState, callTool })`. `setMode` is intentionally omitted so scripts and agents cannot escalate permissions.
- **Validation & redaction:** Every call runs through runtime argument checks and `before`/`after` diff preview generation in `src/agent/tools.ts`. Read tools omit raw binary base64 media payloads, and `save_item` protects existing media/`type`/`versions` fields on edits.

### Tool Inventory (12 tools)

| Kind | Tool | Purpose |
| --- | --- | --- |
| `read` | `list_workspace` | Lists projects, collections, tags, and counts (no binary media) |
| `read` | `search_items` | Case-insensitive search, type/tag/project/collection filters, sort, `untaggedOnly`, limit |
| `read` | `get_item` | Full text, tags, versions, and collection membership for one item |
| `read` | `export_context_pack` | Generates a Markdown context pack for the active view or filter |
| `read` | `navigate_view` | Navigates the UI between `all`, `project`, or `collection` views |
| `write` | `create_project` | Creates a new project |
| `write` | `create_collection` | Creates a new ordered collection |
| `write` | `save_item` | Creates or edits a prompt/note/item while preserving protected fields |
| `write` | `update_collection_items` | Updates ordered collection membership |
| `destructive` | `delete_items` | Deletes one or more items (tracks affected IDs for Undo) |
| `destructive` | `delete_project` | Deletes a project and its items |
| `destructive` | `delete_collection` | Deletes a collection without deleting underlying items |

### Inspecting From DevTools

```js
window.projectV.getMode()
window.projectV.getState()
window.projectV.listTools().map((t) => `${t.kind}:${t.name}`)
await window.projectV.callTool('search_items', { untaggedOnly: true })
```

## Permission Model

Modes are stored locally under `project-v-agent-mode-v1` and default to **`review`**. `decideAction(mode, kind)` in [src/agent/policy.ts](src/agent/policy.ts) evaluates every call:

| Mode | Tools exposed | `read` | `write` | `destructive` |
| --- | --- | --- | --- | --- |
| **`off`** | None | `deny` | `deny` | `deny` |
| **`read-only`** | Read tools (`5`) | `allow` | `deny` | `deny` |
| **`review`** *(default)* | All (`12`) | `allow` | `stage` | `stage` |
| **`co-pilot`** | All (`12`) | `allow` | `allow` | `stage` |
| **`full`** | All (`12`) | `allow` | `allow` | `allow` |

- **Staging queue:** Staged actions wait in **Waiting for review** for individual **Accept / Reject** or bulk **Accept all / Reject all** with `before`/`after` previews.
- **Activity log:** Keeps the latest **40** agent actions (`MAX_LOG = 40`).
- **GC-safe Undo:** Keeps up to **10** workspace snapshots (`MAX_UNDO = 10`) mirrored in a synchronous `undoStackRef`. Every IDB mutation passes `protectedVideoIds` collected from active Undo snapshots, so deleting a video item does not garbage-collect its local `Blob` while Undo can still restore it.

## Local-First Storage & Media Pipeline

- **Database schema (`src/db/workspace.ts`):** IndexedDB database `project-v` (version `2`) with two stores: `workspace` (record key `'main'`) and `videos` (keyed by video reference ID).
- **Atomic writes:** `update(change, pendingVideos, protectedVideoIds)` validates every incoming video blob **before** opening the `readwrite` transaction, writes blobs and workspace metadata atomically, rejects dangling references, and prunes only unreferenced video blobs outside `protectedVideoIds`.
- **Video references (`src/video.ts`, `src/db/portable.ts`):**
  - Accepts playable MP4 or WebM clips up to **1 GB** (`maxVideoBytes = 1024 * 1024 * 1024`), stored as native IndexedDB `Blob`s referenced via `idb-video:<id>`.
  - Validates `<video>` decode (first-frame poster capture + MIME normalization) and verifies container headers (`validVideoBlob`, minimum 12 bytes).
  - Playback depends on browser codec support; original clips can be downloaded losslessly.
- **Portable JSON backups & context packs (`src/db/portable.ts`):**
  - Backup format is `schemaVersion: 1`.
  - Full JSON backups inline video clips up to **50 MB** each (`maxInlineVideoBytes`) and **100 MB** total (`maxBackupInlineVideoBytes`); larger clips are omitted from JSON exports and should be downloaded individually.
  - `parseBackup` strictly validates imports before confirmation and rejects `idb-video:` references and remote URLs.
  - Markdown context packs include data links only for inline clips; local-blob videos emit a safe placeholder instead of raw bytes.
- **Quota indicator:** Uses `navigator.storage.estimate()` to render live origin usage and a warning state at >= 80%.

## Offline PWA & Deployment

- **Service worker (`vite.config.ts`):** Generates a revisioned `dist/sw.js` hashing all bundle chunks and `public/` assets (`sw-v2` cache revision bump). It precaches `'./'` and **omits `'./index.html'`** because Cloudflare Workers Static Assets redirects `/index.html` → `/`; navigation requests serve `'./'` guarded by `!cached.redirected` so Chrome never rejects reloads with `net::ERR_FAILED`.
- **Headers (`public/_headers`):** Serves `/manifest.webmanifest` as `application/manifest+json; charset=utf-8`, `/sw.js` with `Cache-Control: no-cache`, and hashed `/assets/*` as immutable.
- **Auto-deploy:** Connected to Cloudflare Workers Static Assets (`project-v.nvarchasva.workers.dev`); pushes to `main` build and deploy automatically alongside GitHub Actions CI (`.github/workflows/ci.yml`).

## UI, Motion & Accessibility

- **Typography & themes:** Bundled `@fontsource-variable/dm-sans` and `@fontsource/ibm-plex-mono` (fully offline). Light warm paper (`#f7f5ef`) default and obsidian darkroom (`#12110f`) toggled via `ThemeToggle.tsx` using the View Transitions API expanding circle (`560ms`, `cubic-bezier(0.65, 0, 0.35, 1)`) scoped under `html.theme-transition`, with an inline `index.html` pre-paint FOUC guard (`project-v-theme-v1`).
- **Landing showreel (`Introduction.tsx`, `ShowreelBits.tsx`):** Single-clock Lenis + GSAP `ScrollTrigger` (`autoRaf: false`, `time * 1000` ms conversion, `lagSmoothing(0)` restored on teardown), cursor-reactive variable-weight `TextPressure` title, `ScrollVelocity` dual marquee, `MagnetLines` field, 6-card `MagicBento` with border-bleed glow, and floating frosted-glass `ShowreelDock`.
- **Workspace (`App.tsx`, `motion.tsx`):** GSAP `Flip` Gallery ↔ List morph, `useSlidingPill` (`ResizeObserver` + `translate3d`), delegated pointer spotlight glow, textured CSS covers (dot-grid terracotta, topographic pine, cross-grid espresso, ruled parchment/darkroom index card), frosted sticky bars, `FilmGrain`, `Magnetic`, and `TiltCard`.
- **Accessibility & controls:** `44px` minimum touch targets, `prefers-reduced-motion: reduce` fallbacks across CSS/GSAP/View Transitions, keyboard shortcuts (`Ctrl/Cmd+K` search, arrow navigation, `Ctrl/Cmd+S` save), and zero critical/serious `@axe-core/playwright` violations across `320px` to `1440px`.

## Project Layout

```text
src/
  agent/
    bridge.ts        # WebMCP registration + frozen window.projectV API
    policy.ts        # 5-mode permission policy + localStorage persistence
    tools.ts         # 12 JSON-Schema tools, validation, diff previews
  db/
    portable.ts      # Schema v1 validation, limits, contextPack export
    workspace.ts     # IndexedDB v2 repository, atomic blob writes, GC protection
  types/
    workspace.ts     # Domain types, CRUD helpers, sorting
  App.tsx / App.css  # Workspace, editor, Flip morph, sliding pills, storage meter
  AgentConsole.*     # Drawer UI, mode switcher, review queue, undo, playground
  Introduction.tsx   # Scroll-driven opening story + Showreel finale
  ShowreelBits.*     # TextPressure, ScrollVelocity, MagnetLines, MagicBento, Dock
  motion.*           # FilmGrain, useSpotlightDelegation, Magnetic, TiltCard
  ThemeToggle.*      # View Transitions circular dark/light mode toggle
  GuidedTour.*       # Interactive first-run tour
  video.ts           # MP4/WebM decode check, MIME normalization, poster capture
tests/
  agent.test.ts      # 8 unit tests (policy, bridge, validation, undo/redaction)
  workspace.test.ts  # 14 unit tests (IDB v2, blobs, GC, backup round trips)
e2e/
  workspace.e2e.ts   # 23 scenarios × Chrome & Firefox = 46 E2E tests
```

## Run Locally & Verify

```powershell
npm ci
npm run dev
```

```powershell
npm run lint      # ESLint
npm test          # Vitest (22 unit tests with fake-indexeddb)
npm run build     # tsc -b && vite build
npm run preview   # Serve dist/ locally
```

End-to-end suite (Chrome + Firefox):

```powershell
npx playwright install --with-deps chrome firefox
npm run test:e2e  # 46 tests across Chrome and Firefox
```

GitHub Actions (`.github/workflows/ci.yml`) runs `npm ci`, `lint`, `test`, `build`, and `test:e2e` on Node 22 for every push to `main` and pull request, uploading `playwright-report/` on failure.

## Documentation & Transparency

- [Agent surface design spec](docs/superpowers/specs/2026-12-27-agent-surface-design.md) & [implementation plan](docs/superpowers/plans/2026-12-27-agent-surface.md)
- [Architecture notes](docs/architecture.md) · [Security notes](docs/security.md) · [Testing notes](docs/testing.md)
- [Phase history](phase.md) · [Handoff notes](handoff.md)

AI coding assistance was used during scaffolding, feature implementation, interface polish, and test authoring. Design decisions, reviews, and live verifications were performed collaboratively. No external AI APIs, tracking, or remote services are bundled.

MIT License. See [LICENSE](LICENSE).
