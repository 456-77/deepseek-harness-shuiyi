// Web e2e scenario: attached files render as cards with text/binary tags in
// the user message, over the real host. No model call is involved — the
// seeded session log carries the durable `file` content blocks and the
// assertion chain is the whole display path: history tail page → the client
// window → the message node renderer.
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import type { Browser, Page } from 'playwright'
import { chromium } from 'playwright'
import { afterAll, beforeAll, describe, expect, it, onTestFailed } from 'vitest'
import {
  assertFixtureInventory, captureStableAria, compareOrRefreshGolden,
  launchWebScaffold, seedSession, watchConsole, webSnapshotMode, type WebScaffold,
} from './scaffold.ts'
import { newEnglishPage, saveFailureShot } from './support.ts'

const FIXTURE = fileURLToPath(new URL('./snapshots/file-attachment/session.jsonl', import.meta.url))
const SNAPSHOT_DIR = fileURLToPath(new URL('./snapshots/file-attachment', import.meta.url))
const FILES_EXPECTED = join(SNAPSHOT_DIR, 'files.expected.md')
const MODE = webSnapshotMode()
const SEED_ID = 'file-attachment-web-e2e'

describe.skipIf(MODE === 'record')('web e2e: file attachments', () => {
  let scaffold: WebScaffold
  let browser: Browser
  let page: Page
  let tripwire: ReturnType<typeof watchConsole>

  beforeAll(async () => {
    scaffold = await launchWebScaffold({})
    await seedSession(scaffold, await readFile(FIXTURE, 'utf8'), SEED_ID)
    browser = await chromium.launch()
    page = await newEnglishPage(browser)
    tripwire = watchConsole(page)
    await page.goto(scaffold.baseUrl, { waitUntil: 'load' })
    await page.waitForSelector('[class*="frame"]', { timeout: 30_000 })

    const groupRow = page.locator('[role="treeitem"]').first()
    await groupRow.waitFor({ timeout: 15_000 })
    await groupRow.click()
    const sessionRow = page.locator('[role="treeitem"]').nth(1)
    await sessionRow.waitFor({ timeout: 10_000 })
    await sessionRow.click()
  }, 120_000)

  afterAll(async () => {
    await browser?.close()
    await scaffold?.close()
  })

  it('renders attached files as cards with their text/binary tags', async () => {
    onTestFailed(() => saveFailureShot(page, 'web-e2e-file-attachment'))
    const list = page.getByRole('list', { name: 'Pending files' })
    await list.waitFor({ timeout: 20_000 })
    await expect.poll(() => list.textContent()).toContain('README.md')
    await expect.poll(() => list.textContent()).toContain('blob.bin')
    await expect.poll(() => list.textContent()).toContain('19B')

    const snapshot = await captureStableAria(page, '[class*="centerCol"]', scaffold.workspaceCwd)
    await compareOrRefreshGolden(FILES_EXPECTED, snapshot, MODE)
    expect(tripwire.pageErrors).toEqual([])
    expect(tripwire.warnings).toEqual([])
  }, 60_000)

  it('keeps its snapshot inventory closed', async () => {
    await assertFixtureInventory(SNAPSHOT_DIR, ['files.expected.md', 'session.jsonl'])
  })
})
