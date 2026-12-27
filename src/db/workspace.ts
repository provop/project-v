import { openDB } from 'idb'
import { emptyWorkspace } from '../types/workspace'
import type { Item, Workspace } from '../types/workspace'
import {
  blobToDataUrl,
  isVideoRef,
  maxBackupInlineVideoBytes,
  maxInlineVideoBytes,
  validVideoBlob,
  validateWorkspace,
  videoRefId,
} from './portable'

export function createRepository(name = 'project-v') {
  const database = openDB(name, 2, {
    upgrade(db) {
      if (!db.objectStoreNames.contains('workspace')) db.createObjectStore('workspace')
      if (!db.objectStoreNames.contains('videos')) db.createObjectStore('videos')
    },
  })

  return {
    async read(): Promise<Workspace> {
      const stored = await (await database).get('workspace', 'main')
      return stored === undefined
        ? emptyWorkspace()
        : validateWorkspace(stored, { allowLocalVideos: true })
    },
    async readVideo(ref: string): Promise<Blob | undefined> {
      if (!isVideoRef(ref)) return undefined
      const blob = await (await database).get('videos', videoRefId(ref))
      return blob instanceof Blob ? blob : undefined
    },
    async update(
      change: (workspace: Workspace) => void,
      pendingVideos?: Record<string, Blob>,
      protectedVideoIds?: ReadonlySet<string>,
    ): Promise<Workspace> {
      if (pendingVideos) {
        for (const blob of Object.values(pendingVideos)) {
          if (!(await validVideoBlob(blob))) throw new Error('Choose a valid MP4 or WebM video.')
        }
      }
      const transaction = (await database).transaction(['workspace', 'videos'], 'readwrite')
      try {
        const workspaceStore = transaction.objectStore('workspace')
        const videoStore = transaction.objectStore('videos')
        const stored = await workspaceStore.get('main')
        const workspace =
          stored === undefined
            ? emptyWorkspace()
            : validateWorkspace(stored, { allowLocalVideos: true })
        change(workspace)
        const validated = validateWorkspace(workspace, { allowLocalVideos: true })
        const referencedIds = new Set(
          validated.items
            .filter((item) => item.type === 'video' && isVideoRef(item.video))
            .map((item) => videoRefId(item.video!)),
        )
        if (pendingVideos) {
          for (const [id, blob] of Object.entries(pendingVideos)) {
            if (referencedIds.has(id)) await videoStore.put(blob, id)
          }
        }
        for (const id of referencedIds) {
          if ((await videoStore.getKey(id)) === undefined) {
            throw new Error('Missing local video data.')
          }
        }
        for (const key of await videoStore.getAllKeys()) {
          if (typeof key === 'string' && !referencedIds.has(key) && !protectedVideoIds?.has(key)) {
            await videoStore.delete(key)
          }
        }
        await workspaceStore.put(validated, 'main')
        await transaction.done
        return validated
      } catch (error) {
        try {
          transaction.abort()
        } catch {
          /* Transaction already ended. */
        }
        await transaction.done.catch(() => undefined)
        throw error
      }
    },
    async pruneUnusedVideos(protectedVideoIds?: ReadonlySet<string>): Promise<void> {
      const transaction = (await database).transaction(['workspace', 'videos'], 'readwrite')
      try {
        const stored = await transaction.objectStore('workspace').get('main')
        const workspace =
          stored === undefined
            ? emptyWorkspace()
            : validateWorkspace(stored, { allowLocalVideos: true })
        const referencedIds = new Set(
          workspace.items
            .filter((item) => item.type === 'video' && isVideoRef(item.video))
            .map((item) => videoRefId(item.video!)),
        )
        const videoStore = transaction.objectStore('videos')
        for (const key of await videoStore.getAllKeys()) {
          if (typeof key === 'string' && !referencedIds.has(key) && !protectedVideoIds?.has(key)) {
            await videoStore.delete(key)
          }
        }
        await transaction.done
      } catch (error) {
        try {
          transaction.abort()
        } catch {
          /* Transaction already ended. */
        }
        await transaction.done.catch(() => undefined)
        throw error
      }
    },
    async exportBackup({
      maxInlineBytes = maxInlineVideoBytes,
      maxTotalInlineBytes = maxBackupInlineVideoBytes,
    }: { maxInlineBytes?: number; maxTotalInlineBytes?: number } = {}): Promise<{
      backup: Workspace
      skippedVideos: number
    }> {
      const db = await database
      const workspace = await this.read()
      let totalInlined = 0
      let skippedVideos = 0
      const exportedItems: Item[] = []
      const keptIds = new Set<string>()
      for (const item of workspace.items) {
        if (item.type === 'video' && isVideoRef(item.video)) {
          const blob = await db.get('videos', videoRefId(item.video))
          if (
            blob instanceof Blob &&
            blob.size <= maxInlineBytes &&
            totalInlined + blob.size <= maxTotalInlineBytes
          ) {
            totalInlined += blob.size
            exportedItems.push({ ...item, video: await blobToDataUrl(blob) })
            keptIds.add(item.id)
          } else {
            skippedVideos++
          }
        } else {
          exportedItems.push(item)
          keptIds.add(item.id)
        }
      }
      const backup = validateWorkspace({
        schemaVersion: 1,
        projects: workspace.projects,
        items: exportedItems,
        collections: workspace.collections.map((c) => ({
          ...c,
          itemIds: c.itemIds.filter((id) => keptIds.has(id)),
        })),
      })
      return { backup, skippedVideos }
    },
    async close() {
      ;(await database).close()
    },
  }
}
