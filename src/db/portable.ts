import type { Workspace, Item } from '../types/workspace'

const object = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const string = (value: unknown): value is string => typeof value === 'string'
const nonempty = (value: unknown): value is string =>
  string(value) && value.trim().length > 0
const date = (value: unknown) =>
  string(value) && Number.isFinite(Date.parse(value))
const strings = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every(nonempty)
const unique = (values: string[]) => new Set(values).size === values.length
export const validImage = (value: unknown): value is string =>
  string(value) &&
  /^data:image\/(png|jpeg|gif|webp|avif);base64,[A-Za-z0-9+/]+={0,2}$/.test(
    value,
  )

export const maxVideoBytes = 1024 * 1024 * 1024
export const maxInlineVideoBytes = 50 * 1024 * 1024
export const maxBackupInlineVideoBytes = 100 * 1024 * 1024
export const videoRefPrefix = 'idb-video:'

export const isVideoRef = (value: unknown): value is `idb-video:${string}` =>
  string(value) && /^idb-video:[A-Za-z0-9-]+$/.test(value)

export const videoRefId = (ref: string) => ref.slice(videoRefPrefix.length)

export function validVideoHeader(kind: 'mp4' | 'webm', bytes: Uint8Array): boolean {
  return kind === 'mp4'
    ? bytes.length >= 8 &&
        bytes[4] === 0x66 &&
        bytes[5] === 0x74 &&
        bytes[6] === 0x79 &&
        bytes[7] === 0x70
    : bytes.length >= 4 &&
        bytes[0] === 0x1a &&
        bytes[1] === 0x45 &&
        bytes[2] === 0xdf &&
        bytes[3] === 0xa3
}

export async function validVideoBlob(blob: unknown): Promise<boolean> {
  if (!(blob instanceof Blob)) return false
  if (blob.size < 12 || blob.size > maxVideoBytes) return false
  const mime = blob.type.split(';', 1)[0].trim().toLowerCase()
  if (mime !== 'video/mp4' && mime !== 'video/webm') return false
  const bytes = new Uint8Array(await blob.slice(0, 12).arrayBuffer())
  return validVideoHeader(mime === 'video/mp4' ? 'mp4' : 'webm', bytes)
}

export async function blobToDataUrl(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  const chunks: string[] = []
  for (let i = 0; i < bytes.length; i += 0x8000) {
    chunks.push(String.fromCharCode(...bytes.subarray(i, i + 0x8000)))
  }
  const mime = blob.type.split(';', 1)[0].trim().toLowerCase()
  return `data:${mime};base64,${btoa(chunks.join(''))}`
}

export function validVideo(value: unknown): value is string {
  if (!string(value)) return false
  const prefix = /^data:video\/(mp4|webm);base64,/.exec(value)
  if (!prefix) return false
  const body = value.slice(prefix[0].length)
  const padding = body.endsWith('==') ? 2 : body.endsWith('=') ? 1 : 0
  if (body.length < 16 || body.length % 4 || body.length * .75 - padding > maxInlineVideoBytes ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(body)) return false
  const header = atob(body.slice(0, 12))
  return prefix[1] === 'mp4'
    ? header.slice(4, 8) === 'ftyp'
    : header.startsWith('\x1a\x45\xdf\xa3')
}

export function parseBackup(text: string): Workspace {
  return validateWorkspace(JSON.parse(text))
}

export function validateWorkspace(
  data: unknown,
  { allowLocalVideos = false }: { allowLocalVideos?: boolean } = {},
): Workspace {
  if (
    !object(data) ||
    data.schemaVersion !== 1 ||
    !Array.isArray(data.projects) ||
    !Array.isArray(data.items) ||
    !Array.isArray(data.collections)
  )
    throw new Error('Unsupported or invalid Project V backup.')
  const projects = data.projects
  const items = data.items
  const collections = data.collections
  if (
    !projects.every(
      (p) =>
        object(p) && nonempty(p.id) && nonempty(p.name) && date(p.createdAt),
    )
  )
    throw new Error('Invalid projects.')
  if (!unique(projects.map((p) => p.id)))
    throw new Error('Duplicate project IDs.')
  const projectIds = new Set(projects.map((p) => p.id))
  if (
    !items.every(
      (i) =>
        object(i) &&
        nonempty(i.id) &&
        projectIds.has(i.projectId) &&
        (i.type === 'prompt' || i.type === 'note' || i.type === 'image' || i.type === 'video') &&
        nonempty(i.title) &&
        string(i.content) &&
        strings(i.tags) &&
        unique(i.tags) &&
        date(i.updatedAt) &&
        (i.type !== 'image' || validImage(i.image)) &&
        (i.type !== 'video' ||
          ((validVideo(i.video) || (allowLocalVideos && isVideoRef(i.video))) &&
            (i.poster === undefined || validImage(i.poster)))) &&
        Array.isArray(i.versions) &&
        i.versions.every(
          (v) =>
            object(v) && nonempty(v.id) && string(v.content) && date(v.savedAt),
        ) &&
        unique(i.versions.map((v) => v.id)),
    )
  )
    throw new Error('Invalid items or prompt versions.')
  if (!unique(items.map((i) => i.id))) throw new Error('Duplicate item IDs.')
  const itemIds = new Set(items.map((i) => i.id))
  if (
    !collections.every(
      (c) =>
        object(c) &&
        nonempty(c.id) &&
        nonempty(c.name) &&
        strings(c.itemIds) &&
        unique(c.itemIds) &&
        c.itemIds.every((id) => itemIds.has(id)),
    ) ||
    !unique(collections.map((c) => c.id))
  )
    throw new Error('Invalid collections.')
  return { schemaVersion: 1, projects, items, collections } as Workspace
}

export function contextPack(name: string, items: Item[], workspace: Workspace) {
  const sections = items.map((item) => {
    const project = workspace.projects.find((p) => p.id === item.projectId)
    return [
      `## ${item.title}`,
      `Project: ${project?.name ?? ''} | Type: ${item.type}`,
      item.tags.length ? `Tags: ${item.tags.join(', ')}` : '',
      item.content,
      item.type === 'video'
        ? isVideoRef(item.video)
          ? `Reference video: ${item.title} (stored locally on this device)`
          : `[Reference video](${item.video})`
        : '',
      item.type === 'image' ? `![Reference image](${item.image})` : '',
    ]
      .filter(Boolean)
      .join('\n\n')
  })
  return [`# ${name}`, ...sections].join('\n\n---\n\n') + '\n'
}
