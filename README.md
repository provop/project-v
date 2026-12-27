# Project V

Project V is a free, MIT-licensed, local-first creative workspace for prompts, notes, reference images and reusable context collections.

## Video references

Create or open a project and choose **Video**. Select a playable MP4 or WebM clip up to 1 GB, enter a title and save. Open the item to play it, replace the clip, add a description or tags, or download the original. Playback depends on browser codec support. The library uses the first frame as the thumbnail.

Clips stay in this browser as IndexedDB blobs. Full JSON backups inline clips up to 50 MB (up to 100 MB total); larger clips are omitted from JSON exports and should be downloaded individually. Markdown context packs include a data link only for inline clips (omitted by some viewers). Older app versions cannot read backups containing video items.

## Browser AI agent support (WebMCP)

Open **Agent** in the masthead to use the live **Agent console**. Project V registers typed workspace tools on WebMCP (`document.modelContext`, falling back to `navigator.modelContext`) and mirrors the same surface on `window.projectV` (`listTools`, `getMode`, `getState`, `callTool`). Permission modes are stored locally and can only be changed from the UI (never by an agent): **Off**, **Read-only**, **Review** *(default)*, **Co-pilot**, and **Full access**. Staged actions wait for **Accept / Reject**, committed changes support 1-click **Undo** (protecting deleted local video blobs while on the undo stack), and the **Try an example** buttons run live calls through the active mode.

## Development plan

- [Current phase and acceptance criteria](phase.md)
- [Agent handoff and checkpoint history](handoff.md)

## Run locally

```powershell
npm ci
npm run dev
```

## Verify and preview

```powershell
npm test
npm run lint
npm run build
npm run preview
```

With Google Chrome installed, install the Firefox test browser and run the end-to-end suite:

```powershell
npx playwright install firefox
npm run test:e2e
```

The browser suite exercises Chrome and Firefox, including offline reload, backup round trips, keyboard controls, and accessibility checks at six viewport widths from 320 to 1440 pixels.

The production preview installs an offline app cache after the first successful visit. IndexedDB stores your workspace on the current browser origin. Export JSON backups regularly, especially before clearing browser data. A context pack is a Markdown file containing the visible library items and embedded reference images. Importing a backup replaces the workspace after validation and confirmation.

Use Ctrl+K (Cmd+K on Mac) to search, the arrow keys to move through focused library items, and Ctrl+S (Cmd+S) to save while editing. Switch between document previews and a compact list using the library view controls.

The library stage previews the latest saved item: prompt and note content appears as text, while reference images show the saved image. The original studio illustration appears when the workspace is empty.

## Architecture

- React and TypeScript provide the interface and typed model. Local Archivo and Literata fonts and Lucide icons support the offline UI.
- IndexedDB stores the workspace using atomic read/write transactions through `idb`.
- Prompts retain successive content versions; collections reference items by ID and preserve order.
- Reference images are stored as local data URLs for self-contained JSON and Markdown export.
- Vitest and fake-indexeddb test persistence, version history, deletion and backup validation.

## Development transparency

AI coding assistance was used for the initial scaffold, MVP implementation, interface refinement and automated tests. Project decisions and reviews are made collaboratively. No external AI services, authentication, or hosted sync are required.

The studio illustration in `public/studio-sculpture.png` was generated with AI for Project V. It is bundled locally and does not make any network requests.

MIT License. See LICENSE.
