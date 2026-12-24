import { expect, test } from '@playwright/test'
import { siteDay } from '../src/lib/daily'
import { mockSyncIdentity } from './helpers/sync-identity-mock'

test('the collection opens Crowdict’s native dated player and links to the native Kabloom player', async ({ page }) => {
  await mockSyncIdentity(page)
  await page.route('**/api/results**', (route) => {
    const pathname = new URL(route.request().url()).pathname
    if (pathname.endsWith('/run')) return route.fulfill({ json: { result: null } })
    if (pathname.endsWith('/start')) return route.fulfill({ json: { ok: true } })
    return route.fulfill({ json: { rows: [] } })
  })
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
      await mockSyncIdentity(page)
      await page.route('**/_vercel/**', (route) =>
        route.fulfill({ status: 200, contentType: 'application/javascript', body: '' }),
      )
      const posted: { game: string; day: string; score: number; stats?: Record<string, unknown> }[] = []
      const unmockedWrites: string[] = []
      const consoleErrors: string[] = []
      page.on('pageerror', (err) => consoleErrors.push(err.message))
      page.on('console', (msg) => {
        if (msg.type() === 'error') consoleErrors.push(msg.text())
      })
      page.on('request', (req) => {
        if (req.method() !== 'GET') {
          const pathname = new URL(req.url()).pathname
          if (!pathname.startsWith('/api/results') && !pathname.startsWith('/api/sync/')) {
            unmockedWrites.push(`${req.method()} ${pathname}`)
          }
        }
      })

      await page.addInitScript(() =>
        localStorage.setItem('sfjc_player', JSON.stringify({ name: 'zzqa-test', group: 'zzqa-test' })),
      )
      await page.route('**/api/results**', async (route) => {
        const req = route.request()
        const pathname = new URL(req.url()).pathname
        if (pathname.endsWith('/run')) return route.fulfill({ json: { result: null } })
        if (pathname.endsWith('/start')) return route.fulfill({ json: { ok: true } })
        if (req.method() === 'POST') {
          const body = req.postDataJSON()
          posted.push({ game: body.game, day: body.today, score: body.score, stats: body.stats })
          return route.fulfill({ json: { ok: true } })
        }
        return route.fulfill({ json: { rows: [] } })
      })

      await page.clock.install({ time: new Date('2026-12-19T12:00:00-08:00') })
      await page.goto('/games/noillirk?d=2026-12-19')
      await expect(page.getByText('Daily #66', { exact: true })).toBeVisible()
      await expect(page.getByRole('heading', { name: 'Crowdict', exact: true }).first()).toBeVisible()
      await expect(page.getByTestId('coverage-notice')).toContainText(
        "Crowdict's full off-board list (10 pts) isn't published",
      )
      await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 500)
      await page.getByRole('button', { name: /Play Solo · Start Climb/ }).click()
      await expect(page.getByRole('heading', { name: 'Name a frozen dessert' })).toBeVisible()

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

      const continueBtn = page.getByRole('button', { name: 'Continue', exact: true })
      if (await continueBtn.isVisible().catch(() => false)) await continueBtn.click()
      await expect(page.getByText('OFF THE BOARD', { exact: true })).toBeVisible()
      await expect(page.getByTestId('reveal-gain')).toHaveText('+1m')
      await expect(page.getByText('+10 pts (10 × 1×)')).toBeVisible()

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
        await mockSyncIdentity(freshPage)
        await freshPage.route('**/api/results**', (route) => {
          const pathname = new URL(route.request().url()).pathname
          if (pathname.endsWith('/run')) return route.fulfill({ json: { result: null } })
          return route.fulfill({ json: { rows: [] } })
        })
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
      } finally {
        await freshContext.close()
      }
    } finally {
      await context.close()
    }
  })
}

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
