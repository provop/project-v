import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { readFile } from 'node:fs/promises'

type TestBridge = {
  version: number
  listTools: () => Array<{ name: string; kind: string }>
  getMode: () => string
  getState: () => { mode: string; itemCount: number; pendingCount: number; undoCount: number }
  callTool: (name: string, input?: Record<string, unknown>) => Promise<{
    status: string
    tool: string
    summary?: string
    error?: string
  }>
}

const date = '2026-01-01T00:00:00.000Z'
const image =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jXlEAAAAASUVORK5CYII='
const project = { id: 'studio', name: 'Moonlight Studio', createdAt: date }
const prompt = {
  id: 'p1',
  projectId: project.id,
  type: 'prompt',
  title: 'Lunar garden',
  content: 'Imagine a fictional lunar garden in soft light.',
  tags: ['lighting'],
  versions: [
    {
      id: 'v1',
      content: 'Imagine a fictional lunar garden in soft light.',
      savedAt: date,
    },
  ],
  updatedAt: date,
}
const note = {
  id: 'n1',
  projectId: project.id,
  type: 'note',
  title: 'Palette notes',
  content: 'Amber and sage, with deep charcoal.',
  tags: ['palette'],
  versions: [],
  updatedAt: date,
}
const reference = {
  id: 'i1',
  projectId: project.id,
  type: 'image',
  title: 'Reference swatch',
  content: 'Fictional sample image.',
  tags: ['palette'],
  image: 'data:image/png;base64,' + image,
  versions: [],
  updatedAt: date,
}
const fixture = {
  schemaVersion: 1,
  projects: [project],
  items: [prompt, note, reference],
  collections: [
    { id: 'c1', name: 'Visual studies', itemIds: [prompt.id, note.id] },
  ],
}

const item = (page: Page, name: string) =>
  page.locator('.item-select').filter({ hasText: name })
const status = (page: Page, message: string) =>
  expect(page.getByRole('status')).toContainText(message)

async function open(page: Page) {
  await page.goto('/')
  await expect(
    page.getByRole('button', { name: 'Create project' }),
  ).toBeEnabled()
}

async function importFixture(page: Page) {
  await open(page)
  page.once('dialog', (dialog) => dialog.accept())
  await page.locator('input[accept="application/json,.json"]').setInputFiles({
    name: 'fictional.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(fixture)),
  })
  await status(page, 'Backup imported.')
  await expect(page.locator('.item-select')).toHaveCount(3)
}

test('opening follows scroll and gives keyboard access to the workspace', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Project V', exact: true })).toBeInViewport()
  const art = page.locator('.ridge img')
  await expect.poll(() => art.evaluate((image) => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
  const frame = page.locator('.ridge')
  const crop = await frame.evaluate(element => getComputedStyle(element).clipPath)
  await page.evaluate(() => scrollTo(0, innerHeight * .76))
  await expect.poll(() => frame.evaluate(element => getComputedStyle(element).clipPath)).not.toBe(crop)
  await expect(page.locator('.print-controls')).toHaveCSS('opacity', '0')
  await expect.poll(() => page.locator('.projection').evaluate(element => Math.round(element.getBoundingClientRect().top))).toBe(0)
  await page.evaluate(() => scrollTo(0, 0))
  await expect.poll(() => frame.evaluate(element => getComputedStyle(element).clipPath)).toBe(crop)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(page.locator('.print-controls')).toHaveCSS('opacity', '1')
  await expect(art).toHaveCSS('animation-name', 'none')
  await expect(page.locator('.projection')).toHaveCSS('position', 'relative')
  await expect(page.locator('html')).not.toHaveClass(/lenis/)
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: 'Open workspace' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog', { name: 'Guided tour' })).toBeVisible()
  await page.getByRole('button', { name: 'Skip tour' }).click()
  await expect(page.getByRole('main')).toBeFocused()
  await expect(page.getByRole('heading', { name: 'All items', exact: true })).toBeInViewport()
})

test('the title recenters when returning from the gallery after a resize', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  const title = page.getByRole('heading', { name: 'Project V', exact: true })
  await expect(title).toBeInViewport()
  await page.evaluate(() => scrollTo(0, innerHeight * 2.58))
  await expect(page.locator('.workflow')).toBeInViewport()
  await page.setViewportSize({ width: 390, height: 844 })
  await page.evaluate(() => scrollTo(0, 0))
  await expect(title).toBeInViewport({ ratio: 0.99 })
  await expect.poll(() => title.evaluate(el => {
    const box = el.getBoundingClientRect()
    return Math.abs(box.x + box.width / 2 - innerWidth / 2)
  })).toBeLessThan(1)
})

test('cinematic chapters, reference controls and example versions lead to a clean workspace', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Scroll to explore' }).click()
  const next = page.getByRole('button', { name: 'Next reference' })
  await expect(next).toBeInViewport()
  await next.click()
  await expect(page.locator('.print-controls')).toContainText('Open sky')
  await next.press('ArrowLeft')
  await expect(page.locator('.print-controls')).toContainText('Last light')
  await page.getByRole('button', { name: 'Workflow', exact: true }).click()
  const v = page.getByRole('button', { name: 'Version 1' })
  await expect(v).toBeInViewport()
  await v.click()
  await expect(page.locator('.proof-copy p')).toContainText('volcanic ridge')
  await page.getByRole('button', { name: 'Start creating' }).click()
  await page.getByRole('button', { name: 'Skip tour' }).click()
  await expect(page.locator('html')).not.toHaveClass(/lenis/)
  await expect(page.locator('.item-select')).toHaveCount(0)
  await page.getByRole('button', { name: 'Replay introduction' }).click()
  await expect(page.locator('.title-block')).toBeInViewport()
})

test('first-run tour highlights real controls, allows creating work and can be replayed', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Open workspace' }).click()
  const tour = page.getByRole('dialog', { name: 'Guided tour' })
  await expect(tour.getByRole('heading', { name: 'Welcome to your workspace' })).toBeFocused()
  await expect(page.locator('[data-tour="workspace"]')).toHaveAttribute('data-tour-highlight', '')
  await tour.getByRole('button', { name: 'Next' }).click()
  await expect(page.locator('[data-tour="projects"]')).toHaveAttribute('data-tour-highlight', '')
  await page.getByRole('button', { name: 'New project' }).click()
  await page.getByRole('textbox', { name: 'New project' }).fill('Tour project')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await status(page, 'Created.')
  await tour.getByRole('button', { name: 'Next' }).click()
  await expect(page.locator('[data-tour="create"]')).toHaveAttribute('data-tour-highlight', '')
  await page.getByRole('button', { name: 'Prompt', exact: true }).click()
  await expect(page.getByLabel('Title', { exact: true })).toBeFocused()
  await expect(page.locator('[data-tour="editor"]')).toHaveAttribute('data-tour-highlight', '')
  await page.getByLabel('Title', { exact: true }).fill('A fictional first idea')
  await page.getByLabel('Content', { exact: true }).fill('My example prompt')
  await page.getByRole('button', { name: 'Save prompt' }).click()
  await status(page, 'Saved locally.')
  await tour.getByRole('button', { name: 'Next' }).click()
  await expect(page.locator('[data-tour="search"]')).toHaveAttribute('data-tour-highlight', '')
  await tour.getByRole('button', { name: 'Next' }).click()
  await expect(page.locator('[data-tour="collections"]')).toHaveAttribute('data-tour-highlight', '')
  await tour.getByRole('button', { name: 'Next' }).click()
  await expect(page.locator('[data-tour="backup"]')).toHaveAttribute('data-tour-highlight', '')
  await tour.getByRole('button', { name: 'Finish tour' }).click()
  await expect(tour).toHaveCount(0)
  await page.reload()
  await expect(item(page, 'A fictional first idea')).toBeVisible()
  await expect(tour).toHaveCount(0)
  await item(page, 'A fictional first idea').click()
  await page.getByLabel('Content', { exact: true }).fill('An unsaved edit')
  await page.getByRole('button', { name: 'Guided tour', exact: true }).click()
  await expect(tour).toBeVisible()
  await expect(page.getByLabel('Content', { exact: true })).toHaveValue('An unsaved edit')
  await page.keyboard.press('Escape')
  await expect(tour).toHaveCount(0)
  await expect(page.getByLabel('Content', { exact: true })).toHaveValue('An unsaved edit')
  await expect(page.locator('[data-tour-highlight]')).toHaveCount(0)
})

test('mobile guided tour reveals navigation, supports back and remembers skipping', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto('/')
  await page.getByRole('button', { name: 'Open workspace' }).click()
  const tour = page.getByRole('dialog', { name: 'Guided tour' })
  await tour.getByRole('button', { name: 'Next' }).click()
  await expect(page.getByRole('button', { name: 'Toggle navigation' })).toHaveAttribute('aria-expanded', 'true')
  await expect(page.locator('[data-tour="projects"]')).toHaveAttribute('data-tour-highlight', '')
  await tour.getByRole('button', { name: 'Next' }).click()
  await expect(page.getByRole('button', { name: 'Toggle navigation' })).toHaveAttribute('aria-expanded', 'false')
  await expect(page.locator('[data-tour="first-project"]')).toHaveAttribute('data-tour-highlight', '')
  await tour.getByRole('button', { name: 'Back' }).click()
  await expect(tour.getByRole('heading', { name: 'Give your ideas a project' })).toBeVisible()
  await page.getByRole('button', { name: 'New project' }).click()
  await page.getByRole('textbox', { name: 'New project' }).fill('Tour rehearsal')
  await page.getByRole('button', { name: 'Cancel', exact: true }).click()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  const violations = (await new AxeBuilder({ page }).analyze()).violations.filter((entry) => ['critical', 'serious'].includes(entry.impact ?? ''))
  expect(violations).toEqual([])
  await tour.getByRole('button', { name: 'Skip tour' }).click()
  await expect(tour).toHaveCount(0)
  await page.reload()
  await page.getByRole('button', { name: 'Open workspace' }).click()
  await expect(tour).toHaveCount(0)
  await page.getByRole('button', { name: 'Take guided tour' }).click()
  await expect(tour).toBeVisible()
})

test('creates, edits, restores and reloads a prompt offline', async ({
  page,
  context,
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await open(page)
  await page.getByRole('button', { name: 'Create project' }).click()
  await page
    .getByRole('textbox', { name: 'New project' })
    .fill('Moonlight Studio')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await page.getByRole('button', { name: 'Prompt', exact: true }).click()
  await expect(page.getByLabel('Title', { exact: true })).toBeFocused()
  await page.getByLabel('Title', { exact: true }).fill('Lunar garden')
  await page
    .getByLabel('Content', { exact: true })
    .fill('First fictional prompt')
  await page
    .getByLabel('Tags (comma separated)')
    .fill('lighting, lighting, fiction')
  await page.getByRole('button', { name: 'Save prompt' }).click()
  await status(page, 'Saved locally.')
  await page
    .getByLabel('Content', { exact: true })
    .fill('Second fictional prompt')
  await page.keyboard.press('Control+s')
  await expect(page.getByText('Version 2', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Restore', exact: true }).click()
  await expect(page.getByText('Version 3', { exact: true })).toBeVisible()
  await expect(page.getByLabel('Content', { exact: true })).toHaveValue(
    'First fictional prompt',
  )
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller))
  // Cloudflare redirects /index.html to /, so sw.js must never cache or serve a redirected shell.
  const swText = await page.evaluate(async () => (await fetch('/sw.js')).text())
  expect(swText).not.toContain('"./index.html"')
  expect(swText).toContain('!cached.redirected')
  await context.setOffline(true)
  await page.reload()
  await expect(page.getByRole('button', { name: 'Open workspace' })).toHaveCount(0)
  for (const asset of ['/ridge.webp', '/studies.webp']) {
    expect(await page.evaluate(async src => (await fetch(src)).ok, asset)).toBe(true)
  }
  const offlineManifest = await page.evaluate(async () => {
    const manifest = await (await fetch('/manifest.webmanifest')).json()
    return Promise.all(manifest.icons.map(async (icon: { src: string; sizes: string }) => {
      const bitmap = await createImageBitmap(await (await fetch(icon.src)).blob())
      const sizes = `${bitmap.width}x${bitmap.height}`
      bitmap.close()
      return sizes === icon.sizes
    }))
  })
  expect(offlineManifest).toEqual([true, true])
  await item(page, 'Lunar garden').click()
  await expect(page.getByLabel('Content', { exact: true })).toHaveValue(
    'First fictional prompt',
  )
  await expect(page.getByLabel('Tags (comma separated)')).toHaveValue(
    'lighting, fiction',
  )
  expect(errors).toEqual([])
})

test('searches, filters, switches layouts and navigates with the keyboard', async ({
  page,
}) => {
  await importFixture(page)
  await expect(item(page, 'Lunar garden').locator('.cover')).toContainText(
    'Imagine a fictional lunar garden in soft light.',
  )
  await expect(item(page, 'Lunar garden').locator('.cover img')).toHaveCount(0)
  await item(page, 'Lunar garden').click()
  await expect(page.getByLabel('Content', { exact: true })).toHaveValue(
    'Imagine a fictional lunar garden in soft light.',
  )
  await page.getByRole('button', { name: 'Close editor' }).click()
  await expect(
    page.getByRole('button', { name: 'Gallery view' }),
  ).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Gallery view' }).click()
  await expect(page.locator('.item-list')).toHaveClass(/gallery/)
  await page.getByRole('button', { name: 'List view' }).click()
  await expect(page.locator('.item-list')).toHaveClass(/list/)
  await page.getByLabel('Filter item type').selectOption('note')
  await expect(page.locator('.item-select')).toHaveCount(1)
  await page.getByLabel('Filter item type').selectOption('all')
  await page.getByLabel('Filter tag').selectOption('palette')
  await expect(page.locator('.item-select')).toHaveCount(2)
  await page.getByLabel('Filter tag').selectOption('')
  await page.keyboard.press('Control+k')
  await expect(page.getByLabel('Global search')).toBeFocused()
  await page.getByLabel('Global search').fill('soft light')
  await expect(page.locator('.item-select')).toHaveCount(1)
  const filteredDownload = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Context pack' }).click()
  const filteredPack = await filteredDownload
  const filteredText = await readFile((await filteredPack.path())!, 'utf8')
  expect(filteredText).toContain('Lunar garden')
  expect(filteredText).not.toContain('Palette notes')
  await page.getByLabel('Global search').fill('nothing matches')
  await expect(
    page.getByRole('heading', { name: 'No matching items' }),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Clear filters' }).click()
  await expect(page.locator('.item-select')).toHaveCount(3)
  await page.locator('.item-select').first().focus()
  await page.keyboard.press('ArrowDown')
  await expect(page.locator('.item-select').nth(1)).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('region', { name: 'Item editor' })).toBeVisible()
  await page.getByRole('button', { name: 'Close editor' }).click()
  await page.getByRole('button', { name: 'Gallery view' }).click()
  await expect(page.locator('.item-list')).toHaveClass(/gallery/)
})

test('sorts the library and global search while retaining manually ordered collections', async ({ page }) => {
  await importFixture(page)
  const titles = page.locator('.item-select strong')
  const sort = page.getByRole('combobox', { name: 'Sort items' })
  await sort.selectOption('title-desc')
  await expect(titles).toHaveText(['Reference swatch', 'Palette notes', 'Lunar garden'])
  await page.getByLabel('Global search').fill('Moonlight Studio')
  await expect(titles).toHaveText(['Reference swatch', 'Palette notes', 'Lunar garden'])
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Context pack' }).click()
  const pack = await download
  const markdown = await readFile((await pack.path())!, 'utf8')
  expect(markdown.indexOf('## Reference swatch')).toBeLessThan(markdown.indexOf('## Lunar garden'))
  await page.getByRole('navigation', { name: 'Library' }).getByRole('button', { name: /Visual studies/ }).click()
  await expect(sort).toHaveCount(0)
  await expect(titles).toHaveText(['Lunar garden', 'Palette notes'])
  await page.getByRole('navigation', { name: 'Library' }).getByRole('button', { name: /All items/ }).click()
  await expect(sort).toHaveValue('title-desc')
  await sort.selectOption('title-asc')
  await expect(titles).toHaveText(['Lunar garden', 'Palette notes', 'Reference swatch'])
})

test('duplicates current prompt edits into an independent item and duplicates reference images', async ({ page }) => {
  await importFixture(page)
  await page.getByRole('navigation', { name: 'Library' }).getByRole('button', { name: /Visual studies/ }).click()
  await item(page, 'Lunar garden').click()
  await page.getByLabel('Content', { exact: true }).fill('A fictional alternate prompt.')
  await page.getByLabel('Tags (comma separated)').fill('lighting, variant, variant')
  await page.getByRole('button', { name: 'Duplicate', exact: true }).click()
  await status(page, 'Copy saved locally.')
  await expect(page.getByLabel('Title', { exact: true })).toHaveValue('Lunar garden (copy)')
  await expect(page.getByLabel('Tags (comma separated)')).toHaveValue('lighting, variant')
  await expect(page.getByText('Version 1', { exact: true })).toBeVisible()
  await expect(page.getByText('Version 2', { exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: 'Close editor' }).click()
  await expect(page.locator('.item-select strong')).toHaveText(['Lunar garden', 'Palette notes', 'Lunar garden (copy)'])
  await page.locator('.item-select strong').filter({ hasText: /^Lunar garden$/ }).click()
  await expect(page.getByLabel('Content', { exact: true })).toHaveValue(prompt.content)
  await expect(page.getByLabel('Tags (comma separated)')).toHaveValue('lighting')
  await page.getByRole('button', { name: 'Close editor' }).click()
  await page.getByRole('navigation', { name: 'Library' }).getByRole('button', { name: /All items/ }).click()
  await item(page, 'Reference swatch').click()
  await page.getByRole('button', { name: 'Duplicate', exact: true }).click()
  await status(page, 'Copy saved locally.')
  await expect(page.getByLabel('Title', { exact: true })).toHaveValue('Reference swatch (copy)')
  await expect(page.locator('.reference-image')).toHaveAttribute('src', reference.image)
  await page.getByRole('button', { name: 'Close editor' }).click()
  await item(page, 'Palette notes').click()
  await page.getByRole('button', { name: 'Duplicate', exact: true }).click()
  await status(page, 'Copy saved locally.')
  await expect(page.getByLabel('Title', { exact: true })).toHaveValue('Palette notes (copy)')
  await expect(page.getByLabel('Content', { exact: true })).toHaveValue(note.content)
  await page.reload()
  await expect(page.locator('.item-select')).toHaveCount(6)
  await item(page, 'Lunar garden (copy)').click()
  await expect(page.getByLabel('Content', { exact: true })).toHaveValue('A fictional alternate prompt.')
})

test('stale renaming cannot restore a project or collection deleted in another tab', async ({ page, context }) => {
  await importFixture(page)
  const nav = page.getByRole('navigation', { name: 'Library' })
  await nav.getByRole('button', { name: /Moonlight Studio/ }).click()
  await page.getByRole('button', { name: 'Rename', exact: true }).click()
  await page.getByRole('textbox', { name: 'Rename project' }).fill('Stale project name')
  const other = await context.newPage()
  await other.goto('/')
  const otherNav = other.getByRole('navigation', { name: 'Library' })
  await otherNav.getByRole('button', { name: /Moonlight Studio/ }).click()
  other.once('dialog', (dialog) => dialog.accept())
  await other.getByRole('button', { name: 'Delete', exact: true }).click()
  await status(other, 'Deleted.')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await status(page, 'This project was deleted in another tab.')
  await page.reload()
  await expect(nav.getByRole('button', { name: /All items/ })).toBeEnabled()
  await expect(nav.getByRole('button', { name: /Moonlight Studio|Stale project name/ })).toHaveCount(0)
  await nav.getByRole('button', { name: /Visual studies/ }).click()
  await page.getByRole('button', { name: 'Rename', exact: true }).click()
  await page.getByRole('textbox', { name: 'Rename collection' }).fill('Stale collection name')
  await otherNav.getByRole('button', { name: /Visual studies/ }).click()
  other.once('dialog', (dialog) => dialog.accept())
  await other.getByRole('button', { name: 'Delete', exact: true }).click()
  await status(other, 'Deleted.')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await status(page, 'This collection was deleted in another tab.')
  await page.reload()
  await expect(nav.getByRole('button', { name: /All items/ })).toBeEnabled()
  await expect(nav.getByRole('button', { name: /Visual studies|Stale collection name/ })).toHaveCount(0)
})

test('bulk selection exports, organizes, moves and deletes the selected items safely', async ({ page }) => {
  test.setTimeout(60_000)
  await importFixture(page)
  const nav = page.getByRole('navigation', { name: 'Library' })
  await page.getByRole('button', { name: 'New project' }).click()
  await page.getByRole('textbox', { name: 'New project' }).fill('Second project')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await status(page, 'Created.')
  await nav.getByRole('button', { name: /All items/ }).click()
  await page.getByRole('button', { name: 'Select items' }).click()
  const actions = page.getByRole('group', { name: 'Selected item actions' })
  await item(page, 'Lunar garden').click()
  await item(page, 'Reference swatch').click()
  await expect(actions).toContainText('2 selected')
  await expect(item(page, 'Lunar garden')).toHaveAttribute('aria-pressed', 'true')
  const download = page.waitForEvent('download')
  await actions.getByRole('button', { name: 'Export selected' }).click()
  const pack = await download
  const markdown = await readFile((await pack.path())!, 'utf8')
  expect(markdown).toContain('Lunar garden')
  expect(markdown).toContain('Reference swatch')
  expect(markdown).not.toContain('Palette notes')
  const destination = actions.getByRole('combobox', { name: 'Bulk destination' })
  await destination.selectOption('collection:c1')
  await actions.getByRole('button', { name: 'Apply', exact: true }).click()
  await status(page, 'Selected items added to collection.')
  await expect(actions).toContainText('0 selected')
  await item(page, 'Lunar garden').click()
  await item(page, 'Reference swatch').click()
  await destination.selectOption({ label: 'Move to Second project' })
  await actions.getByRole('button', { name: 'Apply', exact: true }).click()
  await status(page, 'Selected items moved.')
  await nav.getByRole('button', { name: /Second project/ }).click()
  await expect(page.locator('.item-select strong')).toHaveText(['Lunar garden', 'Reference swatch'])
  await item(page, 'Lunar garden').click()
  await expect(page.getByText('Version 1', { exact: true })).toBeVisible()
  await expect(page.getByText('Version 2', { exact: true })).toHaveCount(0)
  await expect(page.getByLabel('Project', { exact: true }).locator('option:checked')).toHaveText('Second project')
  await page.getByRole('button', { name: 'Close editor' }).click()
  await page.getByRole('button', { name: 'Select items' }).click()
  await actions.getByRole('button', { name: 'Select all visible' }).click()
  page.once('dialog', (dialog) => dialog.dismiss())
  await actions.getByRole('button', { name: 'Delete selected' }).click()
  await expect(actions).toContainText('2 selected')
  page.once('dialog', (dialog) => dialog.accept())
  await actions.getByRole('button', { name: 'Delete selected' }).click()
  await status(page, 'Selected items deleted.')
  await expect(page.locator('.item-select')).toHaveCount(0)
  await nav.getByRole('button', { name: /Visual studies/ }).click()
  await expect(page.locator('.item-select strong')).toHaveText(['Palette notes'])
  await page.reload()
  await expect(page.locator('.item-select strong')).toHaveText(['Palette notes'])
})

test('bulk actions reject stale selections after another tab changes an item', async ({ page, context }) => {
  await importFixture(page)
  await page.getByRole('button', { name: 'Select items' }).click()
  const actions = page.getByRole('group', { name: 'Selected item actions' })
  await item(page, 'Lunar garden').click()
  await item(page, 'Reference swatch').click()
  const other = await context.newPage()
  await other.goto('/')
  await item(other, 'Lunar garden').click()
  await other.getByLabel('Content', { exact: true }).fill('A newer fictional prompt.')
  await other.getByRole('button', { name: 'Save prompt' }).click()
  await status(other, 'Saved locally.')
  await actions.getByRole('combobox', { name: 'Bulk destination' }).selectOption('collection:c1')
  await actions.getByRole('button', { name: 'Apply', exact: true }).click()
  await status(page, 'Selected items changed or were deleted in another tab.')
  await page.reload()
  await page.getByRole('navigation', { name: 'Library' }).getByRole('button', { name: /Visual studies/ }).click()
  await expect(page.locator('.item-select strong')).toHaveText(['Lunar garden', 'Palette notes'])
  await item(page, 'Lunar garden').click()
  await expect(page.getByLabel('Content', { exact: true })).toHaveValue('A newer fictional prompt.')
})

test('mobile bulk selection respects filters and remains accessible in gallery view', async ({ page }) => {
  await importFixture(page)
  await page.setViewportSize({ width: 320, height: 800 })
  await page.getByRole('button', { name: 'Select items' }).click()
  const actions = page.getByRole('group', { name: 'Selected item actions' })
  await actions.getByRole('button', { name: 'Select all visible' }).click()
  await expect(actions).toContainText('3 selected')
  await page.getByLabel('Filter tag').selectOption('palette')
  await expect(actions).toContainText('0 selected')
  await actions.getByRole('button', { name: 'Select all visible' }).click()
  await page.getByRole('button', { name: 'Gallery view' }).click()
  await expect(actions).toContainText('2 selected')
  await expect(page.locator('.item-select[aria-pressed="true"]')).toHaveCount(2)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  const violations = (await new AxeBuilder({ page }).analyze()).violations.filter((entry) => ['critical', 'serious'].includes(entry.impact ?? ''))
  expect(violations).toEqual([])
  await page.getByRole('button', { name: 'Done selecting' }).click()
  await expect(actions).toHaveCount(0)
  await item(page, 'Reference swatch').click()
  await expect(page.getByRole('region', { name: 'Item editor' })).toBeVisible()
})

test('organizes collections, downloads context packs, validates and round-trips backups', async ({
  page,
}) => {
  await importFixture(page)
  await page.getByRole('button', { name: /Visual studies/ }).click()
  await expect(page.locator('.item-select').first()).toContainText(
    'Lunar garden',
  )
  await page.getByRole('button', { name: 'Move Palette notes up' }).click()
  await status(page, 'Collection order updated.')
  await expect(page.locator('.item-select').first()).toContainText(
    'Palette notes',
  )
  const mdPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Context pack' }).click()
  const md = await mdPromise
  const content = await readFile((await md.path())!, 'utf8')
  expect(content.indexOf('Palette notes')).toBeLessThan(
    content.indexOf('Lunar garden'),
  )
  await page.getByRole('button', { name: /All items/ }).click()
  await item(page, 'Reference swatch').click()
  await page.getByRole('checkbox', { name: 'Visual studies' }).click()
  await status(page, 'Collection updated.')
  await expect(
    page.getByRole('checkbox', { name: 'Visual studies' }),
  ).toBeChecked()
  await page.getByRole('button', { name: 'Close editor' }).click()
  await page.getByRole('button', { name: /Visual studies/ }).click()
  await expect(page.locator('.item-select')).toHaveCount(3)
  const backupPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export backup' }).click()
  const backup = await backupPromise
  const backupPath = (await backup.path())!
  expect(JSON.parse(await readFile(backupPath, 'utf8')).items).toHaveLength(3)
  await page.locator('input[accept="application/json,.json"]').setInputFiles({
    name: 'invalid.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"schemaVersion":9}'),
  })
  await status(page, 'Import failed:')
  await expect(page.locator('.item-select')).toHaveCount(3)
  await page
    .getByRole('navigation', { name: 'Library' })
    .getByRole('button', { name: /Moonlight Studio/ })
    .click()
  page.once('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name: 'Delete', exact: true }).click()
  await status(page, 'Deleted.')
  await expect(page.locator('.item-select')).toHaveCount(0)
  page.once('dialog', (dialog) => dialog.accept())
  await page
    .locator('input[accept="application/json,.json"]')
    .setInputFiles(backupPath)
  await status(page, 'Backup imported.')
  await expect(page.locator('.item-select')).toHaveCount(3)
})

test('mobile creates and closes editors, uploads images, and renames a project', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page)
  await page.getByRole('button', { name: 'Create project' }).click()
  await page
    .getByRole('textbox', { name: 'New project' })
    .fill('Fictional atelier')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await page.getByRole('button', { name: 'Note', exact: true }).click()
  await page.getByLabel('Title', { exact: true }).fill('Color notes')
  await page.getByLabel('Content', { exact: true }).fill('Amber and indigo')
  await page.getByRole('button', { name: 'Save note' }).click()
  await status(page, 'Saved locally.')
  await page.getByRole('button', { name: 'Close editor' }).click()
  await page.getByRole('button', { name: 'Image', exact: true }).click()
  await page.getByLabel('Title', { exact: true }).fill('Reference swatch')
  await page.locator('#image-upload').setInputFiles({
    name: 'fictional.png',
    mimeType: 'image/png',
    buffer: Buffer.from(image, 'base64'),
  })
  await expect(
    page.getByRole('img', { name: 'Reference swatch' }),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Save image' }).click()
  await status(page, 'Saved locally.')
  await page.getByRole('button', { name: 'Close editor' }).click()
  await expect(page.locator('.item-select')).toHaveCount(2)
  await expect(item(page, 'Reference swatch').locator('.cover img')).toHaveAttribute(
    'src',
    /^data:image\/png/,
  )
  await page.getByRole('button', { name: 'Rename', exact: true }).click()
  await page
    .getByRole('textbox', { name: 'Rename project' })
    .fill('Renamed atelier')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'Renamed atelier' }),
  ).toBeVisible()
  if (await page.getByRole('button', { name: 'Close navigation' }).isVisible())
    await page.getByRole('button', { name: 'Toggle navigation' }).click()
  await expect(page.locator('.item-select')).toHaveCount(2)
})

test('responsive library and editor have no horizontal overflow or serious axe violations', async ({
  page,
}) => {
  test.setTimeout(60_000)
  await importFixture(page)
  for (const width of [320, 360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
    if (width === 390) {
      const firstItem = await page.locator('.item-select').first().boundingBox()
      expect(firstItem?.y).toBeLessThan(844)
    }
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true)
    const result = await new AxeBuilder({ page }).analyze()
    expect(
      result.violations.filter((v) =>
        ['critical', 'serious'].includes(v.impact ?? ''),
      ),
    ).toEqual([])
    await item(page, 'Lunar garden').click()
    await expect(
      page.getByRole('region', { name: 'Item editor' }),
    ).toBeVisible()
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true)
    const editor = await new AxeBuilder({ page }).analyze()
    expect(
      editor.violations.filter((v) =>
        ['critical', 'serious'].includes(v.impact ?? ''),
      ),
    ).toEqual([])
    await page.getByRole('button', { name: 'Close editor' }).click()
  }
})

test('collection CRUD preserves data and unsaved changes are protected', async ({
  page,
}) => {
  await importFixture(page)
  await page.getByRole('button', { name: 'New collection' }).click()
  await page
    .getByRole('textbox', { name: 'New collection' })
    .fill('Fictional shot list')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'Fictional shot list' }),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Rename', exact: true }).click()
  await page
    .getByRole('textbox', { name: 'Rename collection' })
    .fill('Shot studies')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'Shot studies' }),
  ).toBeVisible()
  await page.getByRole('button', { name: /All items/ }).click()
  await item(page, 'Lunar garden').click()
  await page.getByRole('button', { name: 'Copy', exact: true }).click()
  await status(page, 'Copied to clipboard.')
  await page.getByRole('checkbox', { name: 'Shot studies' }).click()
  await status(page, 'Collection updated.')
  await page.getByLabel('Content', { exact: true }).fill('Unsaved draft')
  page.once('dialog', (dialog) => dialog.dismiss())
  await page.getByRole('button', { name: 'Close editor' }).click()
  await expect(page.getByLabel('Content', { exact: true })).toHaveValue(
    'Unsaved draft',
  )
  page.once('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name: 'Close editor' }).click()
  await page
    .getByRole('navigation', { name: 'Library' })
    .getByRole('button', { name: /Shot studies/ })
    .click()
  await expect(page.locator('.item-select')).toHaveCount(1)
  page.once('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name: 'Delete', exact: true }).click()
  await status(page, 'Deleted.')
  await expect(page.getByRole('heading', { name: 'All items' })).toBeVisible()
  await expect(page.locator('.item-select')).toHaveCount(3)
  await item(page, 'Lunar garden').click()
  await expect(page.getByLabel('Content', { exact: true })).toHaveValue(
    prompt.content,
  )
})

test('a stale editor cannot restore an item deleted in another tab', async ({ page, context }) => {
  await importFixture(page)
  await item(page, 'Lunar garden').click()
  await page.getByLabel('Content', { exact: true }).fill('A second version')
  await page.getByRole('button', { name: 'Save prompt' }).click()
  await status(page, 'Saved locally.')
  const other = await context.newPage()
  await other.goto('/')
  await item(other, 'Lunar garden').click()
  other.once('dialog', (dialog) => dialog.accept())
  await other.getByRole('button', { name: 'Delete', exact: true }).click()
  await status(other, 'Item deleted.')

  await page.getByLabel('Content', { exact: true }).fill('A stale edit')
  await page.getByRole('button', { name: 'Save prompt' }).click()
  await status(page, 'This item was deleted in another tab.')
  page.once('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name: 'Restore', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Restore', exact: true })).toBeEnabled()
  await status(page, 'This item was deleted in another tab.')
  await page.getByRole('checkbox', { name: 'Visual studies' }).click()
  await status(page, 'Collection updated.')
  await page.getByRole('button', { name: 'Save prompt' }).click()
  await status(page, 'This item was deleted in another tab.')
  await other.reload()
  await expect(item(other, 'Lunar garden')).toHaveCount(0)
})

test('long titles, content and tags remain editable on a narrow screen', async ({ page }) => {
  await importFixture(page)
  await page.setViewportSize({ width: 320, height: 800 })
  const longTitle = 'A very detailed fictional reference for a collaborative creative study across several projects'
  const longContent = 'An extended fictional prompt with multiple paragraphs.\n\n'.repeat(20)
  const longTags = Array.from({ length: 15 }, (_, index) => `material-study-${index}`).join(', ')
  await item(page, 'Lunar garden').click()
  await page.getByLabel('Title', { exact: true }).fill(longTitle)
  await page.getByLabel('Content', { exact: true }).fill(longContent)
  await page.getByLabel('Tags (comma separated)').fill(longTags)
  await page.getByRole('button', { name: 'Save prompt' }).click()
  await status(page, 'Saved locally.')
  await expect(page.getByLabel('Title', { exact: true })).toHaveValue(longTitle)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.getByRole('button', { name: 'Close editor' }).click()
  await expect(item(page, longTitle)).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.reload()
  await item(page, longTitle).click()
  await expect(page.getByLabel('Content', { exact: true })).toHaveValue(longContent)
  await expect(page.getByLabel('Tags (comma separated)')).toHaveValue(longTags)
})

test('focus mode keeps unsaved writing and restores the inspector', async ({ page }) => {
  await importFixture(page)
  await item(page, 'Lunar garden').click()
  const toggle = page.getByRole('button', { name: 'Item details', exact: true })
  const content = page.getByLabel('Content', { exact: true })
  await content.fill('A fictional draft')
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await expect(page.locator('#inspector')).toBeHidden()
  await expect(content).toHaveValue('A fictional draft')
  await toggle.click()
  await expect(page.locator('#inspector')).toBeVisible()
  await expect(content).toHaveValue('A fictional draft')
})

test('video validation, local playback, filtering and lossless download after reload', async ({ page, context }) => {
  await importFixture(page)
  await page.setViewportSize({ width: 320, height: 800 })
  await page.getByRole('button', { name: 'Video', exact: true }).click()
  await page.getByLabel('Title', { exact: true }).fill('Color study')
  const upload = page.getByLabel('Reference video')
  const save = page.getByRole('button', { name: 'Save video' })
  await upload.setInputFiles({ name: 'bad.webm', mimeType: 'video/webm', buffer: Buffer.from('not a movie') })
  await status(page, 'Could not play')
  await expect(save).toBeDisabled()
  const path = 'e2e/fixtures/color-study.webm'
  await upload.setInputFiles(path)
  await expect(page.locator('video')).toBeVisible()
  await page.getByLabel('Description', { exact: true }).fill('Fictional test pattern')
  await save.click()
  await status(page, 'Saved locally.')
  await page.getByRole('button', { name: 'Close editor' }).click()
  await expect(item(page, 'Color study').locator('.cover img')).toHaveAttribute('src', /^data:image\/jpeg/)
  await page.getByLabel('Filter item type').selectOption('video')
  await expect(page.locator('.item-select')).toHaveCount(1)
  await page.getByRole('button', { name: 'Gallery view' }).click()
  await expect(page.locator('.gallery .video .cover img')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true))
  await context.setOffline(true)
  await page.reload()
  await item(page, 'Color study').click()
  const player = page.locator('video')
  await player.evaluate(async (v) => {
    const video = v as HTMLVideoElement
    video.muted = true
    await video.play()
  })
  await expect.poll(() => player.evaluate((v) => (v as HTMLVideoElement).currentTime)).toBeGreaterThan(0)
  const download = page.waitForEvent('download')
  await page.getByRole('link', { name: 'Download original' }).click()
  expect(await readFile(await (await download).path())).toEqual(await readFile(path))
  await page.getByRole('button', { name: 'Close editor' }).click()
  const backupDownload = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export backup' }).click()
  const backupJson = JSON.parse(await readFile((await (await backupDownload).path())!, 'utf8'))
  const exportedClip = backupJson.items.find((entry: { title: string }) => entry.title === 'Color study')
  expect(exportedClip.video).toMatch(/^data:video\/webm;base64,/)
})

test('agent console defaults to review mode, supports permissions, undo, playground, and stays accessible', async ({ page }) => {
  await importFixture(page)

  // Verify default review mode and no privilege-escalation method on window.projectV.
  const initInfo = await page.evaluate(() => {
    const bridge = (window as unknown as { projectV?: TestBridge }).projectV
    return {
      present: Boolean(bridge),
      mode: bridge?.getMode(),
      hasSetMode: bridge ? 'setMode' in bridge : false,
    }
  })
  expect(initInfo).toEqual({ present: true, mode: 'review', hasSetMode: false })

  // Stage an item creation in default review mode.
  const staged = await page.evaluate(async () => {
    const bridge = (window as unknown as { projectV: TestBridge }).projectV
    return bridge.callTool('save_item', {
      projectId: 'studio',
      type: 'note',
      title: 'Agent staged note',
      content: 'Proposed by a browser agent.',
      tags: ['agent'],
    })
  })
  expect(staged.status).toBe('pending_review')
  await expect(page.locator('.item-select')).toHaveCount(3)
  await expect(page.getByRole('button', { name: 'Agent console (1 pending)' })).toBeVisible()

  await page.getByRole('button', { name: 'Agent console (1 pending)' }).click()
  const consolePanel = page.getByRole('dialog', { name: 'Agent console' })
  await expect(consolePanel).toBeVisible()
  await expect(consolePanel).toContainText('Create note "Agent staged note"')
  await consolePanel.getByRole('button', { name: 'Accept', exact: true }).click()
  await expect(page.locator('.item-select')).toHaveCount(4)

  // Reject a staged draft.
  await page.evaluate(async () => {
    const bridge = (window as unknown as { projectV: TestBridge }).projectV
    await bridge.callTool('save_item', {
      projectId: 'studio',
      type: 'prompt',
      title: 'Rejected agent prompt',
      content: 'Should not commit.',
    })
  })
  await expect(consolePanel).toContainText('Create prompt "Rejected agent prompt"')
  await consolePanel.getByRole('button', { name: 'Reject', exact: true }).click()
  await expect(page.locator('.item-select')).toHaveCount(4)

  // Interactive playground action runs through live callTool.
  await consolePanel.getByRole('button', { name: 'Find untagged' }).click()
  await expect(consolePanel).toContainText('0 matching items')

  // Co-pilot mode commits writes immediately with Undo, while still staging deletes.
  const modeSelect = consolePanel.getByLabel('Permission mode')
  await modeSelect.selectOption('co-pilot')
  const autoSave = await page.evaluate(async () => {
    const bridge = (window as unknown as { projectV: TestBridge }).projectV
    return bridge.callTool('save_item', {
      projectId: 'studio',
      type: 'note',
      title: 'Co-pilot note',
      content: 'Committed immediately.',
    })
  })
  expect(autoSave.status).toBe('ok')
  await expect(page.locator('.item-select')).toHaveCount(5)
  await consolePanel.getByRole('button', { name: /Undo/ }).click()
  await expect(page.locator('.item-select')).toHaveCount(4)

  const stagedDelete = await page.evaluate(async () => {
    const bridge = (window as unknown as { projectV: TestBridge }).projectV
    return bridge.callTool('delete_items', { itemIds: ['n1'] })
  })
  expect(stagedDelete.status).toBe('pending_review')
  await consolePanel.getByRole('button', { name: 'Reject', exact: true }).click()

  // Read-only denies writes but permits reads.
  await modeSelect.selectOption('read-only')
  const deniedWrite = await page.evaluate(async () => {
    const bridge = (window as unknown as { projectV: TestBridge }).projectV
    return bridge.callTool('create_project', { name: 'Blocked' })
  })
  expect(deniedWrite.status).toBe('denied')

  // Full access executes deletes directly with Undo restoration.
  await modeSelect.selectOption('full')
  const directDelete = await page.evaluate(async () => {
    const bridge = (window as unknown as { projectV: TestBridge }).projectV
    return bridge.callTool('delete_items', { itemIds: ['n1'] })
  })
  expect(directDelete.status).toBe('ok')
  await expect(page.locator('.item-select')).toHaveCount(3)
  await consolePanel.getByRole('button', { name: /Undo/ }).click()
  await expect(page.locator('.item-select')).toHaveCount(4)

  // Off blocks all calls and hides exposed tools.
  await modeSelect.selectOption('off')
  const offCheck = await page.evaluate(async () => {
    const bridge = (window as unknown as { projectV: TestBridge }).projectV
    return {
      tools: bridge.listTools().length,
      res: (await bridge.callTool('list_workspace')).status,
    }
  })
  expect(offCheck).toEqual({ tools: 0, res: 'denied' })

  // Responsive & accessibility check with console open at 1440 and 320.
  await modeSelect.selectOption('review')
  for (const width of [1440, 320]) {
    await page.setViewportSize({ width, height: 800 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    const violations = (await new AxeBuilder({ page }).analyze()).violations.filter((entry) =>
      ['critical', 'serious'].includes(entry.impact ?? ''),
    )
    expect(violations).toEqual([])
  }
})

test('dark mode toggles with persistence, clean contrast, and no overflow', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 })
  await page.goto('/')
  const introToggle = page.getByRole('banner').getByRole('button', { name: 'Switch to dark mode' })
  await expect(introToggle).toBeVisible()
  await introToggle.click()
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.theme)).toBe('dark')
  await expect.poll(() => page.evaluate(() => localStorage.getItem('project-v-theme-v1'))).toBe('dark')
  await page.reload()
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.theme)).toBe('dark')
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#12110f')
  await page.getByRole('button', { name: 'Open workspace' }).click()
  await page.getByRole('button', { name: 'Skip tour' }).click()
  page.once('dialog', (dialog) => void dialog.accept())
  await page.locator('#import-backup').setInputFiles({
    name: 'demo.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(fixture)),
  })
  await expect(item(page, prompt.title)).toBeVisible()
  for (const width of [1366, 320]) {
    await page.setViewportSize({ width, height: 768 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    const violations = (await new AxeBuilder({ page }).analyze()).violations.filter((entry) =>
      ['critical', 'serious'].includes(entry.impact ?? ''),
    )
    expect(violations).toEqual([])
  }
  await page.setViewportSize({ width: 1366, height: 768 })
  await page.getByRole('button', { name: 'Agent console' }).click()
  const agentViolations = (await new AxeBuilder({ page }).analyze()).violations.filter((entry) =>
    ['critical', 'serious'].includes(entry.impact ?? ''),
  )
  expect(agentViolations).toEqual([])
  await page.getByRole('button', { name: 'Close agent console' }).click()
  await page.getByRole('button', { name: 'Switch to light mode' }).click()
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.theme)).toBe('light')
})
