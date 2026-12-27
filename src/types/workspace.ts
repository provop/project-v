export interface Project {
  id: string
  name: string
  createdAt: string
}

export interface Collection {
  id: string
  name: string
  itemIds: string[]
}

export interface PromptVersion {
  id: string
  content: string
  savedAt: string
}

export interface Item {
  id: string
  projectId: string
  type: 'prompt' | 'note' | 'image' | 'video'
  title: string
  content: string
  tags: string[]
  image?: string
  video?: string
  poster?: string
  versions: PromptVersion[]
  updatedAt: string
}

export interface Workspace {
  schemaVersion: 1
  projects: Project[]
  collections: Collection[]
  items: Item[]
}

export type ItemSort = 'recent' | 'oldest' | 'title-asc' | 'title-desc'

export function sortItems(items: Item[], order: ItemSort): Item[] {
  return [...items].sort((a, b) => {
    if (order === 'title-asc') return a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' })
    if (order === 'title-desc') return b.title.localeCompare(a.title, undefined, { numeric: true, sensitivity: 'base' })
    const difference = Date.parse(b.updatedAt) - Date.parse(a.updatedAt)
    return order === 'oldest' ? -difference : difference
  })
}

export const emptyWorkspace = (): Workspace => ({
  schemaVersion: 1,
  projects: [],
  collections: [],
  items: [],
})
export const newId = () => crypto.randomUUID()
export const now = () => new Date().toISOString()

export function saveItem(workspace: Workspace, draft: Item) {
  const previous = workspace.items.find((item) => item.id === draft.id)
  const versions = previous?.versions ?? []
  const changed = !previous || previous.content !== draft.content
  const item = {
    ...draft,
    updatedAt: now(),
    versions:
      draft.type === 'prompt' && changed
        ? [...versions, { id: newId(), content: draft.content, savedAt: now() }]
        : versions,
  }
  workspace.items = [
    ...workspace.items.filter((existing) => existing.id !== item.id),
    item,
  ]
}

export function removeItems(workspace: Workspace, ids: ReadonlySet<string>) {
  workspace.items = workspace.items.filter((item) => !ids.has(item.id))
  workspace.collections.forEach((collection) => {
    collection.itemIds = collection.itemIds.filter((itemId) => !ids.has(itemId))
  })
}

export function removeItem(workspace: Workspace, id: string) {
  removeItems(workspace, new Set([id]))
}

export function removeProject(workspace: Workspace, id: string) {
  const itemIds = new Set(workspace.items.filter((item) => item.projectId === id).map((item) => item.id))
  removeItems(workspace, itemIds)
  workspace.projects = workspace.projects.filter((project) => project.id !== id)
}
