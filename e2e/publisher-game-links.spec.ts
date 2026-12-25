import { expect, test, type Page } from '@playwright/test'
import { siteDay } from '../src/lib/daily'
import { NOILLIRK_WEIGHTS } from '../src/lib/noillirk'
import { mockSyncIdentity } from './helpers/sync-identity-mock'

interface InterceptedResult {
  game: string
  day: string
  score: number
  name?: string | undefined
  group?: string | undefined
  stats?: Record<string, unknown> | undefined
}

interface CrowdictPromptPayload {
  id: string
  text: string
  once?: string | null
  board?: { canonical: string; band: number }[]
}

/**
 * Intercepts and aborts any unexpected non-GET/non-HEAD write before it leaves the browser,
 * while mocking sync and `/api/results` routes for isolated Crowdict checks.
 */
async function setupCrowdictBrowser(
  page: Page,
  onResultPost?: (body: InterceptedResult) => void,
): Promise<{ unmockedWrites: string[]; consoleErrors: string[] }> {
  const unmockedWrites: string[] = []
  const consoleErrors: string[] = []
  page.on('pageerror', (err) => consoleErrors.push(err.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text())
  })
  // Register the write blocker first so later mock routes handle allowed API endpoints and anything else aborts.
  await page.route('**/*', async (route) => {
    const req = route.request()
    if (req.method() !== 'GET' && req.method() !== 'HEAD') {
      const pathname = new URL(req.url()).pathname
      unmockedWrites.push(`${req.method()} ${pathname}`)
      await route.abort()
      return
    }
    await route.fallback()
  })
  await mockSyncIdentity(page)
  await page.route('**/_vercel/**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/javascript', body: '' }),
  )
  await page.route('**/api/results**', async (route) => {
    const req = route.request()
    const pathname = new URL(req.url()).pathname
    if (req.method() === 'GET' && pathname === '/api/results') {
      return route.fulfill({ json: { rows: [] } })
    }
    if (req.method() === 'POST') {
      if (pathname === '/api/results/run') return route.fulfill({ json: { result: null } })
      if (pathname === '/api/results/start') return route.fulfill({ json: { ok: true } })
      if (pathname === '/api/results') {
        const body = req.postDataJSON() as {
          game: string
          today: string
          score: number
          name?: string
          group?: string
          stats?: Record<string, unknown>
        }
        onResultPost?.({
          game: body.game,
          day: body.today,
          score: body.score,
          name: body.name,
          group: body.group,
          stats: body.stats,
        })
        return route.fulfill({ json: { ok: true } })
      }
    }
    await route.fallback()
  })
  return { unmockedWrites, consoleErrors }
}

test('the collection opens Crowdict’s native dated player and links to the native Kabloom player', async ({ page }) => {
  const { unmockedWrites } = await setupCrowdictBrowser(page)
  await page.clock.install({ time: new Date('2026-12-19T12:00:00-08:00') })
  await page.goto('/games/daily-collection')
  await expect(page.getByRole('link', { name: 'Kabloom', exact: true })).toHaveAttribute('href', '/games/kabloom')
  await page.getByRole('link', { name: 'Noillirk (Crowdict)', exact: true }).click()
  await expect(page).toHaveURL(/\/games\/noillirk$/)
  await expect(page.locator('iframe')).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Crowdict', exact: true }).first()).toBeVisible()
  await expect(page.getByText('Classic Crowd · 2026-12-19')).toBeVisible()

  await page.locator('input[aria-label="Puzzle date"]').fill('2026-10-15')
  await expect(page).toHaveURL(/\/games\/noillirk\?d=2026-10-15$/)
  await expect(page.locator('iframe')).toHaveCount(0)
  await expect(page.getByText('Daily #1', { exact: true })).toBeVisible()
  await expect(page.getByText('Classic Crowd · 2026-10-15')).toBeVisible()

  await page.getByRole('button', { name: 'Today', exact: true }).click()
  await expect(page).toHaveURL(/\/games\/noillirk$/)
  await expect(page.getByText('Daily #66', { exact: true })).toBeVisible()
  await expect(page.getByText('Classic Crowd · 2026-12-19')).toBeVisible()
  expect(unmockedWrites).toEqual([])
})

for (const viewport of [
  { name: '375px', width: 375, height: 812 },
  { name: '1280px', width: 1280, height: 800 },
]) {
  test(`Crowdict #66 (${viewport.name}) preserves pause clock across reload, scores deadline submit 0 once, retries partial misses, and shares dated link without answers`, async ({
    browser,
  }) => {
    const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height } })
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    const page = await context.newPage()
    try {
      const posted: InterceptedResult[] = []
      const { unmockedWrites, consoleErrors } = await setupCrowdictBrowser(page, (result) => posted.push(result))

      await page.addInitScript(() =>
        localStorage.setItem('sfjc_player', JSON.stringify({ name: 'zzqa-test', group: 'zzqa-test' })),
      )

      await page.clock.install({ time: new Date('2026-12-19T12:00:00-08:00') })
      await page.goto('/games/noillirk?d=2026-12-19')
      await expect(page.getByText('Daily #66', { exact: true })).toBeVisible()
      await expect(page.getByRole('heading', { name: 'Crowdict', exact: true }).first()).toBeVisible()
      const startBtn = page.getByRole('button', { name: /Play Solo · Start Climb/ })
      await expect(startBtn).toBeVisible()
      const startBox = await startBtn.boundingBox()
      expect(startBox).not.toBeNull()
      expect(startBox!.y + startBox!.height).toBeLessThanOrEqual(viewport.height)
      await expect(page.getByTestId('scoring-disclosure')).not.toHaveAttribute('open', '')
      await expect(page.getByTestId('coverage-summary')).toContainText('Ranks 1–10 verified')
      await page.getByTestId('scoring-disclosure').locator('summary').click()
      await expect(page.getByTestId('coverage-notice')).toContainText(
        "Crowdict's full off-board list (10 pts) isn't published",
      )
      await page.getByTestId('scoring-disclosure').locator('summary').click()
      await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 500)
      await startBtn.click()
      await expect(page.getByRole('heading', { name: 'Name a frozen dessert' })).toBeVisible()

      for (const locator of [
        page.getByRole('heading', { name: 'Name a frozen dessert' }),
        page.getByTestId('climb-timer'),
        page.getByRole('button', { name: 'Pass', exact: true }),
        page.getByRole('button', { name: 'Submit answer', exact: true }),
      ]) {
        const box = await locator.boundingBox()
        expect(box).not.toBeNull()
        expect(box!.y).toBeGreaterThanOrEqual(0)
        expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height - 12)
      }

      await page.clock.runFor(4000)
      await expect(page.getByTestId('climb-timer')).toHaveText('26')

      const answerInput = page.getByPlaceholder('What would most people say?')
      await answerInput.fill('Strawberry sorbet')
      await page.getByRole('button', { name: 'Submit answer', exact: true }).click()
      const refusal = page.locator('p.nl-refused[role="alert"]')
      await expect(refusal).toContainText("Can't verify")
      await expect(refusal).toHaveAttribute('data-coverage', 'partial')
      await expect(answerInput).toBeEnabled()
      await expect(answerInput).toBeFocused()
      await page.clock.runFor(1000)
      await expect(page.getByTestId('climb-timer')).toHaveText('25')
      await expect(page.getByRole('heading', { name: 'Name a frozen dessert' })).toBeVisible()

      await page.getByRole('button', { name: 'Pause to overview', exact: true }).click()
      const resumePattern = /Resume Climb · Round 1\/10 · 25s left/
      await expect(page.getByRole('button', { name: resumePattern })).toBeVisible()

      await page.clock.resume()
      await page.reload()
      await expect(page.getByRole('button', { name: resumePattern })).toBeVisible()
      await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 500)
      await page.clock.runFor(6000)
      await expect(page.getByRole('button', { name: resumePattern })).toBeVisible()

      await page.getByRole('button', { name: resumePattern }).click()
      await expect(page.getByTestId('climb-timer')).toHaveText('25')

      await page.getByPlaceholder('What would most people say?').fill('Cookie dough ice cream')
      await page.getByRole('button', { name: 'Submit answer', exact: true }).click()

      const skyStage = page.getByTestId('sky-stage')
      if (await page.getByTestId('skip-rise-cue').isVisible().catch(() => false)) {
        await skyStage.click()
      }
      await expect(page.getByText('OFF THE BOARD', { exact: true })).toBeVisible()
      await expect(page.getByTestId('reveal-gain')).toHaveText('+1m')
      await expect(page.getByText('+10 pts (10 × 1×)')).toBeVisible()
      const revealCard = page.getByRole('region', { name: 'Round result' })
      await expect(revealCard.locator('.nl-reveal-answer')).toHaveText('Cookie dough ice cream')
      await expect(revealCard.getByRole('list', { name: 'Top crowd answers' })).toBeVisible()
      await expect(revealCard.getByTestId('reveal-countdown')).toContainText('Next question in ')
      await expect(page.getByRole('button', { name: 'Pass', exact: true })).toBeDisabled()
      await expect(page.getByTestId('climb-timer')).toBeVisible()
      await expect(page.getByRole('button', { name: 'Submit answer', exact: true })).toBeDisabled()

      // Round 2: submit a valid #1 answer at the exact 30s deadline; must score 0 and advance only once to 3/10.
      await page.getByRole('button', { name: 'Next', exact: true }).click()
      await expect(page.getByRole('heading', { name: 'Name a sport usually played indoors' })).toBeVisible()
      await page.getByPlaceholder('What would most people say?').fill('Basketball')
      const deadlineNow = await page.evaluate(() => Date.now() + 30_000)
      await page.clock.setSystemTime(deadlineNow)
      await page.getByRole('button', { name: 'Submit answer', exact: true }).click()
      await expect(page.getByRole('heading', { name: "Time's up", exact: true }).first()).toBeVisible()
      await expect(page.getByTestId('reveal-gain')).toHaveText('+0m')
      await expect(page.getByText('0 pts · Stayed at 1m')).toBeVisible()

      await page.clock.runFor(3500)
      await expect(page.getByRole('heading', { name: 'Name a city in Europe' })).toBeVisible()
      await expect(page.getByText('Question 3 of 10 · 2×')).toBeVisible()

      for (let i = 2; i < 10; i++) {
        await page.getByRole('button', { name: 'Pass', exact: true }).click()
        if (i < 9) {
          await page.getByRole('button', { name: 'Next', exact: true }).click()
        }
      }
      await page.getByRole('button', { name: 'See results', exact: true }).click()

      await expect(page.getByTestId('climb-final-altitude')).toHaveText('1m')
      await expect
        .poll(() => posted.find((r) => r.game === 'noillirk'))
        .toMatchObject({
          game: 'noillirk',
          day: '2026-12-19',
          score: 10,
        })

      await page.getByRole('button', { name: /See all answers/ }).click()
      const recapList = page.getByTestId('recap-list')
      await expect(recapList).toBeVisible()
      await expect(page.getByTestId('recap-row-0')).toContainText('Off the Board')
      await expect(page.getByTestId('recap-row-0')).toContainText('Cookie dough ice cream')
      await expect(page.getByTestId('recap-row-0')).toContainText('+10')
      await expect(page.getByTestId('recap-board-0')).toContainText('Top answers (est.):')
      await expect(page.getByTestId('recap-row-1')).toContainText("Time's up")
      await expect(page.getByTestId('recap-row-1')).toContainText('+0')
      await expect(page.getByTestId('recap-board-1')).toContainText('Top answers (est.):')
      await expect(page.getByTestId('recap-row-2')).toContainText('Passed')
      await expect(page.getByTestId('recap-row-2')).toContainText('+0')
      await expect(page.getByTestId('recap-board-2')).toContainText('Top answers (est.):')
      const recapOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      expect(recapOverflow).toBeLessThanOrEqual(0)

      await page.getByRole('button', { name: 'Share', exact: true }).click()
      await expect(page.getByRole('button', { name: 'Copied!', exact: true })).toBeVisible()
      const plainShare = await page.evaluate(() => navigator.clipboard.readText())
      expect(plainShare).toContain('Crowdict #66 · 1m')
      expect(plainShare).toContain('⚪⚫⚫⚫⚫⚫⚫⚫⚫⚫')
      expect(plainShare).toContain('sfjc.dev/games/noillirk?d=2026-12-19')
      expect(plainShare).not.toContain('Noillirk')
      expect(plainShare).not.toContain('Cookie dough ice cream')
      expect(plainShare).not.toContain('Basketball')

      await page.getByRole('button', { name: 'Share card', exact: true }).click()
      await expect(page.getByRole('heading', { name: 'Crowdict Share Card', exact: true })).toBeVisible()
      await page.getByRole('button', { name: 'Close share card', exact: true }).click()

      await page.getByRole('button', { name: 'Share dated edition', exact: true }).click()
      await expect(page.getByRole('button', { name: 'Edition copied!', exact: true })).toBeVisible()
      const copied = await page.evaluate(() => navigator.clipboard.readText())
      expect(copied).toContain('Play Crowdict #66 (2026-12-19):')
      expect(copied).toContain('Crowdict #66 · 1m')
      expect(copied).toContain('sfjc.dev/games/noillirk?d=2026-12-19')
      expect(copied).not.toContain('Noillirk')
      expect(copied).not.toContain('Cookie dough ice cream')
      expect(copied).not.toContain('Ice cream')
      expect(copied).not.toContain('Basketball')
      expect(copied).not.toContain('Name a frozen dessert')

      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      expect(overflow).toBeLessThanOrEqual(0)
      expect(unmockedWrites).toEqual([])
      expect(consoleErrors).toEqual([])

      const datedPathMatch = /sfjc\.dev(\/games\/noillirk\?d=\d{4}-\d{2}-\d{2})/.exec(copied)
      expect(datedPathMatch?.[1]).toBe('/games/noillirk?d=2026-12-19')

      const freshContext = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height } })
      try {
        const freshPage = await freshContext.newPage()
        const freshPosted: InterceptedResult[] = []
        const { unmockedWrites: freshWrites, consoleErrors: freshErrors } = await setupCrowdictBrowser(
          freshPage,
          (result) => freshPosted.push(result),
        )
        const editionRespPromise = freshPage.waitForResponse(
          (res) => res.url().includes('/api/daily/noillirk?d=2026-12-19') && res.request().method() === 'GET',
        )
        await freshPage.goto(datedPathMatch![1]!)
        const editionResp = await editionRespPromise
        expect(editionResp.ok()).toBe(true)
        const editionBody = (await editionResp.json()) as {
          day: string
          sourceDate: string
          puzzle: { editionId: number; prompts: unknown[] }
        }
        expect(editionBody.day).toBe('2026-12-19')
        expect(editionBody.puzzle.editionId).toBe(66)
        expect(editionBody.puzzle.prompts).toHaveLength(10)
        expect(JSON.stringify(editionBody)).not.toContain('Strawberry sorbet')
        expect(JSON.stringify(editionBody)).not.toContain('"moves"')
        expect(JSON.stringify(editionBody)).not.toContain('"answers"')

        await expect(freshPage.locator('iframe')).toHaveCount(0)
        await expect(freshPage.getByText('Daily #66', { exact: true })).toBeVisible()
        await expect(freshPage.getByText('Classic Crowd · 2026-12-19')).toBeVisible()
        await expect(freshPage.getByRole('button', { name: /Play Solo · Start Climb/ })).toBeVisible()
        expect(freshPosted).toEqual([])
        expect(freshWrites).toEqual([])
        expect(freshErrors).toEqual([])
      } finally {
        await freshContext.close()
      }
    } finally {
      await context.close()
    }
  })

  test(`Crowdict #71 (${viewport.name}) pinned snapshot awards 2,500 points and 14.0 km across all multipliers, intercepts one result, and shares dated text without answers`, async ({
    browser,
  }) => {
    const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height } })
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    const page = await context.newPage()
    try {
      const posted: InterceptedResult[] = []
      const { unmockedWrites, consoleErrors } = await setupCrowdictBrowser(page, (result) => posted.push(result))
      // Pin #71 coverage assertions to its original 100-entry snapshot (ranks 1-10 verified, off-board missing).
      await page.route('**/api/daily/noillirk*', async (route) => {
        const url = new URL(route.request().url())
        if (url.searchParams.get('d') === '2026-12-24' && !url.searchParams.has('v')) {
          url.searchParams.set('v', '27951685c868')
          const response = await route.fetch({ url: url.toString() })
          await route.fulfill({ response })
          return
        }
        await route.fallback()
      })

      await page.addInitScript(() =>
        localStorage.setItem('sfjc_player', JSON.stringify({ name: 'zzqa-test', group: 'zzqa-test' })),
      )
      await page.clock.install({ time: new Date('2026-12-24T12:00:00-08:00') })

      const editionRespPromise = page.waitForResponse(
        (res) => res.url().includes('/api/daily/noillirk?d=2026-12-24') && res.request().method() === 'GET',
      )
      await page.goto('/games/noillirk?d=2026-12-24')
      const editionResp = await editionRespPromise
      expect(editionResp.ok()).toBe(true)
      const editionBody = (await editionResp.json()) as {
        day: string
        sourceDate: string
        puzzle: { editionId: number; boardVersion?: string; prompts: CrowdictPromptPayload[] }
      }
      expect(editionBody.day).toBe('2026-12-24')
      expect(editionBody.sourceDate).toBe('2026-12-24')
      expect(editionBody.puzzle.editionId).toBe(71)
      expect(editionBody.puzzle.boardVersion).toBe('27951685c868')
      expect(editionBody.puzzle.prompts).toHaveLength(10)

      const topAnswers = editionBody.puzzle.prompts.map((p) => {
        const top = p.board?.find((b) => b.band === 4)?.canonical
        expect(top).toBeTruthy()
        return top!
      })

      await expect(page.getByText('Daily #71', { exact: true })).toBeVisible()
      await expect(page.getByRole('heading', { name: 'Crowdict', exact: true }).first()).toBeVisible()
      await expect(page.getByText('Classic Crowd · 2026-12-24')).toBeVisible()
      await expect(page.getByTestId('coverage-summary')).toContainText('Ranks 1–10 verified · off-board missing')
      await expect(page.getByTestId('coverage-notice')).toHaveAttribute('data-top10', 'true')
      await expect(page.getByTestId('coverage-notice')).toContainText('ranks 1–10 (25–100 pts)')
      await expect(page.getByTestId('band-pill-1')).toHaveAttribute('data-band-coverage', 'verified')
      await expect(page.getByTestId('band-pill-1')).toHaveText('Top 10 · 25')
      await expect(page.getByTestId('band-pill-0')).toHaveAttribute('data-band-coverage', 'missing')
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 500)
      await page.getByRole('button', { name: /Play Solo · Start Climb/ }).click()

      for (let i = 0; i < 10; i++) {
        const prompt = editionBody.puzzle.prompts[i]!
        const weight = NOILLIRK_WEIGHTS[i]!
        const expectedPts = 100 * weight

        await expect(page.getByText(`Question ${i + 1} of 10 · ${weight}×`)).toBeVisible()
        await expect(page.getByRole('heading', { name: prompt.text })).toBeVisible()

        await page.getByPlaceholder('What would most people say?').fill(topAnswers[i]!)
        await page.getByRole('button', { name: 'Submit answer', exact: true }).click()

        // Under prefers-reduced-motion: reduce, reveal lands immediately without a rise skip cue.
        await expect(page.getByTestId('skip-rise-cue')).toHaveCount(0)
        await expect(page.getByTestId('sky-stage')).not.toHaveClass(/is-rising/)
        await expect(page.getByRole('heading', { name: '#1 ON THE BOARD', exact: true })).toBeVisible()
        await expect(page.getByText(`+${expectedPts} pts (100 × ${weight}×)`)).toBeVisible()

        if (i < 9) {
          await page.getByRole('button', { name: 'Next', exact: true }).click()
        } else {
          await page.getByRole('button', { name: 'See results', exact: true }).click()
        }
      }

      await expect(page.getByTestId('climb-final-altitude')).toHaveText('14.0 km')
      await expect(page.getByText('The Jet Stream', { exact: true })).toBeVisible()
      await expect(page.getByText('Mind Reader', { exact: true })).toBeVisible()
      await expect(page.getByText('2,500 points · 10 #1 answers')).toBeVisible()

      await page.getByRole('button', { name: /See all answers/ }).click()
      await expect(page.getByTestId('recap-board-0').locator('.nl-recap-hit')).toHaveText(topAnswers[0]!)
      await page.getByRole('button', { name: /Hide answers/ }).click()

      await expect.poll(() => posted.length).toBe(1)
      expect(posted).toHaveLength(1)
      expect(posted[0]).toMatchObject({
        game: 'noillirk',
        day: '2026-12-24',
        name: 'Zzqa-test',
        group: 'zzqa-test',
        score: 2500,
        stats: {
          max: 2500,
          solved: true,
          sourceDate: '2026-12-24',
        },
      })

      await page.getByRole('button', { name: 'Share', exact: true }).click()
      await expect(page.getByRole('button', { name: 'Copied!', exact: true })).toBeVisible()
      const plainShare = await page.evaluate(() => navigator.clipboard.readText())
      expect(plainShare).toContain('Crowdict #71 · 14.0 km')
      expect(plainShare).toContain('The Jet Stream')
      expect(plainShare).toContain('🟡🟡🟡🟡🟡🟡🟡🟡🟡🟡')
      expect(plainShare).toContain('Mind Reader')
      expect(plainShare).toContain('sfjc.dev/games/noillirk?d=2026-12-24')
      expect(plainShare).not.toContain('Noillirk')
      for (const answer of topAnswers) {
        expect(plainShare).not.toContain(answer)
      }
      for (const prompt of editionBody.puzzle.prompts) {
        expect(plainShare).not.toContain(prompt.text)
      }

      await page.getByRole('button', { name: 'Share dated edition', exact: true }).click()
      await expect(page.getByRole('button', { name: 'Edition copied!', exact: true })).toBeVisible()
      const datedShare = await page.evaluate(() => navigator.clipboard.readText())
      expect(datedShare).toContain('Play Crowdict #71 (2026-12-24):')
      expect(datedShare).toContain('Crowdict #71 · 14.0 km')
      expect(datedShare).toContain('sfjc.dev/games/noillirk?d=2026-12-24')
      expect(datedShare).not.toContain('Noillirk')
      for (const answer of topAnswers) {
        expect(datedShare).not.toContain(answer)
      }
      for (const prompt of editionBody.puzzle.prompts) {
        expect(datedShare).not.toContain(prompt.text)
      }

      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      expect(overflow).toBeLessThanOrEqual(0)
      expect(posted).toHaveLength(1)
      expect(unmockedWrites).toEqual([])
      expect(consoleErrors).toEqual([])
    } finally {
      await context.close()
    }
  })

  test(`Crowdict #71 (${viewport.name}) live load tolerates new verified off-board answers`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height } })
    const page = await context.newPage()
    try {
      const { unmockedWrites, consoleErrors } = await setupCrowdictBrowser(page)
      await page.addInitScript(() =>
        localStorage.setItem('sfjc_player', JSON.stringify({ name: 'zzqa-test', group: 'zzqa-test' })),
      )
      await page.clock.install({ time: new Date('2026-12-24T12:00:00-08:00') })

      const editionRespPromise = page.waitForResponse(
        (res) => res.url().includes('/api/daily/noillirk?d=2026-12-24') && res.request().method() === 'GET',
      )
      await page.goto('/games/noillirk?d=2026-12-24')
      const editionResp = await editionRespPromise
      expect(editionResp.ok()).toBe(true)
      const editionBody = (await editionResp.json()) as {
        day: string
        sourceDate: string
        puzzle: { editionId: number; prompts: CrowdictPromptPayload[] }
      }
      expect(editionBody.day).toBe('2026-12-24')
      expect(editionBody.sourceDate).toBe('2026-12-24')
      expect(editionBody.puzzle.editionId).toBe(71)
      expect(editionBody.puzzle.prompts).toHaveLength(10)

      await expect(page.getByText('Daily #71', { exact: true })).toBeVisible()
      for (const bandId of ['4', '3', '2', '1']) {
        await expect(page.getByTestId(`band-pill-${bandId}`)).toHaveAttribute('data-band-coverage', 'verified')
      }
      const offBoardCov = await page.getByTestId('band-pill-0').getAttribute('data-band-coverage')
      expect(['verified', 'partial', 'missing']).toContain(offBoardCov)
      await expect(page.getByTestId('coverage-summary')).toContainText('Ranks 1–10 verified')
      const confirmedOnceCount = editionBody.puzzle.prompts.filter((p) => typeof p.once === 'string').length
      if (offBoardCov === 'partial' && confirmedOnceCount > 0) {
        await expect(page.getByTestId('coverage-summary')).toContainText('off-board confirmed')
      }

      await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 500)
      await page.getByRole('button', { name: /Play Solo · Start Climb/ }).click()
      await expect(page.getByRole('heading', { name: editionBody.puzzle.prompts[0]!.text })).toBeVisible()

      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      expect(overflow).toBeLessThanOrEqual(0)
      expect(unmockedWrites).toEqual([])
      expect(consoleErrors).toEqual([])
    } finally {
      await context.close()
    }
  })

  test(`Crowdict #1 (${viewport.name}) reports missing ranks 6-10, scores confirmed off-board answers at 10x weight, and retries; #71 scores ranks 6-10`, async ({
    browser,
  }) => {
    const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height } })
    const page = await context.newPage()
    try {
      const posted: InterceptedResult[] = []
      const { unmockedWrites, consoleErrors } = await setupCrowdictBrowser(page, (result) => posted.push(result))
      await page.addInitScript(() =>
        localStorage.setItem('sfjc_player', JSON.stringify({ name: 'zzqa-test', group: 'zzqa-test' })),
      )
      await page.clock.install({ time: new Date('2026-10-15T12:00:00-07:00') })

      const edition1RespPromise = page.waitForResponse(
        (res) => res.url().includes('/api/daily/noillirk?d=2026-10-15') && res.request().method() === 'GET',
      )
      await page.goto('/games/noillirk?d=2026-10-15')
      const edition1Resp = await edition1RespPromise
      expect(edition1Resp.ok()).toBe(true)
      const edition1Body = (await edition1Resp.json()) as {
        day: string
        sourceDate: string
        puzzle: { editionId: number; prompts: CrowdictPromptPayload[] }
      }
      expect(edition1Body.puzzle.editionId).toBe(1)
      expect(edition1Body.puzzle.prompts).toHaveLength(10)

      await expect(page.getByText('Daily #1', { exact: true })).toBeVisible()
      await expect(page.getByTestId('coverage-notice')).toHaveAttribute('data-top10', 'false')
      await expect(page.getByTestId('coverage-notice')).toContainText('ranks 1–5 (50–100 pts)')
      await expect(page.getByTestId('coverage-notice')).toContainText('10 confirmed off-board answers (10 pts)')
      await expect(page.getByTestId('coverage-notice')).toContainText('ranks 6–10 (Top 10, 25 pts)')
      await expect(page.getByTestId('band-pill-4')).toHaveAttribute('data-band-coverage', 'verified')
      await expect(page.getByTestId('band-pill-3')).toHaveAttribute('data-band-coverage', 'verified')
      await expect(page.getByTestId('band-pill-2')).toHaveAttribute('data-band-coverage', 'verified')
      await expect(page.getByTestId('band-pill-1')).toHaveAttribute('data-band-coverage', 'missing')
      await expect(page.getByTestId('band-pill-1')).toContainText('ranks 6–10 missing')
      await expect(page.getByTestId('band-pill-0')).toHaveAttribute('data-band-coverage', 'partial')
      await expect(page.getByTestId('band-pill-0')).toContainText('10 confirmed')

      await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 500)
      await page.getByRole('button', { name: /Play Solo · Start Climb/ }).click()

      // Round 1 (1x): unverified guess reports missing ranks 6-10 + off-board list, keeps input ready to retry, then scores once (10x1=10).
      await expect(page.getByRole('heading', { name: edition1Body.puzzle.prompts[0]!.text })).toBeVisible()
      const answerInput = page.getByPlaceholder('What would most people say?')
      await answerInput.fill('Donegal')
      await page.getByRole('button', { name: 'Submit answer', exact: true }).click()
      const refusal = page.locator('p.nl-refused[role="alert"]')
      await expect(refusal).toContainText('6 confirmed answers (ranks 1–5 + 1 off-board)')
      await expect(refusal).toContainText('ranks 6–10 (25 pts)')
      await expect(refusal).toHaveAttribute('data-coverage', 'partial')
      await expect(refusal).toHaveAttribute('data-top10', 'false')
      await expect(answerInput).toBeEnabled()
      await expect(answerInput).toBeFocused()

      // Test confirmed off-board answers at 1x (round 1), 2x (round 3), 3x (round 6), and 4x (round 9) -> 10+20+30+40 = 100 pts.
      const offBoardRounds = new Set([0, 2, 5, 8])
      for (let i = 0; i < 10; i++) {
        const prompt = edition1Body.puzzle.prompts[i]!
        const weight = NOILLIRK_WEIGHTS[i]!
        if (offBoardRounds.has(i)) {
          const once = prompt.once!
          expect(once).toBeTruthy()
          await page.getByPlaceholder('What would most people say?').fill(once)
          await page.getByRole('button', { name: 'Submit answer', exact: true }).click()
          if (await page.getByTestId('skip-rise-cue').isVisible().catch(() => false)) {
            await page.getByTestId('sky-stage').click()
          }
          await expect(page.getByRole('heading', { name: 'OFF THE BOARD', exact: true })).toBeVisible()
          await expect(page.getByText(`+${10 * weight} pts (10 × ${weight}×)`)).toBeVisible()
        } else {
          await page.getByRole('button', { name: 'Pass', exact: true }).click()
        }
        if (i < 9) {
          await page.getByRole('button', { name: 'Next', exact: true }).click()
        } else {
          await page.getByRole('button', { name: 'See results', exact: true }).click()
        }
      }

      await expect
        .poll(() => posted.find((r) => r.day === '2026-10-15'))
        .toMatchObject({
          game: 'noillirk',
          day: '2026-10-15',
          score: 100,
        })
      const overflow1 = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      expect(overflow1).toBeLessThanOrEqual(0)

      // Fresh context for #71 verifying that captured boards still score ranks 6-10 (Top 10, 25 x weight).
      const ctx71 = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height } })
      try {
        const page71 = await ctx71.newPage()
        const posted71: InterceptedResult[] = []
        const { unmockedWrites: writes71, consoleErrors: errors71 } = await setupCrowdictBrowser(page71, (r) =>
          posted71.push(r),
        )
        await page71.addInitScript(() =>
          localStorage.setItem('sfjc_player', JSON.stringify({ name: 'zzqa-test', group: 'zzqa-test' })),
        )
        await page71.clock.install({ time: new Date('2026-12-24T12:00:00-08:00') })
        const edition71RespPromise = page71.waitForResponse(
          (res) => res.url().includes('/api/daily/noillirk?d=2026-12-24') && res.request().method() === 'GET',
        )
        await page71.goto('/games/noillirk?d=2026-12-24')
        const edition71Resp = await edition71RespPromise
        expect(edition71Resp.ok()).toBe(true)
        const edition71Body = (await edition71Resp.json()) as {
          puzzle: { editionId: number; prompts: CrowdictPromptPayload[] }
        }
        await expect(page71.getByTestId('band-pill-1')).toHaveAttribute('data-band-coverage', 'verified')
        await page71.clock.pauseAt((await page71.evaluate(() => Date.now())) + 500)
        await page71.getByRole('button', { name: /Play Solo · Start Climb/ }).click()

        for (let i = 0; i < 10; i++) {
          const prompt = edition71Body.puzzle.prompts[i]!
          const weight = NOILLIRK_WEIGHTS[i]!
          if (offBoardRounds.has(i)) {
            const top10Entry = prompt.board?.find((b) => b.band === 1)?.canonical
            expect(top10Entry).toBeTruthy()
            await page71.getByPlaceholder('What would most people say?').fill(top10Entry!)
            await page71.getByRole('button', { name: 'Submit answer', exact: true }).click()
            if (await page71.getByTestId('skip-rise-cue').isVisible().catch(() => false)) {
              await page71.getByTestId('sky-stage').click()
            }
            await expect(page71.getByRole('heading', { name: 'TOP 10', exact: true })).toBeVisible()
            await expect(page71.getByText(`+${25 * weight} pts (25 × ${weight}×)`)).toBeVisible()
          } else {
            await page71.getByRole('button', { name: 'Pass', exact: true }).click()
          }
          if (i < 9) {
            await page71.getByRole('button', { name: 'Next', exact: true }).click()
          } else {
            await page71.getByRole('button', { name: 'See results', exact: true }).click()
          }
        }
        await expect
          .poll(() => posted71.find((r) => r.day === '2026-12-24'))
          .toMatchObject({
            game: 'noillirk',
            day: '2026-12-24',
            score: 250,
          })
        const overflow71 = await page71.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
        expect(overflow71).toBeLessThanOrEqual(0)
        expect(writes71).toEqual([])
        expect(errors71).toEqual([])
      } finally {
        await ctx71.close()
      }

      expect(unmockedWrites).toEqual([])
      expect(consoleErrors).toEqual([])
    } finally {
      await context.close()
    }
  })
}

test('Crowdict shortened phone viewport (375x580) keeps prompt and round controls visible across Enter, Pass, auto-advance, and reduced motion', async ({
  browser,
}) => {
  const viewport = { width: 375, height: 580 }
  const context = await browser.newContext({ viewport })
  const page = await context.newPage()
  try {
    const { unmockedWrites, consoleErrors } = await setupCrowdictBrowser(page)
    await page.addInitScript(() =>
      localStorage.setItem('sfjc_player', JSON.stringify({ name: 'zzqa-test', group: 'zzqa-test' })),
    )
    await page.clock.install({ time: new Date('2026-12-24T12:00:00-08:00') })

    const editionRespPromise = page.waitForResponse(
      (res) => res.url().includes('/api/daily/noillirk?d=2026-12-24') && res.request().method() === 'GET',
    )
    await page.goto('/games/noillirk?d=2026-12-24')
    const editionResp = await editionRespPromise
    expect(editionResp.ok()).toBe(true)
    const editionBody = (await editionResp.json()) as {
      puzzle: { prompts: CrowdictPromptPayload[] }
    }

    const startBtn = page.getByRole('button', { name: /Play Solo · Start Climb/ })
    await expect(startBtn).toBeVisible()
    const startBox = await startBtn.boundingBox()
    expect(startBox).not.toBeNull()
    expect(startBox!.y + startBox!.height).toBeLessThanOrEqual(viewport.height)

    await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 500)
    await startBtn.click()

    const promptHeading = page.getByRole('heading', { name: editionBody.puzzle.prompts[0]!.text })
    const timer = page.getByTestId('climb-timer')
    const passBtn = page.getByRole('button', { name: 'Pass', exact: true })
    const answerInput = page.getByPlaceholder('What would most people say?')
    const submitBtn = page.getByRole('button', { name: 'Submit answer', exact: true })

    await expect(promptHeading).toBeVisible()
    for (const locator of [promptHeading, timer, passBtn, answerInput, submitBtn]) {
      const box = await locator.boundingBox()
      expect(box).not.toBeNull()
      expect(box!.y).toBeGreaterThanOrEqual(0)
      expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height)
    }

    // Enter submits the answer; stage tap skips the rise and reveals matched answer, ranked bars, and countdown together.
    const top0 = editionBody.puzzle.prompts[0]!.board!.find((b) => b.band === 4)!.canonical
    await answerInput.fill(top0)
    await answerInput.press('Enter')
    const skyStage = page.getByTestId('sky-stage')
    await expect(skyStage).toHaveClass(/is-rising/)
    await expect(page.getByTestId('skip-rise-cue')).toBeVisible()
    await skyStage.click()

    const revealCard = page.getByRole('region', { name: 'Round result' })
    await expect(revealCard).toBeVisible()
    await expect(revealCard.locator('.nl-reveal-answer')).toHaveText(top0)
    await expect(revealCard.getByRole('list', { name: 'Top crowd answers' })).toBeVisible()
    await expect(revealCard.getByTestId('reveal-countdown')).toContainText('Next question in 3...')
    const nextBtn = revealCard.getByRole('button', { name: 'Next', exact: true })
    for (const locator of [promptHeading, timer, passBtn, submitBtn, revealCard, nextBtn]) {
      const box = await locator.boundingBox()
      expect(box).not.toBeNull()
      expect(box!.y).toBeGreaterThanOrEqual(0)
      expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height)
    }
    await expect(passBtn).toBeDisabled()
    await expect(submitBtn).toBeDisabled()

    // Countdown ticks down and auto-advance moves cleanly to Question 2.
    await page.clock.runFor(1100)
    await expect(revealCard.getByTestId('reveal-countdown')).toContainText('Next question in 2...')
    await page.clock.runFor(2400)
    await expect(page.getByText('Question 2 of 10 · 1×')).toBeVisible()

    // Pass opens reveal and Enter advances immediately to Question 3.
    await passBtn.click()
    await expect(revealCard.locator('.nl-reveal-answer')).toHaveText('Passed')
    await expect(revealCard.getByTestId('reveal-countdown')).toContainText('Next question in ')
    await page.keyboard.press('Enter')
    await expect(page.getByText('Question 3 of 10 · 2×')).toBeVisible()

    // Reduced motion skips the rise step and keeps controls visible inside the shortened viewport.
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const top2 = editionBody.puzzle.prompts[2]!.board!.find((b) => b.band === 4)!.canonical
    await answerInput.fill(top2)
    await answerInput.press('Enter')
    await expect(page.getByTestId('skip-rise-cue')).toHaveCount(0)
    await expect(skyStage).not.toHaveClass(/is-rising/)
    await expect(revealCard.locator('.nl-reveal-answer')).toHaveText(top2)
    await expect(revealCard.getByTestId('reveal-countdown')).toContainText('Next question in ')
    const submitBox = await submitBtn.boundingBox()
    expect(submitBox).not.toBeNull()
    expect(submitBox!.y + submitBox!.height).toBeLessThanOrEqual(viewport.height)

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect(overflow).toBeLessThanOrEqual(0)
    expect(unmockedWrites).toEqual([])
    expect(consoleErrors).toEqual([])
  } finally {
    await context.close()
  }
})

test('Crowdict phone keyboard resize (375x340 and 375x300) keeps Pass and Submit visible and tappable through reveal and next question', async ({
  browser,
}) => {
  const context = await browser.newContext({ viewport: { width: 375, height: 667 } })
  const page = await context.newPage()
  try {
    const { unmockedWrites, consoleErrors } = await setupCrowdictBrowser(page)
    await page.addInitScript(() =>
      localStorage.setItem('sfjc_player', JSON.stringify({ name: 'zzqa-test', group: 'zzqa-test' })),
    )
    await page.clock.install({ time: new Date('2026-12-24T12:00:00-08:00') })

    const editionRespPromise = page.waitForResponse(
      (res) => res.url().includes('/api/daily/noillirk?d=2026-12-24') && res.request().method() === 'GET',
    )
    await page.goto('/games/noillirk?d=2026-12-24')
    const editionResp = await editionRespPromise
    expect(editionResp.ok()).toBe(true)
    const editionBody = (await editionResp.json()) as {
      puzzle: { prompts: CrowdictPromptPayload[] }
    }

    await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 500)
    await page.getByRole('button', { name: /Play Solo · Start Climb/ }).click()

    const promptHeading = page.getByRole('heading', { name: editionBody.puzzle.prompts[0]!.text })
    const timer = page.getByTestId('climb-timer')
    const passBtn = page.getByRole('button', { name: 'Pass', exact: true })
    const answerInput = page.getByPlaceholder('What would most people say?')
    const submitBtn = page.getByRole('button', { name: 'Submit answer', exact: true })

    const expectControlsInsideHeight = async (visibleHeight: number, checkPrompt = true) => {
      const targets = checkPrompt
        ? [promptHeading, timer, passBtn, answerInput, submitBtn]
        : [timer, passBtn, answerInput, submitBtn]
      for (const locator of targets) {
        await expect(locator).toBeVisible()
        await expect
          .poll(async () => {
            const box = await locator.boundingBox()
            return box ? { y: box.y, bottom: box.y + box.height } : null
          })
          .toEqual(
            expect.objectContaining({
              y: expect.any(Number),
              bottom: expect.any(Number),
            }),
          )
        await expect
          .poll(async () => {
            const box = await locator.boundingBox()
            return box ? box.y >= 0 && box.y + box.height <= visibleHeight : false
          })
          .toBe(true)
      }
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      expect(overflow).toBeLessThanOrEqual(0)
    }

    await answerInput.focus()
    for (const visibleHeight of [340, 300]) {
      await page.setViewportSize({ width: 375, height: visibleHeight })
      await expectControlsInsideHeight(visibleHeight)
    }

    // Submit with the keyboard-sized 300 px height active and confirm controls stay inside 300 px through reveal.
    const top0 = editionBody.puzzle.prompts[0]!.board!.find((b) => b.band === 4)!.canonical
    await answerInput.fill(top0)
    await submitBtn.click()
    if (await page.getByTestId('skip-rise-cue').isVisible().catch(() => false)) {
      await page.getByTestId('sky-stage').click()
    }
    const revealCard = page.getByRole('region', { name: 'Round result' })
    await expect(revealCard).toBeVisible()
    await expect(revealCard.locator('.nl-reveal-answer')).toHaveText(top0)
    await expectControlsInsideHeight(300, false)
    await expect(passBtn).toBeDisabled()
    await expect(submitBtn).toBeDisabled()

    // Advance to Question 2 while still at 375x300 and verify Pass & Submit are visible and tappable.
    await page.getByRole('button', { name: 'Next', exact: true }).click()
    await expect(page.getByText('Question 2 of 10 · 1×')).toBeVisible()
    const prompt2Heading = page.getByRole('heading', { name: editionBody.puzzle.prompts[1]!.text })
    await expect(prompt2Heading).toBeVisible()
    const prompt2Box = await prompt2Heading.boundingBox()
    expect(prompt2Box).not.toBeNull()
    expect(prompt2Box!.y).toBeGreaterThanOrEqual(0)
    expect(prompt2Box!.y + prompt2Box!.height).toBeLessThanOrEqual(300)
    await expectControlsInsideHeight(300, false)

    await passBtn.click()
    await expect(revealCard.locator('.nl-reveal-answer')).toHaveText('Passed')
    await expectControlsInsideHeight(300, false)
    await page.getByRole('button', { name: 'Next', exact: true }).click()
    await expect(page.getByText('Question 3 of 10 · 2×')).toBeVisible()

    expect(unmockedWrites).toEqual([])
    expect(consoleErrors).toEqual([])
  } finally {
    await context.close()
  }
})

test('Chainle opens the first archive edition and plays its recorded rounds', async ({ page }) => {
  await mockSyncIdentity(page)
  await page.route('**/api/results**', (route) => route.fulfill({ json: { rows: [] } }))
  const day = '2026-08-20'
  const response = await page.request.get('/api/daily/chainle?d=' + day)
  expect(response.ok()).toBe(true)
  const { puzzle, sourceDate } = await response.json()
  expect(sourceDate).toBe(day)
  await page.goto('/games/chainle')
  await expect(page.getByTitle('Pick a day')).toHaveValue(siteDay())
  await page.getByRole('link', { name: 'Archive', exact: true }).click()
  await page.getByText('August 2026', { exact: true }).click()
  await page.getByRole('link', { name: day, exact: true }).click()
  await page.getByRole('button', { name: "Play today's game" }).click()
  for (const round of puzzle.pairs) {
    await expect(page.getByRole('heading', { name: round.anchors.join(' · '), exact: true })).toBeVisible()
    await page.getByRole('textbox', { name: 'Your word' }).fill(round.answers[0].word)
    await page.getByRole('button', { name: 'Link', exact: true }).click()
    await page.getByRole('button', { name: /^(Next round|See final score)$/ }).click()
  }
  await expect(page.getByRole('button', { name: 'Share', exact: true })).toBeVisible()
})

test('original geography games open from their old URLs and play natively with no publisher frame', async ({
  page,
}) => {
  await mockSyncIdentity(page)
  await page.route('**/api/results**', (route) => route.fulfill({ json: { rows: [], legacyRows: [] } }))
  for (const [old, game, title] of [
    ['outline', 'worldle', 'Worldle'],
    ['hop', 'travle', 'Travle'],
    ['pin', 'maptap', 'MapTap'],
    ['ballpark', 'fermi', 'Fermi'],
  ] as const) {
    await page.goto('/games/' + old)
    await expect(page).toHaveURL(new RegExp('/games/' + game + '$'))
    await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible()
    // All 4 play natively here now, so none shows a publisher frame.
    await expect(page.locator('iframe')).toHaveCount(0)
  }
})
