# Project V — Development phases

**Status** Phase 6 replaces the original visual system and introduces the library through a cinematic scroll sequence.

## Objective

Turn the verified local-first MVP into a distinctive, fast creative workspace. Make collecting, finding, editing and exporting material effortless on desktop and mobile.

## Starting point

Phase 1 delivered projects, collections, prompts, notes, reference images, tags, search, filters, prompt version history, Markdown context packs and JSON backup/import. IndexedDB stores data locally and the production app supports offline reload. See [handoff.md](handoff.md) for implementation and verification history.

The original interface has been retired. See [the current design guide](docs/design.md) for the typography, visual system and interaction patterns.

## Work plan

### 2.1 — Baseline and direction

- [x] Read `handoff.md`, `README.md`, the current source and existing browser tests. Inspect the working tree before editing.
- [x] Run the production preview. Capture the empty workspace, populated library, collection, prompt editor, image editor and mobile navigation with fictional data at 320, 360, 390, 768, 1024 and 1440 px.
- [x] Evaluate each primary workflow for discoverability, time to first action, clarity, keyboard access and feedback. Identify concrete issues with screenshots and reproduction steps.
- [x] Study relevant, current creative-workspace references, including the live product interfaces where accessible. See [approved direction](docs/brief.md) for references and research limitations.
- [x] Present a short direction brief with proposed typography, palette, layout, motion, imagery and desktop/mobile examples. See [approved direction](docs/brief.md).
- [x] Obtain owner approval of the direction before UI changes.

### 2.2 — Workspace shell and library

- [x] Refine navigation, search, creation, project and collection hierarchy. Ensure primary controls are easy to find and reach.
- [x] Improve empty, populated and filtered library states. Keep genuine prompt excerpts, image previews, ordered collections and list/gallery controls.
- [x] Review the opening screen and its workspace entry. Make returning to the workspace fast, keep keyboard entry obvious and ensure motion cannot obstruct content.
- [x] Verify one complete flow from an empty workspace to a saved item, then search, reopen and export it.

Primary files: `src/App.tsx`, `src/App.css`, `src/index.css`, `src/Opening.css`.

### 2.3 — Focused editing and responsiveness

- [x] Refine prompt, note and image editors, including project selection, tags, collection membership, history, copy, save and delete.
- [x] Make saved, saving, unsaved, failure and destructive-confirmation states clear.
- [x] Check mobile navigation and editor layouts with long titles, long content, many tags and several collections. Preserve keyboard shortcuts and focus behavior.
- [x] Consolidate visual tokens and repeated styles where useful. Reuse existing dependencies and components. Keep animations purposeful and reduced-motion safe.

### 2.4 — Review, hardening and sign-off

- [x] Run the complete unit and browser suites, lint and production build.
- [x] Inspect the rendered layouts at every target width. Test keyboard-only use, reduced motion, offline reload, backup round trips, collection order, history restore and cross-tab deletion protection.
- [x] Review screenshots in a distinct pass using the Provop design rubric. Self-review scored 21/24 and 8/10 on specificity. A separate reviewer has not signed off.
- [x] Measure loading and interaction responsiveness on a representative mobile profile. Investigate console errors, failed requests, layout shift and inaccessible controls.
- [x] Fix regressions, repeat affected tests and provide results and screenshots for owner review.

### 2.5 — Guided onboarding follow-up

- [x] Implement a six-step contextual tour for the workspace, projects, item creation and editing, search, collections, and backup/export.
- [x] Allow first-time users to skip, move backward/forward, complete and replay the tour. Store the completion preference locally without changing workspace data or backups.
- [x] Verify actual item creation during the tour, persistence of skip/completion, mobile navigation, keyboard dismissal, focus, responsive layout and accessibility.

## Phase 3 — Library management

The first incremental milestone improves organization and reuse as the local library grows. The scope is inferred from the owner's request to continue developing the working app.

- [x] Add sorting for libraries and global search by chronological update time and natural title. Preserve manual collection order and context-pack export order.
- [x] Add an explicit Duplicate action for saved prompts, notes and reference images. Copy the current editor values into a new item with independent history and leave the original intact. Include the new copy in the active collection when applicable.
- [x] Prevent a stale rename form from recreating a project or collection deleted in another browser tab.
- [x] Verify sorting, duplication of all three item types, multi-tab rename safety, responsive behavior and existing offline workflows.

### 3.2 — Bulk organization follow-up

- [x] Add a selection mode in list and gallery views with selection counts, select all visible, clear and exit. Clear selected items when search, filters or scope changes.
- [x] Export selected items, move them to a project, add them to an existing collection, and delete them with an explicit confirmation. Keep transactions atomic, preserve prompt versions and clean collection references.
- [x] Guard bulk writes against stale, modified or deleted items in other browser tabs. Preserve collection order and existing item creation/editor behavior.
- [x] Verify selection and batch actions in Chrome/Firefox, especially mobile layout, stale-tab conflicts, canceled deletion, and full regression.

## Functional constraints

- Preserve the local-first model, schema version 1, IndexedDB transaction semantics and compatibility with valid existing backups. Keep reference images bundled in exported material.
- Preserve project and collection CRUD, item persistence, project reassignment, tags, global search, filtering, collection ordering, prompt version history and both export formats.
- Preserve validation before writes and stale-editor conflict handling. A failed save must preserve the previous committed workspace.
- Treat cloud synchronization, accounts, paid services, AI integration, major feature expansion and deployment as future decisions requiring separate scope approval.
- Continue using fictional test content and document AI assistance accurately.

## Acceptance criteria

| Area | Required outcome |
| --- | --- |
| Functionality | 12 unit tests and 34 browser scenarios pass, including bulk organization and cross-tab safety. |
| Data integrity | Existing and larger-than-10-MB workspaces can be read and backed up; invalid writes and stale saves cannot corrupt or resurrect data. |
| Accessibility | Keyboard-only workflows work, visible focus, readable contrast, reduced motion, and zero serious or critical axe violations. |
| Responsive design | No horizontal overflow at 320, 360, 390, 768, 1024 and 1440 px. Every primary action remains reachable. |
| Offline | Production preview loads after initial caching while network is disabled, with saved items available. |
| Visual quality | Approved direction applied consistently. Populated and empty screens reviewed with actual app content. |
| Handover | `handoff.md` records completed work, exact checks, unresolved issues and the next action. Owner signs off before the next phase. |

## Verification commands

```powershell
npm test
npm run lint
npm run build
npm run test:e2e
npm run preview
```

Playwright launches its own production preview on port 4179; close conflicting preview processes before running the suite. Chrome and Playwright Firefox are required. Run `npx playwright install firefox` if Firefox is missing.

## Agent coordination

1. Read this file and `handoff.md` before starting. Check the current branch, status, relevant source and pending checkpoints. Follow the global rules in `C:/Users/VARCHASVA/.rules`.
2. Claim one milestone at a time in `handoff.md`. If work is delegated, assign disjoint files or isolated worktrees. Coordinate shared edits to `src/App.tsx` and CSS through one integration owner.
3. Keep changes focused and preserve existing user work. A large redesign requires the approved direction brief and the project documentation required by the Provop skill.
4. After every two or three related changes, or before switching agents, append a dated checkpoint to `handoff.md` using its template. Record actual changes, tests and blockers, including failed attempts and their resolution.
5. Mark completed checklist items here only after their acceptance checks pass. Use the handoff log for history; use this file for current status and plan.
6. Keep all work local until the owner authorizes GitHub pushes or deployment. Record commit identifiers when created. The project currently has substantial uncommitted work, so protect it before creating a separate worktree or switching branches.

## Immediate next action

Review the completed local app at http://127.0.0.1:4180/ and the verification record in [handoff.md](handoff.md). Future feature scope or deployment requires an owner decision.

## Phase 4 - The Living Archive (approved)

- [x] Original interactive artwork and opening
- [x] Library, editor focus controls and guided tour
- [x] Responsive review and automated regression

## Phase 5 - Video references
- [x] Local MP4 and WebM upload, thumbnails and playback
- [x] Library filters, portable backups, context packs and mobile controls
- [x] Verify real playback, invalid inputs, persistence and existing workflows

## Phase 6 - Film programme

- [x] Owner confirmed cinematic scroll introduction, MotionSites references and full replacement of visuals.
- [x] Entry, library, editor, tour and mobile controls
- [ ] Verify keyboard, motion, offline operation, media, backup and browser regression
