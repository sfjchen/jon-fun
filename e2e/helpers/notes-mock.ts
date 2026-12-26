import { expect, type Page, Locator } from '@playwright/test'

import { mockSyncIdentity } from './sync-identity-mock'

/** Tiptap ProseMirror content area (left/primary pane by default). */
export function notesEditor(page: Page, pane: 'left' | 'right' = 'left'): Locator {
  const paneRoot =
    pane === 'right'
      ? page.getByTestId('notes-editor-right')
      : page.getByTestId('notes-editor-left').or(page.getByTestId('notes-editor'))
  return paneRoot.locator('[data-testid="notes-tiptap-editor"] .ProseMirror').first()
}

/** Wait for Tiptap editor to mount (retries once after reload on slow dev compiles). */
export async function waitForNotesEditor(page: Page): Promise<void> {
  await page
    .getByTestId('notes-loading')
    .waitFor({ state: 'hidden', timeout: 30_000 })
    .catch(() => {})
  try {
    await page.waitForSelector('[data-testid="notes-tiptap-editor"] .ProseMirror', { timeout: 25_000 })
  } catch {
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page
      .getByTestId('notes-loading')
      .waitFor({ state: 'hidden', timeout: 30_000 })
      .catch(() => {})
    await page.waitForSelector('[data-testid="notes-tiptap-editor"] .ProseMirror', { timeout: 25_000 })
  }
}

/** Stub Notes sync, lookup, embed, glossary, and sources routes for offline E2E. `owner` makes this an owner device. */
export async function mockNotesApi(page: Page, opts?: { owner?: boolean }): Promise<void> {
  await mockSyncIdentity(page, opts?.owner)
  if (opts?.owner) {
    await page.addInitScript(() => {
      localStorage.setItem('sfjc_sync_key', 'owner-test-key')
      localStorage.setItem('sfjc_owner', '1')
    })
  }
  /** Skip the first-visit welcome note so specs start on an empty note. */
  await page.addInitScript(() => localStorage.setItem('notes_welcome_seeded', '1'))

  await page.route('**/api/notes/sessions**', async (route) => {
    const method = route.request().method()
    if (method === 'GET') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ sessions: [] }),
      })
      return
    }
    if (method === 'POST' || method === 'DELETE') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ok: true }),
      })
      return
    }
    await route.continue()
  })

  await page.route('**/api/notes/glossary**', async (route) => {
    const method = route.request().method()
    if (method === 'GET') {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ entries: [] }) })
      return
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) })
  })

  await page.route('**/api/notes/sources**', async (route) => {
    const method = route.request().method()
    if (method === 'GET') {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ sources: [] }) })
      return
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) })
  })

  await page.route('**/api/notes/embed', async (route) => {
    let body: { query?: string; excerpts?: string[] } = {}
    try {
      body = route.request().postDataJSON() as { query?: string; excerpts?: string[] }
    } catch {
      /* empty */
    }
    const excerpts = Array.isArray(body.excerpts) ? body.excerpts : []
    const scores = excerpts.map((ex, i) =>
      ex.toLowerCase().includes(
        String(body.query ?? '')
          .toLowerCase()
          .slice(0, 4),
      )
        ? 0.9 - i * 0.05
        : 0.2,
    )
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ scores, model: 'gemini-embedding-001' }),
    })
  })

  await page.route('**/api/notes/lookup', async (route) => {
    const sse =
      'data: {"token":"TVPI\\n\\nTotal value to paid-in — ratio of current NAV plus distributions to capital called. E2E mock answer."}\n\n' +
      'data: [DONE]\n\n'
    await route.fulfill({
      status: 200,
      contentType: 'text/event-stream; charset=utf-8',
      body: sse,
    })
  })
}

/** Drop a vault note onto a split pane (Playwright dragTo omits custom MIME payloads). */
export async function dropNoteOnSplitPane(page: Page, sessionId: string, side: 'left' | 'right'): Promise<void> {
  await page.evaluate(
    ([id, pane]) => {
      const w = window as { __notesE2eSplitDrop?: (sid: string, s: 'left' | 'right') => void }
      if (w.__notesE2eSplitDrop) {
        w.__notesE2eSplitDrop(id, pane)
        return
      }
      document.documentElement.setAttribute('data-notes-vault-drag', '1')
      const el = document.querySelector(`[data-testid="notes-split-drop-${pane}"]`)
      if (!el) throw new Error(`missing split drop zone: ${pane}`)
      const dt = new DataTransfer()
      dt.setData('application/x-notes-session-id', id)
      el.dispatchEvent(new DragEvent('dragenter', { bubbles: true, dataTransfer: dt }))
      el.dispatchEvent(new DragEvent('dragover', { bubbles: true, dataTransfer: dt }))
      el.dispatchEvent(new DragEvent('drop', { bubbles: true, dataTransfer: dt }))
      document.documentElement.removeAttribute('data-notes-vault-drag')
    },
    [sessionId, side] as const,
  )
}

/** Drag a vault note by its title onto a split pane (exceeds 6px movement threshold). */
export async function dragNoteTitleToSplitPane(page: Page, sessionId: string, side: 'left' | 'right'): Promise<void> {
  const title = page.getByTestId(`notes-note-drag-title-${sessionId}`)
  const drop = page.getByTestId(`notes-split-drop-${side}`)
  await expect(title).toBeVisible()
  await expect(drop).toBeVisible()
  const titleBox = await title.boundingBox()
  const dropBox = await drop.boundingBox()
  if (!titleBox || !dropBox) throw new Error('missing drag title or split drop zone')
  const sx = titleBox.x + titleBox.width / 2
  const sy = titleBox.y + titleBox.height / 2
  const ex = dropBox.x + dropBox.width / 2
  const ey = dropBox.y + dropBox.height / 2
  await page.mouse.move(sx, sy)
  await page.mouse.down()
  await page.mouse.move(sx + 10, sy)
  await page.mouse.move(ex, ey, { steps: 12 })
  await page.mouse.up()
}

/** Type into the active notes editor (fires ProseMirror onUpdate). */
export async function typeInNotesEditor(page: Page, text: string): Promise<void> {
  await waitForNotesEditor(page)
  const editor = notesEditor(page)
  await editor.click()
  await page.keyboard.type(text)
}

/** Wait for debounced line? / ?? trigger (~400ms). */
export async function waitForNotesTrigger(page: Page): Promise<void> {
  await page.waitForTimeout(500)
}

/** Wait until lookup stream finishes and follow-up input is ready. */
export async function waitForLookupComplete(page: Page): Promise<void> {
  await expect(page.getByTestId('notes-side-panel')).toBeVisible({ timeout: 10_000 })
  await expect(page.getByTestId('notes-side-panel')).toContainText('E2E mock answer', { timeout: 15_000 })
  await expect(page.getByTestId('notes-ai-active-count')).toHaveCount(0, { timeout: 20_000 })
  await expect(page.locator('[data-testid^="notes-followup-input-"]').first()).toBeVisible({ timeout: 5000 })
}

export const SESSIONS_KEY = 'notes_sessions'

/** Insert CSV via `?notesE2e=1` hook (Playwright cannot synthesize file drop reliably). */
export async function dropCsvOnNotesEditor(page: Page, csv: string, filename = 'positions.csv'): Promise<void> {
  await waitForNotesEditor(page)
  await notesEditor(page).click()
  const ok = await page.evaluate(
    async ({ csv, filename }) => {
      const fn = (window as Window & { __notesE2eInsertCsv?: (csv: string, name?: string) => Promise<boolean> })
        .__notesE2eInsertCsv
      if (!fn) return false
      return fn(csv, filename)
    },
    { csv, filename },
  )
  if (!ok) throw new Error('notesE2e CSV insert failed — use /games/notes?notesE2e=1')
}

/** Seed a session with a spreadsheet attachment (deploy-safe smoke without file drop). */
export async function seedSpreadsheetAttachmentSession(page: Page): Promise<void> {
  await page.evaluate(() => {
    const id = 'sheet-e2e-restore'
    const csv = 'Ticker,Price\nAAPL,190\nMSFT,420'
    const base64 = btoa(csv)
    const session = {
      id: 'attach-sheet-restore',
      title: 'Sheet restore',
      notes: `[📎 ${id}]`,
      tags: [],
      metadata: {},
      lookups: [],
      screenshots: {
        [id]: {
          id,
          base64,
          mimeType: 'text/csv',
          kind: 'spreadsheet',
          filename: 'positions.csv',
          preview: {
            sheetName: 'positions',
            headers: ['Ticker', 'Price'],
            rows: [
              ['AAPL', '190'],
              ['MSFT', '420'],
            ],
            totalRows: 2,
            totalCols: 2,
          },
          display: { widthPx: 560, heightPx: 280 },
        },
      },
      startedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }
    localStorage.setItem('notes_sessions', JSON.stringify([session]))
    localStorage.setItem('notes_active_session_id', session.id)
  })
}

/** Side-panel content (vault rows, sync) only mounts when the panel is open. */
export async function ensureNotesPanelOpen(page: Page): Promise<void> {
  const panel = page.getByTestId('notes-side-panel')
  if (!(await panel.isVisible())) {
    await page.getByTestId('notes-toggle-panel').click()
  }
  await expect(panel).toBeVisible()
}

/** Notes vault section is collapsed by default; expand when tests need vault rows. */
export async function ensureNotesVaultSectionOpen(page: Page): Promise<void> {
  await ensureNotesPanelOpen(page)
  const toggle = page.getByTestId('notes-meetings-toggle')
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') {
    await toggle.click()
  }
  await expect(page.getByTestId('notes-vault-panel')).toBeVisible()
}

/** Fail when the page body scrolls horizontally (layout overflow). */
export async function assertNoHorizontalOverflow(page: Page): Promise<void> {
  const overflow = await page.evaluate(() => {
    const doc = document.documentElement
    return doc.scrollWidth - doc.clientWidth
  })
  expect(overflow).toBeLessThanOrEqual(2)
}
