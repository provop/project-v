import 'fake-indexeddb/auto'
import { openDB } from 'idb'
import { describe, expect, it } from 'vitest'
import { createRepository } from '../src/db/workspace'
import {
  contextPack,
  maxVideoBytes,
  parseBackup,
  validVideoBlob,
  videoRefPrefix,
} from '../src/db/portable'
import {
  emptyWorkspace,
  now,
  removeItem,
  removeItems,
  removeProject,
  saveItem,
  sortItems,
} from '../src/types/workspace'
import type { Item } from '../src/types/workspace'

const project = { id: 'moon', name: 'Moonlight Studio', createdAt: now() }
const prompt: Item = {
  id: 'prompt',
  projectId: project.id,
  title: 'Lunar garden',
  type: 'prompt',
  content: 'Imagine a lunar garden.',
  tags: ['fiction'],
  versions: [],
  updatedAt: now(),
}

describe('Workspace', () => {
  it('sorts library items by actual timestamp or natural title without reordering the source', () => {
    const items = [
      { ...prompt, id: 'a', title: 'Study 10', updatedAt: '2026-01-01T10:00:00+05:30' },
      { ...prompt, id: 'b', title: 'Study 2', updatedAt: '2026-01-01T05:00:00.000Z' },
      { ...prompt, id: 'c', title: 'Alpha', updatedAt: '2026-01-01T03:00:00.000Z' },
    ]
    const ids = (list: Item[]) => list.map((item) => item.id)
    expect(ids(sortItems(items, 'recent'))).toEqual(['b', 'a', 'c'])
    expect(ids(sortItems(items, 'oldest'))).toEqual(['c', 'a', 'b'])
    expect(ids(sortItems(items, 'title-asc'))).toEqual(['c', 'b', 'a'])
    expect(ids(sortItems(items, 'title-desc'))).toEqual(['a', 'b', 'c'])
    expect(ids(items)).toEqual(['a', 'b', 'c'])
  })

  it('persists project and prompt across a new database connection', async () => {
    const name = 'test-' + crypto.randomUUID()
    const first = createRepository(name)
    await first.update((data) => {
      data.projects.push(project)
      saveItem(data, prompt)
    })
    await first.close()
    const second = createRepository(name)
    const data = await second.read()
    expect(data.projects).toEqual([project])
    expect(data.items[0].content).toBe(prompt.content)
    expect(data.items[0].versions).toHaveLength(1)
    await second.close()
  })

  it('keeps versions and cleans up collection references on project removal', () => {
    const data = emptyWorkspace()
    data.projects.push(project)
    saveItem(data, prompt)
    saveItem(data, { ...prompt, content: 'A fictional moon garden at dusk.' })
    saveItem(data, {
      ...prompt,
      title: 'Renamed',
      content: 'A fictional moon garden at dusk.',
    })
    expect(data.items[0].versions.map((v) => v.content)).toEqual([
      prompt.content,
      'A fictional moon garden at dusk.',
    ])
    data.collections.push({ id: 'ideas', name: 'Ideas', itemIds: [prompt.id] })
    expect(contextPack('Ideas', data.items, data)).toContain(
      'A fictional moon garden at dusk.',
    )
    expect(parseBackup(JSON.stringify(data))).toEqual(data)
    removeProject(data, project.id)
    expect(data.items).toEqual([])
    expect(data.collections[0].itemIds).toEqual([])
  })

  it('does not create duplicate prompt versions for identical content', () => {
    const data = emptyWorkspace()
    data.projects.push(project)
    saveItem(data, prompt)
    saveItem(data, { ...prompt, content: prompt.content })
    expect(data.items[0].versions).toHaveLength(1)

    saveItem(data, { ...prompt, type: 'note', content: 'Different note' })
    expect(data.items[0].type).toBe('note')
    expect(data.items[0].versions).toHaveLength(1)
  })

  it('removes an item and its collection references', () => {
    const data = emptyWorkspace()
    data.projects.push(project)
    saveItem(data, prompt)
    data.collections.push({ id: 'ideas', name: 'Ideas', itemIds: [prompt.id] })

    removeItem(data, prompt.id)

    expect(data.items).toEqual([])
    expect(data.collections[0].itemIds).toEqual([])
  })

  it('removes multiple items and preserves the relative order of remaining collection references', () => {
    const data = emptyWorkspace()
    data.projects.push(project)
    for (const id of ['a', 'b', 'c', 'd']) saveItem(data, { ...prompt, id })
    data.collections.push({ id: 'ideas', name: 'Ideas', itemIds: ['d', 'a', 'c', 'b'] })
    removeItems(data, new Set(['a', 'b']))
    expect(data.items.map((item) => item.id)).toEqual(['c', 'd'])
    expect(data.collections[0].itemIds).toEqual(['d', 'c'])
    expect(parseBackup(JSON.stringify(data))).toEqual(data)
  })

  it('rejects malformed backups', () => {
    expect(() => parseBackup('{')).toThrow()
  })

  it('persists and round-trips workspaces larger than 10 MB', async () => {
    const name = 'test-' + crypto.randomUUID()
    const repository = createRepository(name)
    const image: Item = {
      ...prompt,
      type: 'image',
      image: 'data:image/png;base64,' + 'AAAA'.repeat(3 * 1024 * 1024),
    }
    await repository.update((data) => {
      data.projects.push(project)
      saveItem(data, image)
    })
    await repository.close()

    const reopened = createRepository(name)
    const data = await reopened.read()
    expect(data.items[0].image).toBe(image.image)
    expect(parseBackup(JSON.stringify(data))).toEqual(data)
    await reopened.close()
  })

  it('rejects invalid updates before they can corrupt the database', async () => {
    const repository = createRepository('test-' + crypto.randomUUID())
    await repository.update((data) => data.projects.push(project))
    await expect(
      repository.update((data) => {
        data.collections.push({ id: 'bad', name: 'Bad', itemIds: ['missing'] })
      }),
    ).rejects.toThrow('Invalid collections.')
    expect(await repository.read()).toEqual({ ...emptyWorkspace(), projects: [project] })
    await repository.close()
  })

  it('rejects invalid backup references', () => {
    const data = emptyWorkspace()
    data.items.push(prompt)
    expect(() => parseBackup(JSON.stringify(data))).toThrow()
  })

  it('rejects malformed stored records', async () => {
    const name = 'test-' + crypto.randomUUID()
    const database = await openDB(name, 1, {
      upgrade(db) {
        db.createObjectStore('workspace')
      },
    })
    await database.put('workspace', { schemaVersion: 1, projects: [], items: 'bad', collections: [] }, 'main')
    database.close()

    const repository = createRepository(name)
    await expect(repository.read()).rejects.toThrow()
    await expect(repository.update(() => undefined)).rejects.toThrow()
    await repository.close()
  })

  it('does not overwrite committed records if an update fails', async () => {
    const repository = createRepository('test-' + crypto.randomUUID())
    await repository.update((data) => {
      data.projects.push(project)
    })
    await expect(
      repository.update((data) => {
        data.projects = []
        throw new Error('Cancelled update')
      }),
    ).rejects.toThrow('Cancelled update')
    expect((await repository.read()).projects).toEqual([project])
    await repository.close()
  })
})

it('videos survive backup and remain portable without accepting remote sources', () => {
  const data = emptyWorkspace()
  data.projects.push(project)
  const video = 'data:video/mp4;base64,AAAAGGZ0eXBpc29t'
  const clip: Item = { ...prompt, type: 'video', video }
  saveItem(data, clip)
  const restored = parseBackup(JSON.stringify(data))
  expect(restored.items[0].video).toBe(video)
  expect(contextPack('Clips', restored.items, restored)).toContain(video)
  for (const bad of [
    undefined,
    'https://example.com/clip.mp4',
    'data:video/webm;base64,AAAAAAAAAAAAAAAA',
    'idb-video:local-only',
  ]) {
    expect(() => parseBackup(JSON.stringify({ ...data, items: [{ ...clip, video: bad }] }))).toThrow()
  }
  expect(() => parseBackup(JSON.stringify({ ...data, items: [{ ...clip, poster: 'https://example.com/p.jpg' }] }))).toThrow()
})

it('stores large-capacity video blobs in IndexedDB, cleans up orphans, and exports portable backups', async () => {
  expect(maxVideoBytes).toBeGreaterThanOrEqual(500 * 1024 * 1024)

  const mp4Bytes = new Uint8Array([0, 0, 0, 20, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d, 1, 2, 3, 4])
  const webmBytes = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 3, 4])
  const mp4Blob = new Blob([mp4Bytes], { type: 'video/mp4; codecs=avc1' })
  const webmBlob = new Blob([webmBytes], { type: 'video/webm' })

  expect(await validVideoBlob(mp4Blob)).toBe(true)
  expect(await validVideoBlob(webmBlob)).toBe(true)
  expect(await validVideoBlob(new Blob([new Uint8Array(16)], { type: 'video/webm' }))).toBe(false)

  const dbName = 'test-' + crypto.randomUUID()
  const repository = createRepository(dbName)
  const videoId1 = 'vid-1'
  const videoId2 = 'vid-2'
  const clip1: Item = {
    ...prompt,
    id: 'clip-1',
    type: 'video',
    title: 'Primary clip',
    video: videoRefPrefix + videoId1,
  }
  const clip2: Item = {
    ...prompt,
    id: 'clip-2',
    type: 'video',
    title: 'Second clip',
    video: videoRefPrefix + videoId2,
  }

  await repository.update(
    (data) => {
      data.projects.push(project)
      saveItem(data, clip1)
      saveItem(data, clip2)
      data.collections.push({ id: 'reel', name: 'Reel', itemIds: [clip1.id, clip2.id] })
    },
    { [videoId1]: mp4Blob, [videoId2]: webmBlob },
  )

  const storedBlob = await repository.readVideo(clip1.video!)
  expect(storedBlob?.size).toBe(mp4Bytes.length)
  expect(new Uint8Array(await storedBlob!.arrayBuffer())).toEqual(mp4Bytes)

  const workspace = await repository.read()
  expect(contextPack('Reel', workspace.items, workspace)).toContain(
    'Reference video: Primary clip (stored locally on this device)',
  )

  await expect(
    repository.update((data) => {
      saveItem(data, { ...clip1, video: videoRefPrefix + 'missing-blob' })
    }),
  ).rejects.toThrow('Missing local video data.')
  expect((await repository.read()).items.find((i) => i.id === clip1.id)?.video).toBe(clip1.video)

  const full = await repository.exportBackup()
  expect(full.skippedVideos).toBe(0)
  expect(parseBackup(JSON.stringify(full.backup)).items).toHaveLength(2)

  const trimmed = await repository.exportBackup({ maxInlineBytes: 12 })
  expect(trimmed.skippedVideos).toBe(2)
  expect(trimmed.backup.items).toEqual([])
  expect(trimmed.backup.collections[0].itemIds).toEqual([])

  await repository.update((data) => removeItem(data, clip1.id))
  expect(await repository.readVideo(clip1.video!)).toBeUndefined()
  expect(await repository.readVideo(clip2.video!)).toBeDefined()
  await repository.close()
})
