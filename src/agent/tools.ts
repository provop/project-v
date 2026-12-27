import { contextPack, isVideoRef, videoRefId } from '../db/portable'
import {
  newId,
  now,
  removeItems,
  removeProject,
  saveItem,
  sortItems,
} from '../types/workspace'
import type { Item, ItemSort, Workspace } from '../types/workspace'
import type { AgentMode, AgentToolKind } from './policy'

export interface AgentToolAnnotations {
  readOnlyHint: boolean
  destructiveHint: boolean
}

export interface AgentToolSpec {
  name: string
  title: string
  description: string
  kind: AgentToolKind
  annotations: AgentToolAnnotations
  inputSchema: Record<string, unknown>
}

export interface AgentDiffPreview {
  beforeTitle?: string
  beforeContent?: string
  afterTitle?: string
  afterContent?: string
}

export interface PreparedAgentCall {
  tool: AgentToolSpec
  args: Record<string, unknown>
  summary: string
  preview?: AgentDiffPreview
  affectedIds: string[]
}

export interface AgentToolResult {
  status: 'ok' | 'pending_review' | 'denied' | 'error'
  tool: string
  summary?: string
  requestId?: string
  data?: unknown
  error?: string
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const isNonEmpty = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0
const isStringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((entry) => typeof entry === 'string')
const isSort = (value: unknown): value is ItemSort =>
  value === 'recent' || value === 'oldest' || value === 'title-asc' || value === 'title-desc'
const isItemType = (value: unknown): value is Item['type'] =>
  value === 'prompt' || value === 'note' || value === 'image' || value === 'video'

const cleanStrings = (values: string[]) => [
  ...new Set(values.map((entry) => entry.trim()).filter(Boolean)),
]

const excerpt = (text: string, max = 240) =>
  text.length <= max ? text : text.slice(0, max - 1).trimEnd() + '…'

const videoStorageOf = (item: Item): 'inline' | 'local-blob' | null =>
  item.type !== 'video' || !item.video
    ? null
    : isVideoRef(item.video)
      ? 'local-blob'
      : 'inline'

export const agentToolSpecs: readonly AgentToolSpec[] = [
  {
    name: 'list_workspace',
    title: 'List workspace',
    description: 'List all projects, collections, tags, and item counts without binary media payloads.',
    kind: 'read',
    annotations: { readOnlyHint: true, destructiveHint: false },
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'search_items',
    title: 'Search items',
    description: 'Search, filter, and sort library items, returning compact metadata and text excerpts.',
    kind: 'read',
    annotations: { readOnlyHint: true, destructiveHint: false },
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Case-insensitive text match across title, content, tags, and project.' },
        projectId: { type: 'string' },
        collectionId: { type: 'string' },
        type: { type: 'string', enum: ['prompt', 'note', 'image', 'video'] },
        tag: { type: 'string' },
        untaggedOnly: { type: 'boolean', description: 'When true, return only items with no tags.' },
        sort: { type: 'string', enum: ['recent', 'oldest', 'title-asc', 'title-desc'] },
        limit: { type: 'number', minimum: 1, maximum: 200 },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'get_item',
    title: 'Get item details',
    description: 'Read one item including full text, tags, versions, and collection membership without raw binary media.',
    kind: 'read',
    annotations: { readOnlyHint: true, destructiveHint: false },
    inputSchema: {
      type: 'object',
      properties: { itemId: { type: 'string' } },
      required: ['itemId'],
      additionalProperties: false,
    },
  },
  {
    name: 'export_context_pack',
    title: 'Export context pack',
    description: 'Build a Markdown context pack for a project, collection, or list of item IDs. Omits base64 media by default.',
    kind: 'read',
    annotations: { readOnlyHint: true, destructiveHint: false },
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        projectId: { type: 'string' },
        collectionId: { type: 'string' },
        itemIds: { type: 'array', items: { type: 'string' } },
        includeMedia: { type: 'boolean' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'navigate_view',
    title: 'Navigate workspace',
    description: 'Switch the visible workspace view or open an item in the editor.',
    kind: 'read',
    annotations: { readOnlyHint: true, destructiveHint: false },
    inputSchema: {
      type: 'object',
      properties: {
        view: { type: 'string', enum: ['all', 'project', 'collection'] },
        id: { type: 'string' },
        itemId: { type: 'string' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'create_project',
    title: 'Create project',
    description: 'Create a new project container.',
    kind: 'write',
    annotations: { readOnlyHint: false, destructiveHint: false },
    inputSchema: {
      type: 'object',
      properties: { name: { type: 'string' } },
      required: ['name'],
      additionalProperties: false,
    },
  },
  {
    name: 'create_collection',
    title: 'Create collection',
    description: 'Create a new ordered collection, optionally pre-filled with existing item IDs.',
    kind: 'write',
    annotations: { readOnlyHint: false, destructiveHint: false },
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        itemIds: { type: 'array', items: { type: 'string' } },
      },
      required: ['name'],
      additionalProperties: false,
    },
  },
  {
    name: 'save_item',
    title: 'Create or update item',
    description: 'Create a prompt or note, or update text/metadata on an existing item while keeping binary image/video payloads intact.',
    kind: 'write',
    annotations: { readOnlyHint: false, destructiveHint: false },
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        projectId: { type: 'string' },
        type: { type: 'string', enum: ['prompt', 'note'] },
        title: { type: 'string' },
        content: { type: 'string' },
        tags: { type: 'array', items: { type: 'string' } },
        collectionIds: { type: 'array', items: { type: 'string' } },
      },
      required: ['projectId', 'title', 'content'],
      additionalProperties: false,
    },
  },
  {
    name: 'update_collection_items',
    title: 'Update collection items',
    description: 'Add, remove, or reorder items inside an existing collection.',
    kind: 'write',
    annotations: { readOnlyHint: false, destructiveHint: false },
    inputSchema: {
      type: 'object',
      properties: {
        collectionId: { type: 'string' },
        addItemIds: { type: 'array', items: { type: 'string' } },
        removeItemIds: { type: 'array', items: { type: 'string' } },
        orderedItemIds: { type: 'array', items: { type: 'string' } },
      },
      required: ['collectionId'],
      additionalProperties: false,
    },
  },
  {
    name: 'delete_items',
    title: 'Delete items',
    description: 'Delete one or more items and remove them from collections.',
    kind: 'destructive',
    annotations: { readOnlyHint: false, destructiveHint: true },
    inputSchema: {
      type: 'object',
      properties: {
        itemIds: { type: 'array', items: { type: 'string' } },
      },
      required: ['itemIds'],
      additionalProperties: false,
    },
  },
  {
    name: 'delete_project',
    title: 'Delete project',
    description: 'Delete a project and all items inside it.',
    kind: 'destructive',
    annotations: { readOnlyHint: false, destructiveHint: true },
    inputSchema: {
      type: 'object',
      properties: { projectId: { type: 'string' } },
      required: ['projectId'],
      additionalProperties: false,
    },
  },
  {
    name: 'delete_collection',
    title: 'Delete collection',
    description: 'Delete a collection without deleting its items.',
    kind: 'destructive',
    annotations: { readOnlyHint: false, destructiveHint: true },
    inputSchema: {
      type: 'object',
      properties: { collectionId: { type: 'string' } },
      required: ['collectionId'],
      additionalProperties: false,
    },
  },
]

const toolMap = new Map(agentToolSpecs.map((spec) => [spec.name, spec]))

export function getAgentTool(name: string): AgentToolSpec | undefined {
  return toolMap.get(name)
}

export function collectVideoRefIds(workspace: Workspace): string[] {
  return workspace.items
    .filter((item) => item.type === 'video' && isVideoRef(item.video))
    .map((item) => videoRefId(item.video!))
}

function summarizeItem(item: Item, workspace: Workspace) {
  return {
    id: item.id,
    projectId: item.projectId,
    projectName: workspace.projects.find((p) => p.id === item.projectId)?.name ?? '',
    type: item.type,
    title: item.title,
    excerpt: excerpt(item.content),
    tags: item.tags,
    versionCount: item.versions.length,
    hasImage: item.type === 'image' && Boolean(item.image),
    hasVideo: item.type === 'video' && Boolean(item.video),
    videoStorage: videoStorageOf(item),
    updatedAt: item.updatedAt,
  }
}

function selectTargetItems(args: Record<string, unknown>, workspace: Workspace): { name: string; items: Item[] } {
  const name = isNonEmpty(args.name) ? args.name.trim() : undefined
  if (args.itemIds !== undefined) {
    if (!isStringArray(args.itemIds)) throw new Error('itemIds must be an array of strings.')
    const ids = cleanStrings(args.itemIds)
    const items = ids.map((id) => {
      const found = workspace.items.find((entry) => entry.id === id)
      if (!found) throw new Error(`Item not found: ${id}`)
      return found
    })
    return { name: name ?? 'Selected items', items }
  }
  if (isNonEmpty(args.collectionId)) {
    const col = workspace.collections.find((c) => c.id === args.collectionId)
    if (!col) throw new Error(`Collection not found: ${args.collectionId}`)
    const items = col.itemIds.flatMap((id) => workspace.items.find((entry) => entry.id === id) ?? [])
    return { name: name ?? col.name, items }
  }
  if (isNonEmpty(args.projectId)) {
    const proj = workspace.projects.find((p) => p.id === args.projectId)
    if (!proj) throw new Error(`Project not found: ${args.projectId}`)
    return {
      name: name ?? proj.name,
      items: workspace.items.filter((entry) => entry.projectId === proj.id),
    }
  }
  return { name: name ?? 'All items', items: workspace.items }
}

function redactedContextPack(name: string, items: Item[], workspace: Workspace): string {
  const sections = items.map((item) => {
    const project = workspace.projects.find((p) => p.id === item.projectId)
    const mediaLine =
      item.type === 'image'
        ? `Reference image: ${item.title} (omitted; pass includeMedia: true to embed)`
        : item.type === 'video'
          ? isVideoRef(item.video)
            ? `Reference video: ${item.title} (stored locally on this device)`
            : `Reference video: ${item.title} (omitted; pass includeMedia: true to embed)`
          : ''
    return [
      `## ${item.title}`,
      `Project: ${project?.name ?? ''} | Type: ${item.type}`,
      item.tags.length ? `Tags: ${item.tags.join(', ')}` : '',
      item.content,
      mediaLine,
    ]
      .filter(Boolean)
      .join('\n\n')
  })
  return [`# ${name}`, ...sections].join('\n\n---\n\n') + '\n'
}

function assertItemIdsExist(ids: string[], workspace: Workspace) {
  for (const id of ids) {
    if (!workspace.items.some((item) => item.id === id)) {
      throw new Error(`Item not found: ${id}`)
    }
  }
}

function assertCollectionIdsExist(ids: string[], workspace: Workspace) {
  for (const id of ids) {
    if (!workspace.collections.some((c) => c.id === id)) {
      throw new Error(`Collection not found: ${id}`)
    }
  }
}

export function prepareAgentCall(
  name: string,
  rawArgs: unknown,
  workspace: Workspace,
): PreparedAgentCall {
  const tool = getAgentTool(name)
  if (!tool) throw new Error(`Unknown tool: ${name}`)
  const args = rawArgs === undefined ? {} : rawArgs
  if (!isRecord(args)) throw new Error('Tool arguments must be an object.')

  switch (name) {
    case 'list_workspace':
      return { tool, args, summary: 'Listed workspace summary.', affectedIds: [] }

    case 'search_items': {
      if (args.query !== undefined && typeof args.query !== 'string')
        throw new Error('query must be a string.')
      if (args.projectId !== undefined && typeof args.projectId !== 'string')
        throw new Error('projectId must be a string.')
      if (args.collectionId !== undefined && typeof args.collectionId !== 'string')
        throw new Error('collectionId must be a string.')
      if (args.type !== undefined && !isItemType(args.type))
        throw new Error('type must be prompt, note, image, or video.')
      if (args.tag !== undefined && typeof args.tag !== 'string')
        throw new Error('tag must be a string.')
      if (args.untaggedOnly !== undefined && typeof args.untaggedOnly !== 'boolean')
        throw new Error('untaggedOnly must be a boolean.')
      if (args.sort !== undefined && !isSort(args.sort))
        throw new Error('Invalid sort order.')
      if (args.limit !== undefined && (typeof args.limit !== 'number' || !Number.isFinite(args.limit) || args.limit < 1))
        throw new Error('limit must be a positive number.')
      return { tool, args, summary: 'Searched library items.', affectedIds: [] }
    }

    case 'get_item': {
      if (!isNonEmpty(args.itemId)) throw new Error('itemId is required.')
      const found = workspace.items.find((entry) => entry.id === args.itemId)
      if (!found) throw new Error(`Item not found: ${args.itemId}`)
      return {
        tool,
        args: { itemId: found.id },
        summary: `Read "${found.title}".`,
        affectedIds: [found.id],
      }
    }

    case 'export_context_pack': {
      const target = selectTargetItems(args, workspace)
      if (args.includeMedia !== undefined && typeof args.includeMedia !== 'boolean')
        throw new Error('includeMedia must be a boolean.')
      return {
        tool,
        args,
        summary: `Exported context pack "${target.name}" (${target.items.length} items).`,
        affectedIds: target.items.map((i) => i.id),
      }
    }

    case 'navigate_view': {
      if (args.itemId !== undefined) {
        if (!isNonEmpty(args.itemId)) throw new Error('itemId must be a non-empty string.')
        const found = workspace.items.find((entry) => entry.id === args.itemId)
        if (!found) throw new Error(`Item not found: ${args.itemId}`)
        return {
          tool,
          args: { view: args.view ?? 'all', id: args.id, itemId: found.id },
          summary: `Opened "${found.title}".`,
          affectedIds: [found.id],
        }
      }
      const view = args.view ?? 'all'
      if (view !== 'all' && view !== 'project' && view !== 'collection')
        throw new Error('view must be all, project, or collection.')
      if (view === 'project') {
        const proj = workspace.projects.find((p) => p.id === args.id)
        if (!proj) throw new Error(`Project not found: ${String(args.id)}`)
        return { tool, args: { view, id: proj.id }, summary: `Navigated to project "${proj.name}".`, affectedIds: [proj.id] }
      }
      if (view === 'collection') {
        const col = workspace.collections.find((c) => c.id === args.id)
        if (!col) throw new Error(`Collection not found: ${String(args.id)}`)
        return { tool, args: { view, id: col.id }, summary: `Navigated to collection "${col.name}".`, affectedIds: [col.id] }
      }
      return { tool, args: { view: 'all' }, summary: 'Navigated to All items.', affectedIds: [] }
    }

    case 'create_project': {
      if (!isNonEmpty(args.name)) throw new Error('Project name is required.')
      const projectName = args.name.trim()
      return {
        tool,
        args: { id: newId(), name: projectName },
        summary: `Create project "${projectName}"`,
        affectedIds: [],
      }
    }

    case 'create_collection': {
      if (!isNonEmpty(args.name)) throw new Error('Collection name is required.')
      const collectionName = args.name.trim()
      const itemIds = args.itemIds === undefined ? [] : isStringArray(args.itemIds) ? cleanStrings(args.itemIds) : null
      if (itemIds === null) throw new Error('itemIds must be an array of strings.')
      assertItemIdsExist(itemIds, workspace)
      return {
        tool,
        args: { id: newId(), name: collectionName, itemIds },
        summary: itemIds.length
          ? `Create collection "${collectionName}" with ${itemIds.length} ${itemIds.length === 1 ? 'item' : 'items'}`
          : `Create collection "${collectionName}"`,
        affectedIds: itemIds,
      }
    }

    case 'save_item': {
      if (!isNonEmpty(args.projectId)) throw new Error('projectId is required.')
      if (!workspace.projects.some((p) => p.id === args.projectId))
        throw new Error(`Project not found: ${args.projectId}`)
      if (!isNonEmpty(args.title)) throw new Error('title is required.')
      if (typeof args.content !== 'string') throw new Error('content must be a string.')
      const tags =
        args.tags === undefined
          ? undefined
          : isStringArray(args.tags)
            ? cleanStrings(args.tags)
            : null
      if (tags === null) throw new Error('tags must be an array of strings.')
      const collectionIds =
        args.collectionIds === undefined
          ? undefined
          : isStringArray(args.collectionIds)
            ? cleanStrings(args.collectionIds)
            : null
      if (collectionIds === null) throw new Error('collectionIds must be an array of strings.')
      if (collectionIds) assertCollectionIdsExist(collectionIds, workspace)

      const existing = isNonEmpty(args.id)
        ? workspace.items.find((item) => item.id === args.id)
        : undefined
      if (!existing) {
        if (args.type !== undefined && args.type !== 'prompt' && args.type !== 'note')
          throw new Error('New agent items must have type "prompt" or "note".')
        const itemType = args.type ?? 'prompt'
        const title = args.title.trim()
        return {
          tool,
          args: {
            id: isNonEmpty(args.id) ? args.id.trim() : newId(),
            projectId: args.projectId,
            type: itemType,
            title,
            content: args.content,
            tags: tags ?? [],
            collectionIds,
          },
          summary: `Create ${itemType} "${title}"`,
          preview: { afterTitle: title, afterContent: excerpt(args.content, 300) },
          affectedIds: [],
        }
      }
      const title = args.title.trim()
      return {
        tool,
        args: {
          id: existing.id,
          projectId: args.projectId,
          title,
          content: args.content,
          tags: tags ?? existing.tags,
          collectionIds,
        },
        summary: `Update ${existing.type} "${title}"`,
        preview: {
          beforeTitle: existing.title,
          beforeContent: excerpt(existing.content, 240),
          afterTitle: title,
          afterContent: excerpt(args.content, 240),
        },
        affectedIds: [existing.id],
      }
    }

    case 'update_collection_items': {
      if (!isNonEmpty(args.collectionId)) throw new Error('collectionId is required.')
      const col = workspace.collections.find((c) => c.id === args.collectionId)
      if (!col) throw new Error(`Collection not found: ${args.collectionId}`)
      const parseIds = (value: unknown, field: string) => {
        if (value === undefined) return undefined
        if (!isStringArray(value)) throw new Error(`${field} must be an array of strings.`)
        const cleaned = cleanStrings(value)
        assertItemIdsExist(cleaned, workspace)
        return cleaned
      }
      const addItemIds = parseIds(args.addItemIds, 'addItemIds')
      const removeItemIds = parseIds(args.removeItemIds, 'removeItemIds')
      const orderedItemIds = parseIds(args.orderedItemIds, 'orderedItemIds')
      return {
        tool,
        args: { collectionId: col.id, addItemIds, removeItemIds, orderedItemIds },
        summary: `Update items in collection "${col.name}"`,
        affectedIds: [col.id, ...(addItemIds ?? []), ...(orderedItemIds ?? [])],
      }
    }

    case 'delete_items': {
      if (!isStringArray(args.itemIds)) throw new Error('itemIds must be an array of strings.')
      const ids = cleanStrings(args.itemIds)
      if (!ids.length) throw new Error('Provide at least one item ID to delete.')
      assertItemIdsExist(ids, workspace)
      const titles = ids.map((id) => workspace.items.find((entry) => entry.id === id)!.title)
      return {
        tool,
        args: { itemIds: ids },
        summary: `Delete ${ids.length} ${ids.length === 1 ? 'item' : 'items'}: ${titles.slice(0, 3).join(', ')}${titles.length > 3 ? '…' : ''}`,
        affectedIds: ids,
      }
    }

    case 'delete_project': {
      if (!isNonEmpty(args.projectId)) throw new Error('projectId is required.')
      const proj = workspace.projects.find((p) => p.id === args.projectId)
      if (!proj) throw new Error(`Project not found: ${args.projectId}`)
      const count = workspace.items.filter((i) => i.projectId === proj.id).length
      return {
        tool,
        args: { projectId: proj.id },
        summary: `Delete project "${proj.name}" (${count} ${count === 1 ? 'item' : 'items'})`,
        affectedIds: [proj.id],
      }
    }

    case 'delete_collection': {
      if (!isNonEmpty(args.collectionId)) throw new Error('collectionId is required.')
      const col = workspace.collections.find((c) => c.id === args.collectionId)
      if (!col) throw new Error(`Collection not found: ${args.collectionId}`)
      return {
        tool,
        args: { collectionId: col.id },
        summary: `Delete collection "${col.name}"`,
        affectedIds: [col.id],
      }
    }

    default:
      throw new Error(`Unknown tool: ${name}`)
  }
}

export function executeReadTool(prepared: PreparedAgentCall, workspace: Workspace): unknown {
  const { tool, args } = prepared
  switch (tool.name) {
    case 'list_workspace':
      return {
        projects: workspace.projects.map((p) => ({
          id: p.id,
          name: p.name,
          itemCount: workspace.items.filter((item) => item.projectId === p.id).length,
          createdAt: p.createdAt,
        })),
        collections: workspace.collections.map((c) => ({
          id: c.id,
          name: c.name,
          itemCount: c.itemIds.length,
        })),
        tags: [...new Set(workspace.items.flatMap((item) => item.tags))].sort(),
        totals: {
          projects: workspace.projects.length,
          collections: workspace.collections.length,
          items: workspace.items.length,
        },
      }

    case 'search_items': {
      const q = typeof args.query === 'string' ? args.query.trim().toLowerCase() : ''
      const collection =
        typeof args.collectionId === 'string'
          ? workspace.collections.find((c) => c.id === args.collectionId)
          : undefined
      if (typeof args.collectionId === 'string' && !collection)
        throw new Error(`Collection not found: ${args.collectionId}`)
      const base = collection
        ? collection.itemIds.flatMap((id) => workspace.items.find((i) => i.id === id) ?? [])
        : workspace.items
      const filtered = base.filter((item) => {
        if (typeof args.projectId === 'string' && item.projectId !== args.projectId) return false
        if (typeof args.type === 'string' && item.type !== args.type) return false
        if (typeof args.tag === 'string' && !item.tags.includes(args.tag)) return false
        if (args.untaggedOnly === true && item.tags.length > 0) return false
        if (!q) return true
        const hay = [
          item.title,
          item.content,
          ...item.tags,
          workspace.projects.find((p) => p.id === item.projectId)?.name ?? '',
        ]
          .join(' ')
          .toLowerCase()
        return hay.includes(q)
      })
      const sorted =
        collection && !args.sort ? filtered : sortItems(filtered, (args.sort as ItemSort) ?? 'recent')
      const limit = typeof args.limit === 'number' ? Math.min(200, Math.floor(args.limit)) : 50
      return {
        total: sorted.length,
        items: sorted.slice(0, limit).map((item) => summarizeItem(item, workspace)),
      }
    }

    case 'get_item': {
      const item = workspace.items.find((entry) => entry.id === args.itemId)
      if (!item) throw new Error(`Item not found: ${String(args.itemId)}`)
      return {
        id: item.id,
        projectId: item.projectId,
        projectName: workspace.projects.find((p) => p.id === item.projectId)?.name ?? '',
        type: item.type,
        title: item.title,
        content: item.content,
        tags: item.tags,
        hasImage: item.type === 'image' && Boolean(item.image),
        hasVideo: item.type === 'video' && Boolean(item.video),
        videoStorage: videoStorageOf(item),
        collectionIds: workspace.collections
          .filter((c) => c.itemIds.includes(item.id))
          .map((c) => c.id),
        versions: item.versions,
        updatedAt: item.updatedAt,
      }
    }

    case 'export_context_pack': {
      const { name, items } = selectTargetItems(args, workspace)
      const markdown =
        args.includeMedia === true
          ? contextPack(name, items, workspace)
          : redactedContextPack(name, items, workspace)
      return { name, itemCount: items.length, markdown }
    }

    case 'navigate_view':
      return args

    default:
      throw new Error(`Not a read tool: ${tool.name}`)
  }
}

export function applyWriteTool(
  prepared: PreparedAgentCall,
  workspace: Workspace,
): { summary: string; affectedIds: string[] } {
  const { tool, args } = prepared
  switch (tool.name) {
    case 'create_project': {
      const id = String(args.id ?? newId())
      const name = String(args.name).trim()
      if (!name) throw new Error('Project name is required.')
      workspace.projects.push({ id, name, createdAt: now() })
      return { summary: `Created project "${name}".`, affectedIds: [id] }
    }

    case 'create_collection': {
      const id = String(args.id ?? newId())
      const name = String(args.name).trim()
      const itemIds = (args.itemIds as string[] | undefined) ?? []
      assertItemIdsExist(itemIds, workspace)
      workspace.collections.push({ id, name, itemIds: [...itemIds] })
      return { summary: `Created collection "${name}".`, affectedIds: [id, ...itemIds] }
    }

    case 'save_item': {
      const projectId = String(args.projectId)
      if (!workspace.projects.some((p) => p.id === projectId))
        throw new Error(`Project not found: ${projectId}`)
      const id = String(args.id ?? newId())
      const existing = workspace.items.find((item) => item.id === id)
      const title = String(args.title).trim()
      const content = String(args.content)
      const tags = cleanStrings((args.tags as string[] | undefined) ?? existing?.tags ?? [])
      const collectionIds = args.collectionIds as string[] | undefined
      if (collectionIds) assertCollectionIdsExist(collectionIds, workspace)

      const next: Item = existing
        ? { ...existing, projectId, title, content, tags }
        : {
            id,
            projectId,
            type: args.type === 'note' ? 'note' : 'prompt',
            title,
            content,
            tags,
            versions: [],
            updatedAt: now(),
          }
      saveItem(workspace, next)
      if (collectionIds) {
        const wanted = new Set(collectionIds)
        workspace.collections.forEach((col) => {
          if (wanted.has(col.id)) col.itemIds = [...new Set([...col.itemIds, id])]
          else if (existing) col.itemIds = col.itemIds.filter((entry) => entry !== id)
        })
      }
      return {
        summary: existing ? `Updated ${next.type} "${title}".` : `Created ${next.type} "${title}".`,
        affectedIds: [id],
      }
    }

    case 'update_collection_items': {
      const collectionId = String(args.collectionId)
      const col = workspace.collections.find((c) => c.id === collectionId)
      if (!col) throw new Error(`Collection not found: ${collectionId}`)
      if (Array.isArray(args.orderedItemIds)) {
        const ordered = cleanStrings(args.orderedItemIds as string[])
        assertItemIdsExist(ordered, workspace)
        col.itemIds = ordered
      }
      if (Array.isArray(args.addItemIds)) {
        const adds = cleanStrings(args.addItemIds as string[])
        assertItemIdsExist(adds, workspace)
        col.itemIds = [...new Set([...col.itemIds, ...adds])]
      }
      if (Array.isArray(args.removeItemIds)) {
        const drops = new Set(args.removeItemIds as string[])
        col.itemIds = col.itemIds.filter((id) => !drops.has(id))
      }
      return {
        summary: `Updated collection "${col.name}" (${col.itemIds.length} items).`,
        affectedIds: [col.id, ...col.itemIds],
      }
    }

    case 'delete_items': {
      const ids = cleanStrings(args.itemIds as string[])
      assertItemIdsExist(ids, workspace)
      removeItems(workspace, new Set(ids))
      return {
        summary: `Deleted ${ids.length} ${ids.length === 1 ? 'item' : 'items'}.`,
        affectedIds: ids,
      }
    }

    case 'delete_project': {
      const projectId = String(args.projectId)
      const proj = workspace.projects.find((p) => p.id === projectId)
      if (!proj) throw new Error(`Project not found: ${projectId}`)
      removeProject(workspace, projectId)
      return { summary: `Deleted project "${proj.name}".`, affectedIds: [projectId] }
    }

    case 'delete_collection': {
      const collectionId = String(args.collectionId)
      const col = workspace.collections.find((c) => c.id === collectionId)
      if (!col) throw new Error(`Collection not found: ${collectionId}`)
      workspace.collections = workspace.collections.filter((c) => c.id !== collectionId)
      return { summary: `Deleted collection "${col.name}".`, affectedIds: [collectionId] }
    }

    default:
      throw new Error(`Not a mutating tool: ${tool.name}`)
  }
}

export function formatToolGuide(mode: AgentMode): string {
  const lines = [
    '# Project V — Browser Agent Tool Guide',
    '',
    `Current permission mode: \`${mode}\``,
    'WebMCP: registers on `document.modelContext` (fallback: `navigator.modelContext`).',
    'JS bridge: `window.projectV.listTools()`, `window.projectV.getState()`, `window.projectV.callTool(name, input)`.',
    '',
    '## Tools',
    ...agentToolSpecs.map(
      (tool) =>
        `- \`${tool.name}\` (${tool.kind}) — ${tool.description}\n  Schema: \`${JSON.stringify(tool.inputSchema)}\``,
    ),
  ]
  return lines.join('\n') + '\n'
}
