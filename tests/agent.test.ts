import 'fake-indexeddb/auto'
import { describe, expect, it, vi } from 'vitest'
import { createRepository } from '../src/db/workspace'
import { videoRefPrefix } from '../src/db/portable'
import { emptyWorkspace, now, saveItem } from '../src/types/workspace'
import type { Item } from '../src/types/workspace'
import {
  DEFAULT_AGENT_MODE,
  decideAction,
  loadAgentMode,
  saveAgentMode,
} from '../src/agent/policy'
import {
  agentToolSpecs,
  applyWriteTool,
  collectVideoRefIds,
  executeReadTool,
  prepareAgentCall,
} from '../src/agent/tools'
import { registerAgentBridge } from '../src/agent/bridge'
import type { ModelContextLike, ProjectVBridge } from '../src/agent/bridge'

const makeWorkspace = () => {
  const data = emptyWorkspace()
  data.projects.push({ id: 'p1', name: 'Studio', createdAt: now() })
  const prompt: Item = {
    id: 'i1',
    projectId: 'p1',
    type: 'prompt',
    title: 'Sunset study',
    content: 'Golden hour ridge in mist.',
    tags: ['light'],
    versions: [],
    updatedAt: now(),
  }
  const image: Item = {
    id: 'i2',
    projectId: 'p1',
    type: 'image',
    title: 'Color card',
    content: 'Warm amber palette.',
    tags: [],
    image: 'data:image/png;base64,iVBORw0KGgo=',
    versions: [],
    updatedAt: now(),
  }
  saveItem(data, prompt)
  saveItem(data, image)
  data.collections.push({ id: 'c1', name: 'Favorites', itemIds: ['i1'] })
  return data
}

describe('Agent policy', () => {
  it('defaults to review mode and enforces the 5-mode matrix', () => {
    expect(DEFAULT_AGENT_MODE).toBe('review')
    expect(decideAction('off', 'read')).toBe('deny')
    expect(decideAction('off', 'write')).toBe('deny')
    expect(decideAction('off', 'destructive')).toBe('deny')

    expect(decideAction('read-only', 'read')).toBe('allow')
    expect(decideAction('read-only', 'write')).toBe('deny')
    expect(decideAction('read-only', 'destructive')).toBe('deny')

    expect(decideAction('review', 'read')).toBe('allow')
    expect(decideAction('review', 'write')).toBe('stage')
    expect(decideAction('review', 'destructive')).toBe('stage')

    expect(decideAction('co-pilot', 'read')).toBe('allow')
    expect(decideAction('co-pilot', 'write')).toBe('allow')
    expect(decideAction('co-pilot', 'destructive')).toBe('stage')

    expect(decideAction('full', 'read')).toBe('allow')
    expect(decideAction('full', 'write')).toBe('allow')
    expect(decideAction('full', 'destructive')).toBe('allow')
  })

  it('persists mode safely when storage is available', () => {
    const store = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
    })
    try {
      expect(loadAgentMode()).toBe('review')
      saveAgentMode('co-pilot')
      expect(loadAgentMode()).toBe('co-pilot')
      store.set('project-v-agent-mode-v1', 'invalid-mode')
      expect(loadAgentMode()).toBe('review')
    } finally {
      vi.unstubAllGlobals()
    }
  })
})

describe('Agent tools', () => {
  it('rejects unknown tools and malformed arguments', () => {
    const ws = makeWorkspace()
    expect(() => prepareAgentCall('drop_database', {}, ws)).toThrow('Unknown tool')
    expect(() => prepareAgentCall('create_project', { name: '   ' }, ws)).toThrow()
    expect(() => prepareAgentCall('save_item', { projectId: 'missing', title: 'Hi', content: '' }, ws)).toThrow()
    expect(() => prepareAgentCall('save_item', { projectId: 'p1', type: 'video', title: 'Clip', content: '' }, ws)).toThrow()
    expect(() => prepareAgentCall('delete_items', { itemIds: [] }, ws)).toThrow()
  })

  it('omits raw binary media from read results and default context packs', () => {
    const ws = makeWorkspace()
    const search = executeReadTool(prepareAgentCall('search_items', {}, ws), ws) as {
      items: Array<Record<string, unknown>>
    }
    expect(search.items).toHaveLength(2)
    expect(search.items.every((item) => !('image' in item) && !('video' in item))).toBe(true)

    const detail = executeReadTool(prepareAgentCall('get_item', { itemId: 'i2' }, ws), ws) as Record<
      string,
      unknown
    >
    expect(detail.hasImage).toBe(true)
    expect('image' in detail).toBe(false)

    const pack = executeReadTool(prepareAgentCall('export_context_pack', { projectId: 'p1' }, ws), ws) as {
      markdown: string
    }
    expect(pack.markdown).toContain('Color card')
    expect(pack.markdown).not.toContain('data:image/png;base64,')

    const withMedia = executeReadTool(
      prepareAgentCall('export_context_pack', { projectId: 'p1', includeMedia: true }, ws),
      ws,
    ) as { markdown: string }
    expect(withMedia.markdown).toContain('data:image/png;base64,')
  })

  it('protects binary image/video fields when editing metadata via save_item', () => {
    const ws = makeWorkspace()
    const prepared = prepareAgentCall(
      'save_item',
      {
        id: 'i2',
        projectId: 'p1',
        type: 'note',
        title: 'Updated color card',
        content: 'New notes.',
        tags: ['palette', 'palette'],
        image: 'https://evil.example/x.png',
      },
      ws,
    )
    expect(prepared.preview?.beforeTitle).toBe('Color card')
    expect(prepared.preview?.afterTitle).toBe('Updated color card')
    applyWriteTool(prepared, ws)
    const updated = ws.items.find((i) => i.id === 'i2')!
    expect(updated.type).toBe('image')
    expect(updated.image).toBe('data:image/png;base64,iVBORw0KGgo=')
    expect(updated.title).toBe('Updated color card')
    expect(updated.tags).toEqual(['palette'])
  })

  it('creates, updates collections, and deletes via tool handlers', () => {
    const ws = makeWorkspace()
    const created = applyWriteTool(
      prepareAgentCall('create_project', { name: 'Second' }, ws),
      ws,
    )
    const secondId = created.affectedIds[0]
    expect(ws.projects.some((p) => p.id === secondId && p.name === 'Second')).toBe(true)

    applyWriteTool(
      prepareAgentCall('update_collection_items', { collectionId: 'c1', addItemIds: ['i2'] }, ws),
      ws,
    )
    expect(ws.collections[0].itemIds).toEqual(['i1', 'i2'])

    applyWriteTool(prepareAgentCall('delete_items', { itemIds: ['i1'] }, ws), ws)
    expect(ws.items.map((i) => i.id)).toEqual(['i2'])
    expect(ws.collections[0].itemIds).toEqual(['i2'])
  })

  it('preserves deleted idb-video blobs while protected by an Undo snapshot', async () => {
    const dbName = 'agent-undo-' + crypto.randomUUID()
    const repository = createRepository(dbName)
    const mp4Bytes = new Uint8Array([0, 0, 0, 20, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d, 1, 2, 3, 4])
    const mp4Blob = new Blob([mp4Bytes], { type: 'video/mp4' })
    const videoId = 'undo-vid-1'
    const ref = videoRefPrefix + videoId

    await repository.update(
      (data) => {
        data.projects.push({ id: 'p1', name: 'Studio', createdAt: now() })
        saveItem(data, {
          id: 'v1',
          projectId: 'p1',
          type: 'video',
          title: 'Hero clip',
          content: 'Demo clip',
          tags: [],
          video: ref,
          versions: [],
          updatedAt: now(),
        })
      },
      { [videoId]: mp4Blob },
    )

    const snapshot = structuredClone(await repository.read())
    const protectedIds = new Set(collectVideoRefIds(snapshot))
    expect(protectedIds.has(videoId)).toBe(true)

    // Delete item while protecting Undo's referenced blob.
    await repository.update(
      (data) => applyWriteTool(prepareAgentCall('delete_items', { itemIds: ['v1'] }, data), data),
      undefined,
      protectedIds,
    )
    expect((await repository.read()).items).toEqual([])
    expect(await repository.readVideo(ref)).toBeDefined()

    // Undo restores metadata referencing the intact blob.
    await repository.update((data) => Object.assign(data, snapshot), undefined, protectedIds)
    expect((await repository.read()).items[0].video).toBe(ref)
    expect(await repository.readVideo(ref)).toBeDefined()

    // Once deleted without protection (Undo evicted), blob is reclaimed.
    await repository.update((data) =>
      applyWriteTool(prepareAgentCall('delete_items', { itemIds: ['v1'] }, data), data),
    )
    expect(await repository.readVideo(ref)).toBeUndefined()
    await repository.close()
  })
})

describe('Agent bridge & WebMCP registration', () => {
  it('registers WebMCP tools on document.modelContext and exposes no setMode on window.projectV', async () => {
    const registered = new Map<string, { annotations?: { readOnlyHint?: boolean }; execute: (input: Record<string, unknown>) => Promise<string> | string }>()
    const mockContext: ModelContextLike = {
      registerTool: (tool) => registered.set(tool.name, tool),
      unregisterTool: (name) => registered.delete(name),
    }
    const targetWindow = { navigator: {} } as Window & {
      projectV?: ProjectVBridge
      navigator: Navigator & { modelContext?: ModelContextLike }
    }
    const targetDocument = { modelContext: mockContext } as unknown as Document & {
      modelContext?: ModelContextLike
    }
    const callTool = vi.fn(async (name: string) => ({ status: 'ok' as const, tool: name, summary: 'done' }))

    const cleanup = registerAgentBridge({
      mode: 'read-only',
      tools: agentToolSpecs,
      getState: () => ({
        mode: 'read-only',
        view: { type: 'all' },
        projectCount: 1,
        collectionCount: 0,
        itemCount: 2,
        pendingCount: 0,
        undoCount: 0,
        activeItemId: null,
      }),
      callTool,
      targetWindow,
      targetDocument,
    })

    expect(targetWindow.projectV).toBeDefined()
    expect('setMode' in (targetWindow.projectV as object)).toBe(false)
    expect(registered.size).toBe(agentToolSpecs.filter((t) => t.kind === 'read').length)
    const raw = await registered.get('list_workspace')!.execute({})
    expect(JSON.parse(raw)).toEqual({ status: 'ok', tool: 'list_workspace', summary: 'done' })

    cleanup()
    expect(registered.size).toBe(0)
    expect(targetWindow.projectV).toBeUndefined()

    const offCleanup = registerAgentBridge({
      mode: 'off',
      tools: agentToolSpecs,
      getState: () => ({
        mode: 'off',
        view: { type: 'all' },
        projectCount: 0,
        collectionCount: 0,
        itemCount: 0,
        pendingCount: 0,
        undoCount: 0,
        activeItemId: null,
      }),
      callTool,
      targetWindow,
      targetDocument,
    })
    expect(registered.size).toBe(0)
    offCleanup()
  })
})
