import { test, expect, type Page } from '@playwright/test'
import { siteDay, shiftDay } from '../src/lib/daily'
import { seededShuffleIndices } from '../src/lib/pyralinks'
import { replayWonderhops, type WonderhopsPrompt } from '../src/lib/wonderhops'
import type { BoardRow } from '../src/lib/results'
import { mockSyncIdentity } from './helpers/sync-identity-mock'
import worldle20261129 from '../tests/fixtures/publisher/worldle-2026-11-29.json'
const today = siteDay()
async function scoreMock(page: Page, player = true) {
  await mockSyncIdentity(page)
  const rows: BoardRow[] = []
  if (player)
    await page.addInitScript(() =>
      localStorage.setItem('sfjc_player', JSON.stringify({ name: 'Alice', group: 'daily-e2e' })),
    )
  await page.route('**/api/results**', async (route) => {
    const request = route.request()
    // The saved-run lookup shares this address prefix. It answers that no earlier result exists.
    if (new URL(request.url()).pathname.endsWith('/run')) return route.fulfill({ json: { result: null } })
    // Game starts only light up friends' drawers. They are not results.
    if (new URL(request.url()).pathname.endsWith('/start')) return route.fulfill({ json: { ok: true } })
    if (request.method() === 'POST') {
      const b = request.postDataJSON()
      const index = rows.findIndex((r) => r.name === b.name && r.day === b.today && r.game === b.game)
      const row = { name: b.name, day: b.today, game: b.game, score: b.score, stats: b.stats ?? {} }
      if (index < 0) rows.push(row)
      else if (rows[index]!.score < row.score) rows[index] = row
      return route.fulfill({ json: { ok: true } })
    }
    return route.fulfill({ json: { rows } })
  })
  return rows
}
test('Orbs plays the publisher edition, posts its attempts and restores its result', async ({ page }) => {
  const rows = await scoreMock(page)
  const base = { id: 'example', description: 'Choose the published answer.', starThresholds: [1, 2, 3] }
  await page.route('**/api/orbs/publisher?**', (route) =>
    route.fulfill({
      json: {
        day: today,
        playable: {
          orange: {
            ...base,
            type: 'bijection',
            title: 'Matching round',
            pairs: [
              { id: 'a', itemA: 'Maple', itemB: 'Tree' },
              { id: 'b', itemA: 'Quartz', itemB: 'Mineral' },
            ],
          },
          green: {
            ...base,
            type: 'categorization',
            title: 'Sorting round',
            categories: ['Liquid', 'Solid'],
            items: [{ id: 's', text: 'Ice', category: 'Solid' }],
          },
          blue: {
            ...base,
            type: 'themed',
            title: 'Written clue',
            clues: [{ id: 'w', hint: 'South American capital', answers: ['Bogotá'] }],
          },
          purple: { ...base, type: 'long-list', title: 'Word list', answers: ['apple', 'pear', 'peach', 'mango'] },
        },
      },
    }),
  )
  const open = async (title: RegExp) => {
    await page.getByRole('link', { name: /All four puzzles/ }).click()
    await page.getByRole('link', { name: title }).click()
  }
  const tap = (name: string) => page.getByRole('button', { name, exact: true }).click()
  const type = async (answer: string, name = 'Answer') => {
    await page.getByRole('textbox', { name }).fill(answer)
    await page.getByRole('button', { name: 'Submit', exact: true }).click()
  }
  await page.goto('/games/orbs')
  await page.getByRole('link', { name: /Matching round/ }).click()
  await tap('Maple')
  await tap('Mineral')
  await tap('Maple')
  await tap('Tree')
  await page.reload()
  await expect(page.getByRole('img', { name: '2 of 3 lives' })).toBeVisible()
  await tap('Quartz')
  await tap('Mineral')
  await open(/Sorting round/)
  // On a desktop the row shows its category buttons on hover, as on dailyorbs.com.
  const ice = page.getByRole('listitem').filter({ hasText: 'Ice' })
  await ice.hover()
  await ice.getByRole('button', { name: 'Solid', exact: true }).click()
  await open(/Written clue/)
  await type('Bogota', 'Clue 1')
  await open(/Word list/)
  await type('plum')
  await type('pear')
  await page.getByRole('button', { name: 'Reveal answers' }).click()
  await page.getByRole('button', { name: 'Reveal', exact: true }).click()
  await page.getByRole('link', { name: /All four puzzles/ }).click()
  await expect(page.getByTestId('orbs-result')).toHaveText('5/12 orbs')
  await expect(page.getByText('Saved to your daily scores')).toBeVisible()
  const moves = {
    orange: [
      ['Maple', 'Mineral'],
      ['Maple', 'Tree'],
      ['Quartz', 'Mineral'],
    ],
    green: [['s', 'Solid']],
    blue: [['w', 'Bogota']],
    purple: [['pear'], []],
  }
  await expect.poll(() => rows.find((row) => row.game === 'orbs')).toMatchObject({ score: 5, stats: { moves } })
  await page.evaluate(() => {
    for (const key of Object.keys(localStorage))
      if (key.startsWith('sfjc_publisher_orbs:')) localStorage.removeItem(key)
  })
  await page.route('**/api/results/run', (route) =>
    route.fulfill({ json: { result: { score: 5, stats: { n: 5 }, moves } } }),
  )
  await page.reload()
  await expect(page.getByTestId('orbs-result')).toHaveText('5/12 orbs')
})

test('Mini solves, saves, restores, navigates dates, and ranks only unassisted play', async ({ page }) => {
  const rows = await scoreMock(page)
  const api = await page.request.get(`/api/daily/mini?d=${today}`)
  const { puzzle } = await api.json()
  await page.goto('/games/mini')
  const boxes = page.getByRole('textbox', { name: /^Row/ })
  await expect(boxes.first()).toBeVisible()
  await boxes.first().fill(puzzle.cells.find(Boolean))
  await page.reload()
  await page.getByRole('button', { name: 'Continue puzzle', exact: true }).click()
  await expect(boxes.first()).toHaveValue(puzzle.cells.find(Boolean))
  for (let i = 0; i < puzzle.cells.length; i++)
    if (puzzle.cells[i])
      await page
        .getByRole('textbox', {
          name: new RegExp(`^Row ${Math.floor(i / puzzle.width) + 1}, column ${(i % puzzle.width) + 1}(,|$)`),
        })
        .fill(puzzle.cells[i])
  await expect(page.getByTestId('mini-result')).toBeVisible()
  await expect.poll(() => rows.find((r) => r.game === 'mini')?.stats.solved).toBe(true)
  await page.getByRole('button', { name: 'Previous day', exact: true }).click()
  await expect(page).toHaveURL(new RegExp(shiftDay(today, -1)))
  await page.getByRole('button', { name: 'Reveal ▾', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Puzzle', exact: true }).click()
  await expect(page.getByTestId('mini-result')).toContainText('Assisted · not ranked')
  // The assisted solve still counts as completed, sent as 0 so it ranks below every timed solve.
  await expect.poll(() => rows.filter((r) => r.game === 'mini').length).toBe(2)
  expect(rows.find((r) => r.game === 'mini' && r.score === 0)?.stats.solved).toBe(false)
  await page.reload()
  await expect(page.getByTestId('mini-result')).toContainText('Assisted · not ranked')
  await page.goto(`/games/mini?d=${shiftDay(today, 1)}`)
  await expect(page.getByText('Future preview · practice only, not ranked')).toBeVisible()
})
test('Connections full daily solve syncs and survives reload', async ({ page }) => {
  const rows = await scoreMock(page)
  const { puzzle } = await (await page.request.get(`/api/daily/connections?d=${today}`)).json()
  await page.goto('/games/connections/daily')
  for (const group of puzzle.groups) {
    for (const word of group.words) await page.getByRole('button', { name: word, exact: true }).click()
    await page.getByRole('button', { name: 'Submit', exact: true }).click()
  }
  await expect(page.getByTestId('connections-result')).toBeVisible()
  await expect.poll(() => rows.find((r) => r.game === 'connections')?.score).toBe(4)
  await page.reload()
  await expect(page.getByTestId('connections-result')).toBeVisible()
  await expect(page.getByTestId('connections-revealed-group')).toHaveCount(4)
})
test('historical Bee answers earn points and appear in calendar with no 24 board', async ({ page }) => {
  const rows = await scoreMock(page)
  const { puzzle } = await (await page.request.get(`/api/daily/bee?d=${today}`)).json()
  await page.goto('/games/spelling-bee')
  await expect(page.getByRole('heading', { name: 'Spelling Bee', exact: true })).toBeVisible()
  await page.keyboard.type(puzzle.answers[0])
  await page.keyboard.press('Enter')
  await expect.poll(() => rows.find((r) => r.game === 'bee')?.score ?? 0).toBeGreaterThan(0)
  rows.push({ name: 'Bob', game: 'bee', day: today, score: 1, stats: { n: 1 } })
  await page.goto('/leaderboards')
  await expect(page.getByRole('region', { name: 'Day results' })).toContainText('Alice')
  await page.getByRole('button', { name: 'Spelling Bee', exact: true }).click()
  await expect(page.getByTestId('board-bee')).toContainText('Alice')
  await expect(page.getByRole('heading', { name: /^Your stats/ })).toBeVisible()
  await expect(page.getByRole('button', { name: new RegExp(`^${today}, Alice, Bob`) })).toBeVisible()
  await page.getByRole('button', { name: 'Wins', exact: true }).click()
  await expect(page.getByRole('button', { name: new RegExp(`^${today}, Alice won 1`) })).toBeVisible()
  await expect(page.getByRole('button', { name: '24', exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Next month' })).toBeDisabled()
  await expect(page.getByRole('img', { name: 'Your last 14 days', exact: true })).toBeVisible()
})
test('Anthropeum completes ten artifacts and syncs its result', async ({ page }) => {
  const rows = await scoreMock(page)
  const { puzzle } = await (await page.request.get(`/api/daily/anthropeum?d=${today}`)).json()
  const buckets = Array<number>(50).fill(0)
  buckets[25] = 2
  buckets[39] = 3
  const roundSums = Object.fromEntries(puzzle.artifacts.map((a: { id: number }) => [a.id, 32000]))
  await page.route('**/api/anthropeum/distribution?*', (route) =>
    route.fulfill({ json: { buckets, totalPlayers: 5, roundSums, roundPlayers: 4 } }),
  )
  rows.push({ name: 'Bob', game: 'anthropeum', day: today, score: 49000, stats: {} })
  await page.goto('/games/anthropeum')
  await page.getByRole('button', { name: 'Play today’s game', exact: true }).click()
  for (let i = 0; i < 10; i++) {
    const a = puzzle.artifacts[i]
    await page.getByText('Precise coordinates and date', { exact: true }).click()
    await page.getByLabel('Latitude', { exact: true }).fill(String(a.target.lat))
    await page.getByLabel('Longitude', { exact: true }).fill(String(a.target.lon))
    await page.getByLabel('Period start', { exact: true }).fill(String(Math.floor((a.beginYear + a.endYear) / 2)))
    await page.getByRole('button', { name: 'Lock in guess', exact: true }).click()
    await page.getByRole('button', { name: i < 9 ? 'Next artifact →' : 'See final score', exact: true }).click()
  }
  await expect(page.getByTestId('anthropeum-result')).toBeVisible()
  await expect.poll(() => rows.find((r) => r.game === 'anthropeum' && r.name === 'Alice')?.stats.solved).toBe(true)
  await expect(page.getByRole('group', { name: 'Original Anthropeum player score distribution' })).toBeVisible()
  await expect(page.getByText('Player average 8,000').first()).toBeVisible()
  await expect(page.getByRole('row', { name: /Bob/ })).toContainText('49,000')
  await expect(page.getByRole('row', { name: /Alice/ })).toContainText('(you)')
  await page.reload()
  await expect(page.getByTestId('anthropeum-result')).toBeVisible()
})
test('Krillion same-day dive uses official scores and unlocks the full answer review', async ({ page }) => {
  const rows = await scoreMock(page)
  await page.clock.install({ time: new Date('2026-11-17T20:00:00Z') })
  await page.goto('/games/krillion?d=2026-11-17')
  await expect(page.locator('input[type=date]')).toHaveValue('2026-11-17')
  await expect(page.getByTestId('krillion-review')).toHaveCount(0)
  await page.getByRole('button', { name: 'Begin dive', exact: true }).click()
  for (const [index, answer] of [
    'Zootopia',
    'Taco',
    'Rhinoceros',
    'Michael Jordan',
    'Louisville',
    'Apple',
    'Jett',
  ].entries()) {
    await page.clock.runFor(3100)
    await page.getByLabel('Your answer', { exact: true }).fill(answer)
    await page.getByRole('button', { name: 'Dive · submit answer', exact: true }).click()
    await page.getByRole('button', { name: index < 6 ? 'DESCEND ▼' : 'SURFACE ▲', exact: true }).click()
  }
  await expect(page.getByTestId('krillion-result').locator('.krillion-done-score strong')).toHaveText('90')
  await expect.poll(() => rows.find((r) => r.game === 'krillion')?.score).toBe(90)
  await page.getByRole('textbox', { name: 'Search accepted answers' }).fill('Zootopia')
  await page.clock.runFor(300)
  await expect(page.getByTestId('krillion-review')).toContainText('Zootopia')
  await expect(page.getByTestId('krillion-review')).toContainText('Plankton · 10')
  await page.reload()
  await expect(page.getByTestId('krillion-result')).toBeVisible()
})
test('score delivery retries after a transient server failure', async ({ page }) => {
  let requests = 0
  const rows = await scoreMock(page)
  await page.route('**/api/results', async (route) => {
    if (route.request().method() !== 'POST') return route.fallback()
    requests++
    if (requests === 1) return route.fulfill({ status: 503, json: { error: 'Temporary outage' } })
    return route.fallback()
  })
  const { puzzle } = await (await page.request.get(`/api/daily/bee?d=${today}`)).json()
  await page.goto('/games/spelling-bee')
  await expect(page.getByRole('heading', { name: 'Spelling Bee', exact: true })).toBeVisible()
  await page.keyboard.type(puzzle.answers[0])
  await page.keyboard.press('Enter')
  await expect.poll(() => requests).toBe(1)
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
  await expect.poll(() => rows.find((r) => r.game === 'bee')?.score ?? 0).toBeGreaterThan(0)
})

test('guest result queues until a name is saved', async ({ page }) => {
  const rows = await scoreMock(page, false)
  const { puzzle } = await (await page.request.get(`/api/daily/bee?d=${today}`)).json()
  await page.goto('/games/spelling-bee')
  await expect(page.getByRole('heading', { name: 'Spelling Bee', exact: true })).toBeVisible()
  await page.keyboard.type(puzzle.answers[0])
  await page.keyboard.press('Enter')
  await expect
    .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('sfjc_results_queue_v2') ?? '[]').length))
    .toBe(1)
  // With no name the words reach the shared hive as the hidden guest, and the result stays queued for a name.
  expect(rows.every((r) => r.name === 'Guest')).toBe(true)
  await page.goto('/leaderboards')
  await page.getByRole('button', { name: 'Add your name', exact: true }).click()
  await page.getByLabel('Your name', { exact: true }).fill('GuestPlayer')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect.poll(() => rows.find((r) => r.name === 'GuestPlayer')?.score ?? 0).toBeGreaterThan(0)
})
test('Krillion rejects can be retried; reload keeps the deadline and expiry submits the draft', async ({ page }) => {
  await scoreMock(page)
  // The clock pauses only after load: React reveals streamed content on a timer, so a paused clock leaves it hidden.
  await page.clock.install({ time: new Date('2026-11-17T20:00:00Z') })
  await page.goto('/games/krillion?d=2026-11-17')
  await expect(page.getByRole('button', { name: 'Begin dive', exact: true })).toBeVisible()
  await page.clock.pauseAt(new Date('2026-11-17T20:01:00Z'))
  await page.getByRole('button', { name: 'Begin dive', exact: true }).click()
  await page.clock.runFor(3100)
  await page.getByLabel('Your answer', { exact: true }).fill('qzxqzxqzxqzx')
  await page.getByRole('button', { name: 'Dive · submit answer', exact: true }).click()
  await expect(page.getByRole('status')).toContainText(/try again/i)
  await expect(page.getByRole('button', { name: 'DESCEND ▼' })).toHaveCount(0)
  await page.clock.runFor(4000)
  const remaining = await page.getByRole('timer').innerText()
  await page.reload()
  // Steps the paused clock in small ticks until React reveals the streamed page, well under the timer's 1-second display.
  await expect.poll(async () => (await page.clock.runFor(50), page.getByRole('timer').count())).toBe(1)
  await expect(page.getByRole('timer')).toHaveText(remaining)
  await page.getByLabel('Your answer', { exact: true }).fill('Zootopia')
  await page.clock.runFor(26000)
  await expect(page.getByRole('status')).toContainText('PLANKTON')
  await expect(page.getByRole('status')).toContainText('+10 PTS')
})
test('historical Bee hives stay practice and never post daily scores', async ({ page }) => {
  const rows = await scoreMock(page)
  await page.goto('/games/spelling-bee?a=2023-01-01')
  await expect(page.getByText('Past hive · 2023-01-01 · practice')).toBeVisible()
  await page.keyboard.type('acne')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('link', { name: 'acne', exact: true })).toBeVisible()
  await page.waitForTimeout(1800)
  expect(rows).toHaveLength(0)
})

test('a future preview never becomes a ranked result after its date arrives', async ({ page }) => {
  const rows = await scoreMock(page)
  await page.clock.install({ time: new Date('2026-11-16T20:00:00Z') })
  const { puzzle } = await (await page.request.get('/api/daily/mini?d=2026-11-17')).json()
  await page.goto('/games/mini?d=2026-11-17')
  await page.getByRole('textbox', { name: /^Row/ }).first().fill(puzzle.cells.find(Boolean))
  await expect.poll(() => page.evaluate(() => localStorage.getItem('sfjc_future_practice:mini:2026-11-17'))).toBe('1')
  await page.getByRole('button', { name: 'Pause puzzle', exact: true }).click()
  await page.clock.setFixedTime(new Date('2026-11-17T20:00:00Z'))
  await page.reload()
  await page.getByRole('button', { name: 'Continue puzzle', exact: true }).click()
  for (let i = 0; i < puzzle.cells.length; i++)
    if (puzzle.cells[i])
      await page
        .getByRole('textbox', {
          name: new RegExp(`^Row ${Math.floor(i / puzzle.width) + 1}, column ${(i % puzzle.width) + 1}(,|$)`),
        })
        .fill(puzzle.cells[i])
  await expect(page.getByTestId('mini-result')).toBeVisible()
  await page.waitForTimeout(300)
  expect(rows).toHaveLength(0)
})

test('Mini pause and leaving freeze the clock; Tab changes clues and scoped checks stay unranked', async ({ page }) => {
  const rows = await scoreMock(page)
  await page.clock.install({ time: new Date('2026-11-17T20:00:00Z') })
  await page.goto('/games/mini?d=2026-11-17')
  await expect(page.getByRole('textbox', { name: /^Row/ }).first()).toBeVisible()
  await page.clock.runFor(5100)
  await page.getByRole('button', { name: 'Pause puzzle', exact: true }).click()
  await expect(page.getByRole('textbox', { name: /^Row/ })).toHaveCount(0)
  await page.clock.runFor(60000)
  await expect(page.getByRole('button', { name: 'Resume puzzle', exact: true })).toContainText('0:05')
  await page.getByRole('button', { name: 'Continue puzzle', exact: true }).click()
  await page.clock.runFor(2000)
  await page.reload()
  await expect(page.getByRole('button', { name: 'Continue puzzle', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Resume puzzle', exact: true })).toContainText('0:07')
  await page.getByRole('button', { name: 'Continue puzzle', exact: true }).click()
  await page.getByRole('textbox', { name: /^Row/ }).first().focus()
  await page.keyboard.press('Tab')
  await page.getByRole('button', { name: 'Reveal ▾', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Square', exact: true }).click()
  await expect(page.getByText('Assisted · not ranked', { exact: true })).toBeVisible()
  const filled = await page
    .getByRole('textbox', { name: /^Row/ })
    .evaluateAll((es) => es.filter((e) => (e as HTMLInputElement).value).length)
  expect(filled).toBe(1)
  expect(rows).toHaveLength(0)
})

test('an idle daily page switches puzzle at Pacific midnight and retries a late feed', async ({ page }) => {
  await scoreMock(page)
  const before = '2026-11-19'
  const after = '2026-11-20'
  let requested = 0
  await page.clock.install({ time: new Date(`${after}T07:59:50Z`) })
  await page.clock.pauseAt(new Date(`${after}T07:59:55Z`))
  await page.route('**/api/daily/fivefold?*', async (route) => {
    const date = new URL(route.request().url()).searchParams.get('d')
    if (date === after && ++requested === 1) return route.fulfill({ status: 503, json: { error: 'Puzzle delayed' } })
    return route.fulfill({ json: { day: date, sourceDate: date, puzzle: { date, answer: 'arose', id: 1, number: 1 } } })
  })
  await page.goto('/games/wordle')
  const picker = page.locator('input[type=date]').first()
  await expect(picker).toHaveValue(before)
  await page.clock.runFor(5100)
  await expect(picker).toHaveValue(after)
  const error = page.getByRole('alert').filter({ hasText: 'Puzzle delayed' })
  await expect(error).toBeVisible()
  await page.clock.runFor(60000)
  await expect(error).toHaveCount(0)
  expect(requested).toBe(2)
  await page.goto(`/games/wordle?d=${before}`)
  await expect(picker).toHaveValue(before)
})

test('a daily game in progress keeps its date across midnight', async ({ page }) => {
  await scoreMock(page)
  await page.clock.install({ time: new Date('2026-11-20T07:59:00Z') })
  await page.route('**/api/daily/fivefold?*', (route) => {
    const day = new URL(route.request().url()).searchParams.get('d')
    return route.fulfill({ json: { day, sourceDate: day, puzzle: { date: day, answer: 'arose', id: 1, number: 1 } } })
  })
  await page.goto('/games/wordle')
  const picker = page.locator('input[type=date]').first()
  await expect(picker).toHaveValue('2026-11-19')
  await expect(page.getByRole('button', { name: 'Enter', exact: true })).toBeVisible()
  await page.clock.pauseAt(new Date('2026-11-20T07:59:55Z'))
  await page.keyboard.type('aros')
  await page.clock.runFor(5100)
  await expect(picker).toHaveValue('2026-11-19')
  await page.getByRole('button', { name: 'Today', exact: true }).click()
  await expect(picker).toHaveValue('2026-11-20')
})

test('an open game follows a run played on another device without a reload', async ({ page }) => {
  await scoreMock(page)
  const pair = (word: string) => ({ anchors: ['left', 'right'], answers: [{ word, points: 1000 }], accepted: [] })
  const words = ['one', 'two', 'three', 'four', 'five']
  await page.route('**/api/daily/chainle?**', (route) =>
    route.fulfill({ json: { day: today, sourceDate: today, puzzle: { date: today, pairs: words.map(pair) } } }),
  )
  await page.clock.install()
  await page.goto('/games/chainle')
  await page.getByRole('button', { name: "Play today's game" }).click()
  await expect(page.getByText(/round 1 of 5/i)).toBeVisible()
  // The state mirror writes the other device's newer run and announces it.
  await page.evaluate(
    ([key, run]) => {
      localStorage.setItem(key!, run!)
      window.dispatchEvent(new CustomEvent('sfjc-state-pulled', { detail: [key] }))
    },
    [`chainle:v1:${today}:${today}`, JSON.stringify(words.slice(0, 3))],
  )
  await expect(page.getByText(/round 4 of 5/i)).toBeVisible()
  // The other device finishes, and the next check for a saved result opens it here.
  await page.route('**/api/results/run', (route) =>
    route.fulfill({ json: { result: { score: 4000, stats: { n: 5 }, moves: [...words.slice(0, 4), 'miss'] } } }),
  )
  await page.clock.fastForward(16000)
  await expect(page.getByTestId('chainle-result')).toHaveText(/4,000\s*of 5000/)
})

/**
 * Serves the publisher edition captured for `day` as today's puzzle, with the browser clock moved to noon Pacific on
 * that day, so the test never depends on today's capture or on the day it runs.
 */
async function serveEdition(page: Page, game: string, day: string, extra: object = {}) {
  const res = await page.request.get(`/api/daily/${game}?d=${day}`)
  expect(res.ok()).toBe(true)
  const puzzle = { ...(await res.json()).puzzle, ...extra }
  await page.clock.install({ time: new Date(`${day}T12:00:00-08:00`) })
  await page.route(`**/api/daily/${game}?**`, (route) => route.fulfill({ json: { day, sourceDate: day, puzzle } }))
  return puzzle
}

test('Worldle restores a wrong guess, solves, posts its guesses and plays a bonus round', async ({ page }) => {
  const rows = await scoreMock(page)
  await serveEdition(page, 'worldle', '2026-11-29', { bonus: worldle20261129.payload.bonus })
  const guess = async (name: string) => {
    await page.getByRole('combobox', { name: 'Guess a country or territory' }).fill(name)
    await page.getByRole('button', { name: 'Guess', exact: true }).click()
  }
  await page.goto('/games/worldle')
  await guess('France')
  await page.reload()
  await expect(page.getByRole('list', { name: 'Guesses' })).toContainText('France')
  await guess('Malaysia')
  await expect(page.getByTestId('worldle-result')).toHaveText('2/6')
  await expect
    .poll(() => rows.find((r) => r.game === 'worldle'))
    .toMatchObject({ score: 5, stats: { moves: ['FR', 'MY'], solved: true } })
  const bonus = page.getByTestId('worldle-bonus')
  await bonus.getByRole('tab', { name: /Flag/ }).click()
  await bonus.getByRole('button', { name: 'flag option SG' }).click()
  await bonus.getByRole('button', { name: 'flag option MY' }).click()
  await expect(bonus).toContainText('1 passed')
  expect(rows.filter((r) => r.game === 'worldle')).toHaveLength(1)
})

test('Travle marks a detour and posts the finished route', async ({ page }) => {
  const rows = await scoreMock(page)
  await serveEdition(page, 'travle', '2026-11-29')
  const route = ['Brazil', 'Colombia', 'Panama', 'Costa Rica', 'Nicaragua', 'Honduras', 'Guatemala']
  await page.goto('/games/travle')
  for (const name of route) {
    await page.getByRole('combobox', { name: 'Guess an intermediate country' }).fill(name)
    await page.keyboard.press('Enter')
    await expect(page.getByRole('list', { name: 'Guesses' })).toContainText(name)
  }
  await expect(page.getByTestId('travle-result')).toBeVisible()
  await expect
    .poll(() => rows.find((r) => r.game === 'travle'))
    .toMatchObject({ score: 8, stats: { moves: ['BRA', 'COL', 'PAN', 'CRI', 'NIC', 'HND', 'GTM'], solved: true } })
})

test('MapTap scores 5 taps with the server floor and posts the weighted total', async ({ page }) => {
  const rows = await scoreMock(page)
  await serveEdition(page, 'maptap', '2026-11-29')
  await page.route('**/api/daily/maptap/floor?**', (route) => route.fulfill({ json: { floor: 0 } }))
  await page.goto('/games/maptap')
  await page.getByRole('button', { name: /Welcome to MapTap/ }).click()
  const map = page.locator('.anthro-map')
  const box = (await map.boundingBox())!
  for (let i = 0; i < 5; i++) {
    await map.click({ position: { x: box.width / 2 - 80 + i * 40, y: box.height / 2 } })
    await page.getByRole('button', { name: 'Confirm tap', exact: true }).click()
    await page.getByRole('button', { name: i < 4 ? 'Next location' : 'See result', exact: true }).click()
  }
  const total = Number((await page.getByTestId('maptap-result').innerText()).split('/')[0])
  await expect.poll(() => rows.find((r) => r.game === 'maptap')).toMatchObject({ score: total })
  expect(rows.find((r) => r.game === 'maptap')!.stats.moves).toHaveLength(5)
})

test('Daily Roll takes answers, rejects a miss, keeps its run on reload and posts when time runs out', async ({
  page,
}) => {
  const rows = await scoreMock(page)
  await page.clock.install()
  await serveEdition(page, 'daily-roll', '2026-11-29')
  const answer = async (text: string) => {
    await page.getByPlaceholder(/press Enter/).fill(text)
    await page.keyboard.press('Enter')
  }
  await page.goto('/games/daily-roll')
  await page.getByRole('button', { name: 'Start roll', exact: true }).click()
  await page.clock.fastForward(4700)
  await answer('Mountain')
  await answer('zzzz')
  await expect(page.getByText('Not on the list — try another.')).toBeVisible()
  await page.reload()
  await answer('Valley')
  await page.clock.fastForward('01:00')
  const score = Number((await page.getByTestId('daily-roll-result').innerText()).replace(/\D/g, ''))
  await expect.poll(() => rows.find((r) => r.game === 'daily-roll')?.score).toBe(score)
  expect(score).toBeGreaterThan(0)
  expect(rows.find((r) => r.game === 'daily-roll')!.stats.moves).toMatchObject([
    { guess: 'Mountain' },
    { guess: 'Valley' },
  ])
})

test('Perceptle plays Count, restores it, and posts all 5 errors after the last test', async ({ page }) => {
  const rows = await scoreMock(page)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await serveEdition(page, 'perceptle', '2026-11-29')
  await page.goto('/games/perceptle')
  await page.getByRole('button', { name: /^Begin / }).click()
  await page.getByPlaceholder('Dot count').fill('20')
  await page.getByRole('button', { name: 'Submit', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Next test', exact: true })).toBeVisible()
  const key = `perceptle:v1:2026-11-29:2026-11-29`
  const [count] = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)!), key)
  await page.evaluate(([k, c]) => localStorage.setItem(k as string, JSON.stringify([c, 40, 5, 30])), [key, count])
  await page.reload()
  await page.getByRole('button', { name: /^Begin / }).click()
  const box = (await page.locator('canvas').boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.up()
  expect(rows.find((r) => r.game === 'perceptle')).toBeUndefined()
  await page.getByRole('button', { name: 'See grade', exact: true }).click()
  const score = Number((await page.getByTestId('perceptle-result').innerText()).match(/\d+/)![0])
  await expect.poll(() => rows.find((r) => r.game === 'perceptle')?.score).toBe(score)
  const moves = rows.find((r) => r.game === 'perceptle')!.stats.moves as number[]
  expect(moves.slice(0, 4)).toEqual([count, 40, 5, 30])
  expect(moves).toHaveLength(5)
})

test('Poople rejects a word off the list, keeps the ladder on reload and posts its steps', async ({ page }) => {
  const rows = await scoreMock(page)
  await serveEdition(page, 'poople', '2026-11-29')
  const word = async (w: string) => {
    await page.keyboard.type(w)
    await page.keyboard.press('Enter')
  }
  await page.goto('/games/poople')
  await expect(page.getByTestId('poople-play')).toBeVisible()
  await word('qqqq')
  await expect(page.getByText('Not in word list')).toBeVisible()
  await word('purl')
  await word('pull')
  await page.reload()
  await expect(page.getByTestId('poople-play')).toContainText(/pull/i)
  for (const w of ['poll', 'pool', 'poop']) await word(w)
  await expect(page.getByTestId('poople-result')).toBeVisible()
  await expect
    .poll(() => rows.find((r) => r.game === 'poople'))
    .toMatchObject({ score: 5, stats: { moves: ['furl', 'purl', 'pull', 'poll', 'pool', 'poop'], solved: true } })
})

test('Wonderhops keeps input focus and replays shake on repeated rejections at 375px', async ({ page }) => {
  await scoreMock(page)
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/games/wonderhops?d=2026-12-13')
  await page.getByTestId('wonderhops-start-sky').click()

  const input = page.locator('input.wh-champ')
  await expect(input).toBeVisible()
  await input.focus()
  await page.evaluate(() => {
    const el = document.querySelector('input.wh-champ')
    const form = el?.closest('form')
    const win = window as unknown as { __origWhInput?: Element | null; __shakeStarts: number }
    win.__origWhInput = el
    win.__shakeStarts = 0
    form?.addEventListener('animationstart', (e) => {
      if (e.animationName === 'wh-input-shake') win.__shakeStarts += 1
    })
  })

  for (let attempt = 1; attempt <= 3; attempt++) {
    if (attempt > 1) await page.waitForTimeout(420)
    await input.fill(`zzqa-nope-${attempt}`)
    await input.press('Enter')

    await expect(page.getByRole('status')).toContainText(`zzqa-nope-${attempt}`)
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { __shakeStarts: number }).__shakeStarts))
      .toBe(attempt)
    const check = await page.evaluate(() => {
      const el = document.querySelector('input.wh-champ')
      return {
        sameNode: el === (window as unknown as { __origWhInput?: Element | null }).__origWhInput,
        focused: document.activeElement === el,
      }
    })
    expect(check.sameNode).toBe(true)
    expect(check.focused).toBe(true)
  }
})

test('Pyralinks opens recovered Dec 12 edition and shows 404 unavailable at 375px and 1280px', async ({ page }) => {
  await scoreMock(page)
  for (const viewport of [
    { width: 375, height: 812 },
    { width: 1280, height: 800 },
  ]) {
    await page.setViewportSize(viewport)

    // Missing date returns 404 and renders missing-edition card without the outage retry button
    const missingResponsePromise = page.waitForResponse(
      (res) =>
        new URL(res.url()).pathname === '/api/daily/pyralinks' &&
        new URL(res.url()).searchParams.get('d') === '2099-03-05',
    )
    await page.goto('/games/pyralinks?d=2099-03-05')
    const missingResponse = await missingResponsePromise
    expect(missingResponse.status()).toBe(404)
    await expect(page.getByTestId('daily-missing-edition')).toBeVisible()
    await expect(page.getByText(/not released yet/i)).toBeVisible()
    await expect(page.getByRole('button', { name: 'Try again', exact: true })).toHaveCount(0)
    await expect(page.getByRole('link', { name: "Go to today's puzzle" })).toBeVisible()

    // Simulate one transient 503 on the API, then recover on retry and open the Dec 12 board
    let failedOnce = false
    const routePattern = '**/api/daily/pyralinks?d=2026-12-12'
    await page.route(routePattern, async (route) => {
      if (!failedOnce) {
        failedOnce = true
        return route.fulfill({ status: 503, json: { error: 'Temporary 503' } })
      }
      return route.continue()
    })
    await page.goto('/games/pyralinks?d=2026-12-12')
    await expect(page.getByText('Temporary 503')).toBeVisible()
    await page.getByRole('button', { name: 'Try again', exact: true }).click()
    await expect(page.getByText('Guesses 0/4')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Guess', exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: /^Link between node 0 and 1:/ })).toBeVisible()
    await page.unroute(routePattern)
  }
})

test('Pyralinks keeps Enter on focused controls from guessing, supports keyboard/drag/touch swaps, and preserves pre-4649ab1a broken links through reload and repair', async ({
  browser,
}) => {
  for (const viewport of [
    { width: 375, height: 812, mobile: true },
    { width: 1280, height: 800, mobile: false },
  ]) {
    const context = await browser.newContext({
      viewport: { width: viewport.width, height: viewport.height },
      hasTouch: viewport.mobile,
      isMobile: viewport.mobile,
    })
    const page = await context.newPage()
    try {
      await scoreMock(page)
      await page.goto('/games/pyralinks?d=2026-12-12')

      const board = page.locator('[data-zoom]')
      const tileButtons = board.locator('div.relative > button:not([aria-label^="Link between"])')
      await expect(board).toHaveAttribute('data-zoom', '1.000')
      await expect(page.getByText('Guesses 0/4')).toBeVisible()
      await expect(page.getByText('Swaps 0')).toBeVisible()

      if (viewport.mobile) {
        const snapshotArrangement = async () =>
          tileButtons.evaluateAll((els) => els.map((el) => (el.textContent ?? '').trim()))
        const initialArrangement = await snapshotArrangement()

        // 1. Cancelling a touch before moving must not select the tile or commit a swap
        const box1 = (await tileButtons.nth(1).boundingBox())!
        await tileButtons.nth(1).dispatchEvent('pointerdown', {
          bubbles: true,
          pointerId: 41,
          pointerType: 'touch',
          clientX: box1.x + box1.width / 2,
          clientY: box1.y + box1.height / 2,
        })
        await tileButtons.nth(1).dispatchEvent('pointercancel', {
          bubbles: true,
          pointerId: 41,
          pointerType: 'touch',
          clientX: box1.x + box1.width / 2,
          clientY: box1.y + box1.height / 2,
        })
        await expect(tileButtons.nth(1)).toHaveAttribute('aria-pressed', 'false')
        await expect(page.getByText('Swaps 0')).toBeVisible()
        await expect(page.getByText('Guesses 0/4')).toBeVisible()
        expect(await snapshotArrangement()).toEqual(initialArrangement)

        // 2. Cancelling a drag over another tile preserves arrangement, selection, and counters
        const box2 = (await tileButtons.nth(2).boundingBox())!
        await tileButtons.nth(1).dispatchEvent('pointerdown', {
          bubbles: true,
          pointerId: 42,
          pointerType: 'touch',
          clientX: box1.x + box1.width / 2,
          clientY: box1.y + box1.height / 2,
        })
        await page.evaluate(
          ({ x, y }) => {
            window.dispatchEvent(
              new PointerEvent('pointermove', {
                bubbles: true,
                pointerId: 42,
                pointerType: 'touch',
                clientX: x,
                clientY: y,
              }),
            )
            window.dispatchEvent(
              new PointerEvent('pointercancel', {
                bubbles: true,
                pointerId: 42,
                pointerType: 'touch',
                clientX: x,
                clientY: y,
              }),
            )
          },
          { x: box2.x + box2.width / 2, y: box2.y + box2.height / 2 },
        )
        await expect(tileButtons.nth(1)).toHaveAttribute('aria-pressed', 'false')
        await expect(tileButtons.nth(2)).toHaveAttribute('aria-pressed', 'false')
        await expect(page.getByText('Swaps 0')).toBeVisible()
        await expect(page.getByText('Guesses 0/4')).toBeVisible()
        expect(await snapshotArrangement()).toEqual(initialArrangement)

        // 3. Cancelling a drag while another tile is selected preserves that selection, then next tap + completed drag each work once
        await tileButtons.nth(1).tap()
        await expect(tileButtons.nth(1)).toHaveAttribute('aria-pressed', 'true')
        const box3 = (await tileButtons.nth(3).boundingBox())!
        await tileButtons.nth(2).dispatchEvent('pointerdown', {
          bubbles: true,
          pointerId: 43,
          pointerType: 'touch',
          clientX: box2.x + box2.width / 2,
          clientY: box2.y + box2.height / 2,
        })
        await page.evaluate(
          ({ x, y }) => {
            window.dispatchEvent(
              new PointerEvent('pointermove', {
                bubbles: true,
                pointerId: 43,
                pointerType: 'touch',
                clientX: x,
                clientY: y,
              }),
            )
            window.dispatchEvent(
              new PointerEvent('pointercancel', {
                bubbles: true,
                pointerId: 43,
                pointerType: 'touch',
                clientX: x,
                clientY: y,
              }),
            )
          },
          { x: box3.x + box3.width / 2, y: box3.y + box3.height / 2 },
        )
        await expect(tileButtons.nth(1)).toHaveAttribute('aria-pressed', 'true')
        await expect(page.getByText('Swaps 0')).toBeVisible()
        expect(await snapshotArrangement()).toEqual(initialArrangement)

        // Next tap completes exactly 1 swap with the preserved selection
        await tileButtons.nth(2).tap()
        await expect(page.getByText('Swaps 1')).toBeVisible()
        await expect(tileButtons.nth(1)).toHaveAttribute('aria-pressed', 'false')
        expect(await tileButtons.nth(1).innerText()).toBe(initialArrangement[2])
        expect(await tileButtons.nth(2).innerText()).toBe(initialArrangement[1])

        // Undo back to 0 swaps so the rest of the test assertions stay identical
        await page.getByRole('button', { name: 'Undo', exact: true }).click()
        await expect(page.getByText('Swaps 0')).toBeVisible()
        expect(await snapshotArrangement()).toEqual(initialArrangement)
      }

      // Space on 2 focused tiles selects and swaps them without spending a guess
      const beforeSpace1 = await tileButtons.nth(1).innerText()
      const beforeSpace2 = await tileButtons.nth(2).innerText()
      await tileButtons.nth(1).focus()
      await page.keyboard.press('Space')
      await expect(tileButtons.nth(1)).toHaveAttribute('aria-pressed', 'true')
      await tileButtons.nth(2).focus()
      await page.keyboard.press('Space')
      await expect(page.getByText('Swaps 1')).toBeVisible()
      await expect(page.getByText('Guesses 0/4')).toBeVisible()
      expect(await tileButtons.nth(1).innerText()).toBe(beforeSpace2)
      expect(await tileButtons.nth(2).innerText()).toBe(beforeSpace1)

      // Enter on 2 focused tiles selects and swaps them without spending a guess
      await tileButtons.nth(3).focus()
      await page.keyboard.press('Enter')
      await expect(tileButtons.nth(3)).toHaveAttribute('aria-pressed', 'true')
      await expect(page.getByText('Guesses 0/4')).toBeVisible()
      await tileButtons.nth(4).focus()
      await page.keyboard.press('Enter')
      await expect(page.getByText('Swaps 2')).toBeVisible()
      await expect(page.getByText('Guesses 0/4')).toBeVisible()

      // Mouse drag at 1280px or touch drag + tap at 375px swaps tiles cleanly
      const box5 = (await tileButtons.nth(5).boundingBox())!
      const box6 = (await tileButtons.nth(6).boundingBox())!
      const beforeDrag5 = await tileButtons.nth(5).innerText()
      const beforeDrag6 = await tileButtons.nth(6).innerText()
      await page.mouse.move(box5.x + box5.width / 2, box5.y + box5.height / 2)
      await page.mouse.down()
      await page.mouse.move(box6.x + box6.width / 2, box6.y + box6.height / 2, { steps: 8 })
      await page.mouse.up()
      await expect(page.getByText('Swaps 3')).toBeVisible()
      expect(await tileButtons.nth(5).innerText()).toBe(beforeDrag6)
      expect(await tileButtons.nth(6).innerText()).toBe(beforeDrag5)

      if (viewport.mobile) {
        const beforeTap7 = await tileButtons.nth(7).innerText()
        const beforeTap8 = await tileButtons.nth(8).innerText()
        await tileButtons.nth(7).tap()
        await expect(tileButtons.nth(7)).toHaveAttribute('aria-pressed', 'true')
        await tileButtons.nth(8).tap()
        await expect(page.getByText('Swaps 4')).toBeVisible()
        expect(await tileButtons.nth(7).innerText()).toBe(beforeTap8)
        expect(await tileButtons.nth(8).innerText()).toBe(beforeTap7)
      }

      // Enter and Space on Zoom controls adjust zoom without spending a guess
      const zoomIn = page.getByRole('button', { name: 'Zoom in', exact: true })
      await zoomIn.focus()
      await zoomIn.press('Enter')
      await expect(board).toHaveAttribute('data-zoom', '1.200')
      await expect(page.getByText('Guesses 0/4')).toBeVisible()

      await zoomIn.press('Space')
      await expect(board).toHaveAttribute('data-zoom', '1.400')
      await expect(page.getByText('Guesses 0/4')).toBeVisible()

      const zoomOut = page.getByRole('button', { name: 'Zoom out', exact: true })
      await zoomOut.focus()
      await zoomOut.press('Enter')
      await expect(board).toHaveAttribute('data-zoom', '1.200')
      await expect(page.getByText('Guesses 0/4')).toBeVisible()

      const resetZoom = page.getByRole('button', { name: 'Reset zoom', exact: true })
      await resetZoom.focus()
      await resetZoom.press('Space')
      await expect(board).toHaveAttribute('data-zoom', '1.000')
      await expect(page.getByText('Guesses 0/4')).toBeVisible()

      // Enter and Space on a link button mark/unmark it orange without spending a guess
      const linkBtn = page.getByRole('button', { name: /^Link between node 0 and 1:/ })
      await linkBtn.focus()
      await linkBtn.press('Enter')
      await expect(linkBtn).toHaveAttribute('aria-pressed', 'true')
      await linkBtn.press('Space')
      await expect(linkBtn).toHaveAttribute('aria-pressed', 'false')
      await linkBtn.press('Enter')
      await expect(linkBtn).toHaveAttribute('aria-pressed', 'true')
      await expect(page.getByText('Guesses 0/4')).toBeVisible()

      // Undo works via keyboard focus
      const undoBtn = page.getByRole('button', { name: 'Undo', exact: true })
      await undoBtn.focus()
      await undoBtn.press('Enter')
      await expect(page.getByText(viewport.mobile ? 'Swaps 3' : 'Swaps 2')).toBeVisible()
      await expect(page.getByText('Guesses 0/4')).toBeVisible()

      // Enter on Guess spends exactly one deliberate guess
      const guessBtn = page.getByRole('button', { name: 'Guess', exact: true })
      await guessBtn.focus()
      await guessBtn.press('Enter')
      await expect(page.getByText('Guesses 1/4')).toBeVisible()

      // Unfocused Enter also submits exactly one guess
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
      await page.keyboard.press('Enter')
      await expect(page.getByText('Guesses 2/4')).toBeVisible()

      if (viewport.width === 1280) {
        // Pre-4649ab1a save with 2-part wordEdges keys still restores its current broken-link markers after reload
        const pre4649ab1aRaw = await page.evaluate(() => {
          const raw = localStorage.getItem('pyralinks:v1:2026-12-12:2026-12-12')
          const saved = JSON.parse(raw!) as {
            rejectedPairings?: { wordEdges: string[]; mathExprs: string[] }
            broken?: number[]
          }
          if (saved.rejectedPairings) {
            saved.rejectedPairings.wordEdges = saved.rejectedPairings.wordEdges.map((k) =>
              k.split(':').slice(1).join(':'),
            )
          }
          localStorage.setItem('pyralinks:v1:2026-12-12:2026-12-12', JSON.stringify(saved))
          return saved.broken ?? []
        })
        expect(pre4649ab1aRaw.length).toBeGreaterThan(1)

        await page.reload()
        await expect(page.getByText('Guesses 2/4')).toBeVisible()
        for (const edge of pre4649ab1aRaw.slice(0, 3)) {
          const p = Math.floor((edge - 1) / 2)
          await expect(page.getByRole('button', { name: `Link between node ${p} and ${edge}: broken` })).toBeVisible()
        }

        // Repairing a broken edge by swapping two broken leaf/tile slots clears its broken marker
        const firstBroken = pre4649ab1aRaw.find((e) => e >= 7) ?? pre4649ab1aRaw[0]!
        const secondBroken = pre4649ab1aRaw.find((e) => e !== firstBroken && e >= 7) ?? pre4649ab1aRaw[1]!
        const firstParent = Math.floor((firstBroken - 1) / 2)
        await tileButtons.nth(firstBroken).click()
        await tileButtons.nth(secondBroken).click()
        await expect(
          page.getByRole('button', { name: `Link between node ${firstParent} and ${firstBroken}: unmarked` }),
        ).toBeVisible()
      }
    } finally {
      await context.close()
    }
  }
})

test('Wonderhops enforces deadline across suspension and late submit, resumes on reload, posts once on rapid finish, and copies share', async ({
  browser,
}) => {
  for (const viewport of [
    { width: 375, height: 812 },
    { width: 1280, height: 800 },
  ]) {
    const context = await browser.newContext({
      viewport,
      permissions: ['clipboard-read', 'clipboard-write'],
    })
    const page = await context.newPage()
    try {
      await scoreMock(page)
      const rawResultPosts: Array<{ game?: string; score?: number }> = []
      page.on('request', (req) => {
        if (req.method() === 'POST' && new URL(req.url()).pathname === '/api/results') {
          try {
            rawResultPosts.push(req.postDataJSON() as { game?: string; score?: number })
          } catch {}
        }
      })

      const puzzleRes = await page.request.get('/api/daily/wonderhops?d=2026-12-13')
      expect(puzzleRes.ok()).toBe(true)
      const puzzlePayload = (await puzzleRes.json()) as {
        day: string
        sourceDate: string
        puzzle: {
          prompts: {
            sky: Array<{ entries: Array<{ label: string; popularity: number }> }>
            abyss: Array<{ entries: Array<{ label: string; popularity: number }> }>
          }
        }
      }
      await page.route('**/api/daily/wonderhops?d=2026-12-13', (route) => route.fulfill({ json: puzzlePayload }))
      const skyAnswers = puzzlePayload.puzzle.prompts.sky.map(
        (p) => p.entries.reduce((best, entry) => (entry.popularity > best.popularity ? entry : best)).label,
      )
      const abyssAnswers = puzzlePayload.puzzle.prompts.abyss.map(
        (p) => p.entries.reduce((best, entry) => (entry.popularity < best.popularity ? entry : best)).label,
      )

      await page.clock.install()
      await page.goto('/games/wonderhops?d=2026-12-13')
      await page.getByTestId('wonderhops-start-sky').click()
      await expect(page.getByText('Sky · Hop 1/7')).toBeVisible()

      // 1. Tab suspension past the 30s deadline triggers exactly one timeout reveal and survives reload
      await page.clock.fastForward(35_000)
      await expect(page.getByText("Time's up.")).toBeVisible()
      await expect(page.getByRole('button', { name: 'Next question', exact: true })).toBeVisible()
      await expect(page.getByText('0 pts')).toBeVisible()

      await page.reload()
      await expect(page.getByText('Sky · Hop 1/7')).toBeVisible()
      await expect(page.getByText("Time's up.")).toBeVisible()
      await expect(page.getByRole('button', { name: 'Next question', exact: true })).toBeVisible()

      // Reset local Sky progress so we can verify a complete 700/700 Sky run with 1 intercepted result
      await page.evaluate(() => {
        for (const key of Object.keys(localStorage)) {
          if (key.startsWith('wonderhops:')) localStorage.removeItem(key)
        }
      })
      await page.reload()
      await page.getByTestId('wonderhops-start-sky').click()
      await expect(page.getByText('Sky · Hop 1/7')).toBeVisible()

      // 2. Hop 1 answered with #1 answer (100 pts), then Hop 2 ticks down, reloads mid-hop and on reveal
      await page.locator('input.wh-champ').fill(skyAnswers[0]!)
      await page.getByRole('button', { name: 'Hop', exact: true }).click()
      await expect(page.getByText('100 pts')).toBeVisible()
      await page.getByRole('button', { name: 'Next question', exact: true }).click()

      await expect(page.getByText('Sky · Hop 2/7')).toBeVisible()
      await page.clock.fastForward(2_500)
      const timerEl = page.getByRole('timer')
      await expect
        .poll(async () => Number((await timerEl.getAttribute('aria-label'))?.match(/\d+/)?.[0] ?? 30))
        .toBeLessThanOrEqual(28)
      const leftBeforeReload = Number((await timerEl.getAttribute('aria-label'))?.match(/\d+/)?.[0] ?? 30)

      await page.reload()
      await expect(page.getByText('Sky · Hop 2/7')).toBeVisible()
      await expect(page.locator('input.wh-champ')).toBeVisible()
      const leftAfterReload = Number(
        (await page.getByRole('timer').getAttribute('aria-label'))?.match(/\d+/)?.[0] ?? 30,
      )
      expect(leftAfterReload).toBeLessThanOrEqual(leftBeforeReload)
      expect(leftAfterReload).toBeGreaterThan(0)

      await page.locator('input.wh-champ').fill(skyAnswers[1]!)
      await page.getByRole('button', { name: 'Hop', exact: true }).click()
      await expect(page.getByRole('button', { name: 'Next question', exact: true })).toBeVisible()
      await expect(page.getByText('200 pts')).toBeVisible()

      await page.reload()
      await expect(page.getByText('Sky · Hop 2/7')).toBeVisible()
      await expect(page.getByRole('button', { name: 'Next question', exact: true })).toBeVisible()
      await expect(page.getByText('200 pts')).toBeVisible()

      // 3. Finish Sky Hops 3..7 with best answers (700/700) and rapidly activate "See score" twice before re-render
      for (let idx = 2; idx < 7; idx += 1) {
        await page.getByRole('button', { name: 'Next question', exact: true }).click()
        await expect(page.getByText(`Sky · Hop ${idx + 1}/7`)).toBeVisible()
        await page.locator('input.wh-champ').fill(skyAnswers[idx]!)
        await page.getByRole('button', { name: 'Hop', exact: true }).click()
        if (idx === 6) {
          const seeScore = page.getByRole('button', { name: 'See score', exact: true })
          await expect(seeScore).toBeVisible()
          await seeScore.evaluate((el) => {
            ;(el as HTMLButtonElement).click()
            ;(el as HTMLButtonElement).click()
          })
        }
      }

      await expect(page.getByText(/700\s*\/\s*700/)).toBeVisible()
      await expect.poll(() => rawResultPosts.filter((r) => r.game === 'wonderhops').length).toBe(1)
      expect(rawResultPosts.find((r) => r.game === 'wonderhops')?.score).toBe(700)

      // 4. Share action copies the expected 700/700 result text, and shows manual fallback without false Copied! when denied or absent
      await page.getByRole('button', { name: /Share result/i }).click()
      await expect(page.getByRole('button', { name: 'Copied!' })).toBeVisible()
      const shared = await page.evaluate(() => navigator.clipboard.readText())
      expect(shared).toContain('Wonderhop #70 · ☁️ Sky 700/700')
      expect(shared).toContain('⭐⭐⭐⭐⭐⭐⭐')
      expect(shared).toContain('https://sfjc.dev/games/wonderhops?d=2026-12-13')

      await page.evaluate(() => {
        navigator.clipboard.writeText = () => Promise.reject(new DOMException('Denied', 'NotAllowedError'))
      })
      const shareResultBtn = page.getByRole('button', { name: /Share result|Copied!|Copy failed/i })
      await shareResultBtn.click()
      await expect(shareResultBtn).toHaveText(/Copy failed/)
      await expect(page.getByRole('button', { name: 'Copied!' })).toHaveCount(0)
      const finishedFallback = page.getByTestId('wonderhops-share-fallback')
      await expect(finishedFallback).toBeVisible()
      await expect(finishedFallback).toContainText('Wonderhop #70 · ☁️ Sky 700/700')

      await page.evaluate(() => {
        Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true })
      })
      await shareResultBtn.click()
      await expect(shareResultBtn).toHaveText(/Copy failed/)
      await expect(page.getByRole('button', { name: 'Copied!' })).toHaveCount(0)
      await expect(finishedFallback).toBeVisible()

      // Reloading after completion stays completed with still one raw result POST and tests menu mode & day shares
      await page.reload()
      await expect(page.getByTestId('wonderhops-done-sky')).toBeVisible()
      expect(rawResultPosts.filter((r) => r.game === 'wonderhops').length).toBe(1)

      const shareSkyMenuBtn = page.getByRole('button', { name: 'Share Sky', exact: true })
      await shareSkyMenuBtn.click()
      await expect(shareSkyMenuBtn).toHaveAttribute('data-copy-status', 'copied')
      expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('Wonderhop #70 · ☁️ Sky 700/700')

      const shareDayBtn = page.getByTestId('wonderhops-share-day-btn')
      await shareDayBtn.click()
      await expect(shareDayBtn).toHaveText(/Copied my day!/)
      expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('Wonderhop #70 · 700/2800')

      await page.evaluate(() => {
        navigator.clipboard.writeText = () => Promise.reject(new DOMException('Denied', 'NotAllowedError'))
      })
      await shareSkyMenuBtn.click()
      await expect(shareSkyMenuBtn).toHaveAttribute('data-copy-status', 'failed')
      const menuFallback = page.getByTestId('wonderhops-share-fallback')
      await expect(menuFallback).toBeVisible()
      await expect(menuFallback).toContainText('Wonderhop #70 · ☁️ Sky 700/700')

      await page.evaluate(() => {
        Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true })
      })
      await shareDayBtn.click()
      await expect(shareDayBtn).toHaveText(/Copy failed/)
      await expect(page.getByRole('button', { name: /Copied my day!/i })).toHaveCount(0)
      await expect(menuFallback).toBeVisible()
      await expect(menuFallback).toContainText('Wonderhop #70 · 700/2800')

      // 5. Abyss gives 40s per hop, resumes across reload instead of returning to menu, and enforces deadline on late submit and suspension
      await page.getByTestId('wonderhops-start-abyss').click()
      await expect(page.getByText('Abyss · Hop 1/7')).toBeVisible()
      await expect(page.getByRole('timer')).toHaveAttribute('aria-label', '40 seconds left')
      await page.clock.fastForward(2_500)
      await page.reload()
      await expect(page.getByText('Abyss · Hop 1/7')).toBeVisible()
      await expect(page.locator('input.wh-champ')).toBeVisible()
      const abyssLeft = Number((await page.getByRole('timer').getAttribute('aria-label'))?.match(/\d+/)?.[0] ?? 40)
      expect(abyssLeft).toBeLessThanOrEqual(38)
      expect(abyssLeft).toBeGreaterThan(0)

      // Late submission after deadline passed (before timer tick) produces timeout reveal, not points
      const nowMs = await page.evaluate(() => Date.now())
      await page.clock.pauseAt(nowMs + 50)
      await page.clock.setSystemTime(nowMs + 45_000)
      await page.locator('input.wh-champ').fill(abyssAnswers[0]!)
      await page.getByRole('button', { name: 'Hop', exact: true }).click()
      await expect(page.getByText("Time's up.")).toBeVisible()
      await expect(page.getByText('0 pts')).toBeVisible()
      await page.clock.resume()

      await page.getByRole('button', { name: 'Next question', exact: true }).click()
      await expect(page.getByText('Abyss · Hop 2/7')).toBeVisible()
      await page.clock.fastForward(45_000)
      await expect(page.getByText("Time's up.")).toBeVisible()
      await expect(page.getByRole('button', { name: 'Next question', exact: true })).toBeVisible()
    } finally {
      await context.close()
    }
  }
})

test('Wonderhops opens recovered Dec 19 and Dec 20 editions with 4 directions and keeps missing dates unavailable at 375px and 1280px', async ({
  page,
}) => {
  const rows = await scoreMock(page, false)
  await page.addInitScript(() =>
    localStorage.setItem('sfjc_player', JSON.stringify({ name: 'zzqa-test', group: 'daily-e2e' })),
  )
  for (const viewport of [
    { width: 375, height: 812 },
    { width: 1280, height: 800 },
  ]) {
    rows.length = 0
    await page.setViewportSize(viewport)

    // Missing date returns 404 without the outage retry button and shelf lists Wonderhop linking to /games/wonderhops
    const missingResponsePromise = page.waitForResponse(
      (res) =>
        new URL(res.url()).pathname === '/api/daily/wonderhops' &&
        new URL(res.url()).searchParams.get('d') === '2099-03-05',
    )
    await page.goto('/games/wonderhops?d=2099-03-05')
    const missingResponse = await missingResponsePromise
    expect(missingResponse.status()).toBe(404)
    await expect(page.getByTestId('daily-missing-edition')).toBeVisible()
    await expect(page.getByText(/not released yet/i)).toBeVisible()
    await expect(page.getByRole('button', { name: 'Try again', exact: true })).toHaveCount(0)
    await expect(page.getByRole('link', { name: "Go to today's puzzle" })).toBeVisible()
    await expect(page.locator('h1')).toHaveText('Wonderhop')
    await expect(page).toHaveTitle(/Wonderhop\b/)
    const missingTitleFont = await page.locator('h1').evaluate((el) => getComputedStyle(el).fontFamily)
    expect(missingTitleFont).toContain('Pixelify Sans')
    await page.getByRole('button', { name: /^Beta\b/ }).click()
    const betaDialog = page.getByRole('dialog', { name: /Beta games/i })
    await expect(betaDialog).toBeVisible()
    await expect(betaDialog.locator('a[href="/games/wonderhops"]')).toContainText(/^Wonderhop$/)
    await betaDialog.getByRole('button', { name: 'Close', exact: true }).click()

    for (const day of ['2026-12-19', '2026-12-20'] as const) {
      // Simulate one transient 503 on the API, then recover on retry and show all 4 daily directions
      let failedOnce = false
      const routePattern = `**/api/daily/wonderhops?d=${day}`
      let editionPrompts: { sky: WonderhopsPrompt[] } | null = null
      await page.route(routePattern, async (route) => {
        if (!failedOnce) {
          failedOnce = true
          return route.fulfill({ status: 503, json: { error: 'Temporary 503' } })
        }
        const response = await route.fetch()
        const body = (await response.json()) as { puzzle?: { prompts?: { sky: WonderhopsPrompt[] } } }
        editionPrompts = body.puzzle?.prompts ?? null
        return route.fulfill({ response, body: JSON.stringify(body) })
      })
      await page.goto(`/games/wonderhops?d=${day}`)
      await expect(page.getByText('Temporary 503')).toBeVisible()
      await page.getByRole('button', { name: 'Try again', exact: true }).click()
      await expect(page.getByTestId('wonderhops-start-sky')).toBeVisible()
      await expect(page.getByTestId('wonderhops-coverage-note')).toBeVisible()
      await expect(page.getByTestId('wonderhops-coverage-note')).toContainText(/archived answers and aliases/i)
      await expect(page.locator('h1')).toHaveText('Wonderhop')
      await expect(page).toHaveTitle(/Wonderhop\b/)
      const titleFont = await page.locator('h1').evaluate((el) => getComputedStyle(el).fontFamily)
      expect(titleFont).toContain('Pixelify Sans')
      const bodyFont = await page
        .locator('[data-game-theme="wonderhops"]')
        .evaluate((el) => getComputedStyle(el).fontFamily)
      expect(bodyFont).toContain('IBM Plex Mono')
      const stageBox = await page.locator('.wh-menu-stage').boundingBox()
      expect(stageBox).not.toBeNull()
      expect(stageBox!.width).toBeGreaterThanOrEqual(viewport.width - 1)
      const stageBorder = await page.locator('.wh-menu-stage').evaluate((el) => getComputedStyle(el).borderTopWidth)
      expect(stageBorder).toBe('0px')
      const heroTitle = page.getByTestId('wonderhops-hero-title')
      await expect(heroTitle).toBeVisible()
      const heroBox = await heroTitle.boundingBox()
      const subtitleBox = await page.getByTestId('wonderhops-hero-subtitle').boundingBox()
      const balloonBox = await page.getByTestId('wonderhops-menu-balloon').boundingBox()
      expect(heroBox).not.toBeNull()
      expect(subtitleBox).not.toBeNull()
      expect(balloonBox).not.toBeNull()
      expect(balloonBox!.y).toBeGreaterThanOrEqual(subtitleBox!.y + subtitleBox!.height + 4)
      const heroFontSize = await heroTitle.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))
      const sectionFontSize = await page
        .locator('.wh-menu-stage h2')
        .evaluate((el) => parseFloat(getComputedStyle(el).fontSize))
      expect(heroFontSize).toBeGreaterThan(sectionFontSize)

      for (const mode of ['sky', 'abyss', 'past', 'future'] as const) {
        const btn = page.getByTestId(`wonderhops-start-${mode}`)
        await expect(btn).toBeVisible()
        const box = await btn.boundingBox()
        expect(box).not.toBeNull()
        expect(box!.width).toBeGreaterThan(80)
        expect(box!.height).toBeGreaterThan(80)
        expect(box!.x).toBeGreaterThanOrEqual(0)
        expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width)
        expect(box!.y).toBeGreaterThanOrEqual(0)
        expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height)
        if (viewport.width === 375 && (mode === 'sky' || mode === 'abyss')) {
          expect(box!.y).toBeGreaterThan(420)
        }
      }
      const shareDayBox = await page.getByTestId('wonderhops-share-day-btn').boundingBox()
      expect(shareDayBox).not.toBeNull()
      expect(shareDayBox!.y).toBeGreaterThanOrEqual(0)
      expect(shareDayBox!.y + shareDayBox!.height).toBeLessThanOrEqual(viewport.height)
      const stageMetrics = await page.evaluate(() => ({
        innerHeight: window.innerHeight,
        scrollHeight: document.documentElement.scrollHeight,
      }))
      expect(stageMetrics.scrollHeight).toBeLessThanOrEqual(stageMetrics.innerHeight)

      if (viewport.width === 375) {
        await page.setViewportSize({ width: 375, height: 667 })
        const shortShareDayBox = await page.getByTestId('wonderhops-share-day-btn').boundingBox()
        expect(shortShareDayBox).not.toBeNull()
        expect(shortShareDayBox!.y + shortShareDayBox!.height).toBeLessThanOrEqual(667)
        await page.setViewportSize(viewport)
      }

      await page.getByTestId('wonderhops-start-sky').click()
      await expect(page.getByText('Sky · Hop 1/7')).toBeVisible()
      if (day === '2026-12-20') {
        expect(editionPrompts).not.toBeNull()
        const skyPrompts = editionPrompts!.sky
        const input = page.locator('input.wh-champ')
        const timerBefore = Number((await page.getByRole('timer').getAttribute('aria-label'))?.match(/\d+/)?.[0] ?? 30)
        await input.fill('qwerty')
        await input.press('Enter')
        await expect(page.getByRole('status')).toContainText(/real try/i)
        await expect(page.getByTestId('wonderhops-rejection-coverage')).toHaveCount(0)
        expect(await input.evaluate((el) => document.activeElement === el)).toBe(true)

        await input.fill('zzqa-invented-sky')
        await input.press('Enter')
        await expect(page.getByRole('status')).toContainText('zzqa-invented-sky')
        await expect(page.getByTestId('wonderhops-rejection-coverage')).toBeVisible()
        await expect(page.getByText('Sky · Hop 1/7')).toBeVisible()
        expect(await input.evaluate((el) => document.activeElement === el)).toBe(true)
        await expect
          .poll(async () => Number((await page.getByRole('timer').getAttribute('aria-label'))?.match(/\d+/)?.[0] ?? 30))
          .toBeLessThan(timerBefore)

        // Verified plural variant ('kites' -> 'Kite') or archived alias ('nuages' -> 'Cloud') scores cleanly and matches server replay
        const beforeCount = rows.length
        await input.fill('nuages')
        await page.getByRole('button', { name: 'Hop', exact: true }).click()
        await expect(page.getByTestId('wonderhops-journey-boost')).toContainText('+100')
        await expect(page.getByText('+100', { exact: true })).toBeVisible()
        await expect(page.getByText('100 pts')).toBeVisible()

        for (let idx = 1; idx < skyPrompts.length; idx += 1) {
          await page.getByRole('button', { name: 'Next question', exact: true }).click()
          await expect(page.getByText(`Sky · Hop ${idx + 1}/7`)).toBeVisible()
          const topLabel = skyPrompts[idx]!.entries.reduce((best, entry) =>
            entry.popularity > best.popularity ? entry : best,
          ).label
          await page.locator('input.wh-champ').fill(topLabel)
          await page.getByRole('button', { name: 'Hop', exact: true }).click()
        }
        await page.getByRole('button', { name: 'See score', exact: true }).click()
        await expect.poll(() => rows.length).toBe(beforeCount + 1)
        const posted = rows[rows.length - 1]!
        const postedMoves = (posted.stats as { moves?: { mode: 'sky'; answers: string[] } }).moves!
        const replayed = replayWonderhops('sky', postedMoves.answers, skyPrompts)
        expect(posted.score).toBe(replayed.score)
        expect(posted.score).toBe(700)

        const firstRow = page.getByTestId('wonderhops-result-row-0')
        await expect(firstRow).toHaveAttribute('aria-expanded', 'false')
        const rowBox = await firstRow.boundingBox()
        expect(rowBox).not.toBeNull()
        expect(rowBox!.height).toBeGreaterThanOrEqual(44)
        await firstRow.focus()
        await firstRow.press('Enter')
        await expect(firstRow).toHaveAttribute('aria-expanded', 'true')
        await firstRow.press('Space')
        await expect(firstRow).toHaveAttribute('aria-expanded', 'false')
        await firstRow.click()
        await expect(firstRow).toHaveAttribute('aria-expanded', 'true')
      }
      await page.evaluate(() => {
        for (const key of Object.keys(localStorage)) {
          if (key.startsWith('wonderhops:') || key.startsWith('sfjc_')) localStorage.removeItem(key)
        }
        localStorage.setItem('sfjc_player', JSON.stringify({ name: 'zzqa-test', group: 'daily-e2e' }))
      })
      await page.unroute(routePattern)
    }
  }
})

test('Pyralinks shares canonical solved and failed images with text fallback and time-and-swaps toggle at 375px and 1280px', async ({
  browser,
}) => {
  const solveSwaps: [number, number][] = []
  const arr = seededShuffleIndices('2026-12-12')
  for (let i = 1; i < 15; i += 1) {
    if (arr[i] !== i) {
      const j = arr.indexOf(i)
      solveSwaps.push([i, j])
      ;[arr[i], arr[j]] = [arr[j]!, arr[i]!]
    }
  }

  let forbiddenPatterns: RegExp[] = []

  for (const viewport of [
    { width: 1280, height: 800, mobile: false },
    { width: 375, height: 812, mobile: true },
  ]) {
    const context = await browser.newContext({
      viewport: { width: viewport.width, height: viewport.height },
      hasTouch: viewport.mobile,
      isMobile: viewport.mobile,
      permissions: ['clipboard-read', 'clipboard-write'],
    })
    const page = await context.newPage()
    try {
      await scoreMock(page)
      if (forbiddenPatterns.length === 0) {
        const puzzleRes = await page.request.get('/api/daily/pyralinks?d=2026-12-12')
        expect(puzzleRes.ok()).toBe(true)
        const puzzlePayload = (await puzzleRes.json()) as {
          puzzle: { nodes: Array<{ text: string; clue?: string }> }
        }
        forbiddenPatterns = puzzlePayload.puzzle.nodes
          .flatMap((n) => [n.text, n.clue ?? ''])
          .map((t) => t.trim())
          .filter((t) => t.length >= 3)
          .map((t) => new RegExp(`\\b${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i'))
      }

      if (viewport.mobile) {
        await page.addInitScript(() => {
          const win = window as unknown as {
            __nativeShares?: Array<{
              title?: string
              text?: string
              fileNames: string[]
              fileTypes: string[]
              userActivationActive: boolean
            }>
          }
          win.__nativeShares = []
          Object.defineProperty(navigator, 'canShare', {
            configurable: true,
            value: (data?: ShareData) => Boolean(data?.files?.length),
          })
          Object.defineProperty(navigator, 'share', {
            configurable: true,
            value: async (data: ShareData) => {
              win.__nativeShares!.push({
                ...(data.title !== undefined ? { title: data.title } : {}),
                ...(data.text !== undefined ? { text: data.text } : {}),
                fileNames: (data.files ?? []).map((f) => f.name),
                fileTypes: (data.files ?? []).map((f) => f.type),
                userActivationActive: Boolean(navigator.userActivation?.isActive),
              })
            },
          })
        })
      }

      // 1. Solved run
      await page.goto('/games/pyralinks?d=2026-12-12')
      if (viewport.mobile) {
        expect(await page.evaluate(() => window.matchMedia('(pointer: coarse)').matches)).toBe(true)
      }
      await expect(page.getByRole('button', { name: 'Guess', exact: true })).toBeVisible()
      const boardViewport = page.locator('[data-zoom]')
      const tileButtons = boardViewport.locator('div.relative > button:not([aria-label^="Link between"])')
      for (const [a, b] of solveSwaps) {
        await tileButtons.nth(a).click()
        await tileButtons.nth(b).click()
      }
      await page.getByRole('button', { name: 'Guess', exact: true }).click()

      const summary = page.getByTestId('pyralinks-share-summary')
      await expect(summary).toBeVisible()
      await expect(summary).toContainText('Pyraphemes - Sat, 12/12/2026 ✅')
      await expect(page.getByTestId('pyralinks-share-metrics')).toContainText('🎯 1 🔀')
      await expect(page.getByTestId('pyralinks-share-metrics')).toContainText('🕓')
      await expect(summary.locator('[data-share-state="first"]')).toHaveCount(14)
      await expect(summary.locator('[data-share-state="root"]')).toHaveCount(1)

      const firstSquareColor = await summary
        .locator('[data-share-state="first"]')
        .first()
        .evaluate((el) => getComputedStyle(el).backgroundColor)
      expect(firstSquareColor).toBe('rgb(124, 58, 237)')
      const summaryText = await summary.innerText()
      for (const re of forbiddenPatterns) {
        expect(summaryText).not.toMatch(re)
      }

      const shareBtn = page.getByTestId('pyralinks-share-btn')
      const copyImageBtn = page.getByTestId('pyralinks-copy-image-btn')
      await shareBtn.click()
      if (viewport.mobile) {
        await expect(shareBtn).toHaveText('Shared!')
        const shared = await page.evaluate(
          () =>
            (
              window as unknown as {
                __nativeShares: Array<{
                  text?: string
                  fileNames: string[]
                  fileTypes: string[]
                  userActivationActive: boolean
                }>
              }
            ).__nativeShares,
        )
        expect(shared).toHaveLength(1)
        expect(shared[0]!.userActivationActive).toBe(true)
        expect(shared[0]!.fileTypes).toEqual(['image/png'])
        expect(shared[0]!.fileNames).toEqual(['pyralinks-2026-12-12.png'])
        expect(shared[0]!.text).toContain('Pyraphemes - Sat, 12/12/2026 ✅')
        expect(shared[0]!.text).toContain('🎯 1 🔀')
        expect(shared[0]!.text).toContain('🕓')
        expect(shared[0]!.text).toContain('https://sfjc.dev/games/pyralinks?d=2026-12-12')
      } else {
        await expect(shareBtn).toHaveText('Text copied!')
        const clipSnapshot = await page.evaluate(async () => {
          const items = await navigator.clipboard.read()
          const types = items.flatMap((item) => [...item.types])
          const plainText = await navigator.clipboard.readText()
          const textarea = document.createElement('textarea')
          document.body.appendChild(textarea)
          textarea.value = plainText
          const pasted = textarea.value
          textarea.remove()
          return { types, pasted }
        })
        expect(clipSnapshot.types).toContain('text/plain')
        expect(clipSnapshot.types).not.toContain('image/png')
        expect(clipSnapshot.pasted).toContain('Pyraphemes - Sat, 12/12/2026 ✅')
        expect(clipSnapshot.pasted).toContain('🎯 1 🔀')
        expect(clipSnapshot.pasted).toContain('🕓')
        expect(clipSnapshot.pasted).toContain('https://sfjc.dev/games/pyralinks?d=2026-12-12')
        for (const re of forbiddenPatterns) {
          expect(clipSnapshot.pasted).not.toMatch(re)
        }

        await copyImageBtn.click()
        await expect(copyImageBtn).toHaveText('PNG copied!')
        const clipImage = await page.evaluate(async () => {
          const items = await navigator.clipboard.read()
          for (const item of items) {
            if (!item.types.includes('image/png')) continue
            const blob = await item.getType('image/png')
            const header = Array.from(new Uint8Array(await blob.slice(0, 8).arrayBuffer()))
            const bmp = await createImageBitmap(blob)
            const c = document.createElement('canvas')
            c.width = bmp.width
            c.height = bmp.height
            const ctx = c.getContext('2d')!
            ctx.drawImage(bmp, 0, 0)
            const data = ctx.getImageData(0, 0, bmp.width, bmp.height).data
            let purplePixels = 0
            for (let i = 0; i < data.length; i += 4) {
              if (data[i] === 124 && data[i + 1] === 58 && data[i + 2] === 237) purplePixels += 1
            }
            return { header, width: bmp.width, height: bmp.height, purplePixels }
          }
          return null
        })
        expect(clipImage).not.toBeNull()
        expect(clipImage!.header.slice(0, 4)).toEqual([137, 80, 78, 71])
        expect(clipImage!.width).toBe(720)
        expect(clipImage!.height).toBe(520)
        expect(clipImage!.purplePixels).toBeGreaterThan(100)
      }

      // Toggle off Advanced Share in Settings and verify summary, Share Result (S), and fallback honor it
      await page.getByTestId('pyralinks-settings-btn').click()
      const advToggle = page.getByTestId('pyralinks-advanced-share-toggle')
      await expect(advToggle).toHaveAttribute('aria-checked', 'true')
      await advToggle.click()
      await expect(advToggle).toHaveAttribute('aria-checked', 'false')
      await page.getByTestId('pyralinks-settings-close').click()
      await expect(page.getByTestId('pyralinks-share-metrics')).toHaveText('🎯 1')

      if (!viewport.mobile) {
        await shareBtn.click()
        await expect(shareBtn).toHaveText('Text copied!')
        const copiedCompactText = await page.evaluate(() => navigator.clipboard.readText())
        expect(copiedCompactText).toContain('Pyraphemes - Sat, 12/12/2026 ✅')
        expect(copiedCompactText).toContain('🎯 1\n')
        expect(copiedCompactText).toContain('https://sfjc.dev/games/pyralinks?d=2026-12-12')
        expect(copiedCompactText).not.toMatch(/🔀|🕓|Time:|Swaps:/)
        for (const re of forbiddenPatterns) {
          expect(copiedCompactText).not.toMatch(re)
        }
      }

      // When clipboard writes fail at either width, show explicit failure feedback and manual fallback box
      await page.evaluate(() => {
        navigator.clipboard.write = () => Promise.reject(new DOMException('Denied', 'NotAllowedError'))
        navigator.clipboard.writeText = () => Promise.reject(new DOMException('Denied', 'NotAllowedError'))
      })
      await copyImageBtn.click()
      await expect(copyImageBtn).toHaveText('Copy failed — see below')
      const fallbackBox = page.getByTestId('pyralinks-share-fallback')
      await expect(fallbackBox).toBeVisible()
      await expect(fallbackBox).toContainText('Pyraphemes - Sat, 12/12/2026 ✅')
      await expect(fallbackBox).toContainText('🎯 1')
      await expect(fallbackBox).toContainText('https://sfjc.dev/games/pyralinks?d=2026-12-12')

      // 2. Failed run at same viewport: verify canonical wrong color (#dc2626), no answer text, and toggle
      await page.evaluate(() => localStorage.clear())
      await page.reload()
      const guessBtn = page.getByRole('button', { name: 'Guess', exact: true })
      for (let g = 0; g < 4; g += 1) {
        await guessBtn.click()
      }
      await expect(summary).toContainText('Pyraphemes - Sat, 12/12/2026 ❌')
      await expect(summary.locator('[data-share-state="wrong"]').first()).toBeVisible()
      const wrongColor = await summary
        .locator('[data-share-state="wrong"]')
        .first()
        .evaluate((el) => getComputedStyle(el).backgroundColor)
      expect(wrongColor).toBe('rgb(220, 38, 38)')

      // Toggle Advanced Share off in Settings for the failed run
      await page.getByTestId('pyralinks-settings-btn').click()
      await page.getByTestId('pyralinks-advanced-share-toggle').click()
      await expect(page.getByTestId('pyralinks-advanced-share-toggle')).toHaveAttribute('aria-checked', 'false')
      await page.getByTestId('pyralinks-settings-close').click()
      await expect(page.getByTestId('pyralinks-share-metrics')).toHaveText('🎯 4')
      if (!viewport.mobile) {
        await shareBtn.click()
        await expect(shareBtn).toHaveText('Text copied!')
        const failedText = await page.evaluate(() => navigator.clipboard.readText())
        expect(failedText).toContain('Pyraphemes - Sat, 12/12/2026 ❌')
        expect(failedText).toContain('🎯 4\n')
        expect(failedText).toContain('🟥')
        expect(failedText).toContain('https://sfjc.dev/games/pyralinks?d=2026-12-12')
        expect(failedText).not.toMatch(/🔀|🕓|Time:|Swaps:/)
        for (const re of forbiddenPatterns) {
          expect(failedText).not.toMatch(re)
        }
      }

      // Denied or absent clipboard on Share Result (S) and Copy PNG also shows manual fallback
      await page.evaluate(() => {
        Object.defineProperty(navigator, 'share', { value: undefined, configurable: true })
        navigator.clipboard.write = () => Promise.reject(new DOMException('Denied', 'NotAllowedError'))
        navigator.clipboard.writeText = () => Promise.reject(new DOMException('Denied', 'NotAllowedError'))
      })
      await shareBtn.click()
      await expect(shareBtn).toHaveText('Copy failed — see below')
      await expect(fallbackBox).toBeVisible()
      await expect(fallbackBox).toContainText('Pyraphemes - Sat, 12/12/2026 ❌')
      await expect(fallbackBox).toContainText('https://sfjc.dev/games/pyralinks?d=2026-12-12')

      await page.evaluate(() => {
        Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true })
      })
      await copyImageBtn.click()
      await expect(copyImageBtn).toHaveText('Copy failed — see below')
      await expect(fallbackBox).toBeVisible()
      await expect(fallbackBox).toContainText('🎯 4')
    } finally {
      await context.close()
    }
  }
})

test('Pyralinks zooms with Enter and shares Dec 20 math 7-expression card, image export, and text fallback at 375px and 1280px', async ({
  browser,
}) => {
  const solveSwaps: [number, number][] = []
  const arr = seededShuffleIndices('2026-12-20')
  for (let i = 1; i < 15; i += 1) {
    if (arr[i] !== i) {
      const j = arr.indexOf(i)
      solveSwaps.push([i, j])
      ;[arr[i], arr[j]] = [arr[j]!, arr[i]!]
    }
  }

  for (const viewport of [
    { width: 1280, height: 800, mobile: false },
    { width: 375, height: 812, mobile: true },
  ]) {
    const context = await browser.newContext({
      viewport: { width: viewport.width, height: viewport.height },
      hasTouch: viewport.mobile,
      isMobile: viewport.mobile,
      permissions: ['clipboard-read', 'clipboard-write'],
    })
    const page = await context.newPage()
    try {
      const resultPosts: Array<{ game?: string; score?: number }> = []
      await mockSyncIdentity(page)
      await page.addInitScript(() =>
        localStorage.setItem('sfjc_player', JSON.stringify({ name: 'zzqa-test', group: 'daily-e2e' })),
      )
      await page.route('**/api/results**', async (route) => {
        const req = route.request()
        if (new URL(req.url()).pathname.endsWith('/run')) return route.fulfill({ json: { result: null } })
        if (new URL(req.url()).pathname.endsWith('/start')) return route.fulfill({ json: { ok: true } })
        if (req.method() === 'POST') {
          try {
            resultPosts.push(req.postDataJSON() as { game?: string; score?: number })
          } catch {}
          return route.fulfill({ json: { ok: true } })
        }
        return route.fulfill({ json: { rows: [] } })
      })
      if (viewport.mobile) {
        await page.addInitScript(() => {
          const win = window as unknown as {
            __nativeShares?: Array<{
              title?: string
              text?: string
              fileNames: string[]
              fileTypes: string[]
              userActivationActive: boolean
            }>
          }
          win.__nativeShares = []
          Object.defineProperty(navigator, 'canShare', {
            configurable: true,
            value: (data?: ShareData) => Boolean(data?.files?.length),
          })
          Object.defineProperty(navigator, 'share', {
            configurable: true,
            value: async (data: ShareData) => {
              win.__nativeShares!.push({
                ...(data.title !== undefined ? { title: data.title } : {}),
                ...(data.text !== undefined ? { text: data.text } : {}),
                fileNames: (data.files ?? []).map((f) => f.name),
                fileTypes: (data.files ?? []).map((f) => f.type),
                userActivationActive: Boolean(navigator.userActivation?.isActive),
              })
            },
          })
        })
      }

      await page.goto('/games/pyralinks?d=2026-12-20')
      const boardViewport = page.locator('[data-zoom]')
      await expect(boardViewport).toHaveAttribute('data-zoom', '1.000')
      await expect(page.getByText('Guesses 0/4')).toBeVisible()
      await expect(page.getByText('Swaps 0')).toBeVisible()

      // Enter on Zoom in adjusts zoom without spending a guess
      const zoomIn = page.getByRole('button', { name: 'Zoom in', exact: true })
      await zoomIn.focus()
      await zoomIn.press('Enter')
      await expect(boardViewport).toHaveAttribute('data-zoom', '1.200')
      await expect(page.getByText('Guesses 0/4')).toBeVisible()
      await page.getByRole('button', { name: 'Reset zoom', exact: true }).click()
      await expect(boardViewport).toHaveAttribute('data-zoom', '1.000')

      // Enter and Space on focused tiles select and swap once without spending a guess; touch/mouse tap triggers once
      const tileButtons = boardViewport.locator('div.relative > button:not([aria-label^="Link between"])')
      await tileButtons.nth(1).focus()
      await tileButtons.nth(1).press('Enter')
      await expect(tileButtons.nth(1)).toHaveAttribute('aria-pressed', 'true')
      await expect(page.getByText('Guesses 0/4')).toBeVisible()
      await expect(page.getByText('Swaps 0')).toBeVisible()
      await tileButtons.nth(2).focus()
      await tileButtons.nth(2).press('Space')
      await expect(page.getByText('Swaps 1')).toBeVisible()
      await expect(page.getByText('Guesses 0/4')).toBeVisible()
      await page.getByRole('button', { name: 'Undo', exact: true }).click()
      await expect(page.getByText('Swaps 0')).toBeVisible()

      if (viewport.mobile) {
        await tileButtons.nth(1).tap()
      } else {
        await tileButtons.nth(1).click()
      }
      await page.waitForTimeout(80)
      await expect(tileButtons.nth(1)).toHaveAttribute('aria-pressed', 'true')
      if (viewport.mobile) {
        await tileButtons.nth(1).tap()
      } else {
        await tileButtons.nth(1).click()
      }
      await expect(tileButtons.nth(1)).toHaveAttribute('aria-pressed', 'false')
      await expect(page.getByText('Swaps 0')).toBeVisible()

      // Solve the Dec 20 Pyrithmetic+ edition in 12 swaps
      expect(solveSwaps).toHaveLength(12)
      for (const [a, b] of solveSwaps) {
        await tileButtons.nth(a).click()
        await tileButtons.nth(b).click()
      }
      await expect(page.getByText('Swaps 12')).toBeVisible()
      await page.getByRole('button', { name: 'Guess', exact: true }).click()

      const summary = page.getByTestId('pyralinks-share-summary')
      await expect(summary).toBeVisible()
      await expect(summary).toContainText('Pyrithmetic Plus - Sun, 12/20/2026 ✅')
      await expect(page.getByTestId('pyralinks-share-metrics')).toContainText('🎯 1 🔀 12 🕓')
      await expect.poll(() => resultPosts.filter((r) => r.game === 'pyralinks').length).toBe(1)
      expect(resultPosts.find((r) => r.game === 'pyralinks')?.score).toBe(12)
      await expect(summary.locator('[data-share-state="first"]')).toHaveCount(7)
      await expect(summary.locator('[data-share-state="root"]')).toHaveCount(0)
      const firstSquareColor = await summary
        .locator('[data-share-state="first"]')
        .first()
        .evaluate((el) => getComputedStyle(el).backgroundColor)
      expect(firstSquareColor).toBe('rgb(124, 58, 237)')

      const shareBtn = page.getByTestId('pyralinks-share-btn')
      const copyImageBtn = page.getByTestId('pyralinks-copy-image-btn')
      await shareBtn.click()
      if (viewport.mobile) {
        await expect(shareBtn).toHaveText('Shared!')
        const shared = await page.evaluate(
          () =>
            (
              window as unknown as {
                __nativeShares: Array<{
                  text?: string
                  fileNames: string[]
                  fileTypes: string[]
                  userActivationActive: boolean
                }>
              }
            ).__nativeShares,
        )
        expect(shared).toHaveLength(1)
        expect(shared[0]!.userActivationActive).toBe(true)
        expect(shared[0]!.fileTypes).toEqual(['image/png'])
        expect(shared[0]!.fileNames).toEqual(['pyralinks-2026-12-20.png'])
        expect(shared[0]!.text).toContain('Pyrithmetic Plus - Sun, 12/20/2026 ✅')
        expect(shared[0]!.text).toContain('🎯 1 🔀 12 🕓')
        expect(shared[0]!.text).toContain('https://sfjc.dev/games/pyralinks?d=2026-12-20')
        expect((shared[0]!.text?.match(/🟪/g) ?? []).length).toBe(7)
      } else {
        await expect(shareBtn).toHaveText('Text copied!')
        const pastedText = await page.evaluate(async () => {
          const text = await navigator.clipboard.readText()
          const ta = document.createElement('textarea')
          document.body.appendChild(ta)
          ta.value = text
          const out = ta.value
          ta.remove()
          return out
        })
        expect(pastedText).toContain('Pyrithmetic Plus - Sun, 12/20/2026 ✅')
        expect(pastedText).toContain('🎯 1 🔀 12 🕓')
        expect(pastedText).toContain('https://sfjc.dev/games/pyralinks?d=2026-12-20')
        expect((pastedText.match(/🟪/g) ?? []).length).toBe(7)

        await copyImageBtn.click()
        await expect(copyImageBtn).toHaveText('PNG copied!')
        const clipImage = await page.evaluate(async () => {
          const items = await navigator.clipboard.read()
          for (const item of items) {
            if (!item.types.includes('image/png')) continue
            const blob = await item.getType('image/png')
            const header = Array.from(new Uint8Array(await blob.slice(0, 8).arrayBuffer()))
            const bmp = await createImageBitmap(blob)
            const c = document.createElement('canvas')
            c.width = bmp.width
            c.height = bmp.height
            const ctx = c.getContext('2d')!
            ctx.drawImage(bmp, 0, 0)
            const data = ctx.getImageData(0, 0, bmp.width, bmp.height).data
            let purplePixels = 0
            for (let i = 0; i < data.length; i += 4) {
              if (data[i] === 124 && data[i + 1] === 58 && data[i + 2] === 237) purplePixels += 1
            }
            return { header, width: bmp.width, height: bmp.height, purplePixels }
          }
          return null
        })
        expect(clipImage).not.toBeNull()
        expect(clipImage!.header.slice(0, 4)).toEqual([137, 80, 78, 71])
        expect(clipImage!.width).toBe(720)
        expect(clipImage!.height).toBe(520)
        expect(clipImage!.purplePixels).toBeGreaterThan(100)
      }

      // When clipboard writes fail, manual fallback displays selectable 7-expression share text and never Copied!
      await page.evaluate(() => {
        Object.defineProperty(navigator, 'share', { value: undefined, configurable: true })
        navigator.clipboard.write = () => Promise.reject(new DOMException('Denied', 'NotAllowedError'))
        navigator.clipboard.writeText = () => Promise.reject(new DOMException('Denied', 'NotAllowedError'))
      })
      await copyImageBtn.click()
      await expect(copyImageBtn).toHaveText('Copy failed — see below')
      await expect(page.getByText(/^(Copied!|Text copied!|PNG copied!|Image copied!)$/)).toHaveCount(0)
      const fallbackBox = page.getByTestId('pyralinks-share-fallback')
      await expect(fallbackBox).toBeVisible()
      await expect(fallbackBox).toContainText('Pyrithmetic Plus - Sun, 12/20/2026 ✅')
      await expect(fallbackBox).toContainText('🎯 1 🔀 12 🕓')
      await expect(fallbackBox).toContainText('🟪🟪🟪🟪')
      await expect(fallbackBox).toContainText('https://sfjc.dev/games/pyralinks?d=2026-12-20')
      const userSelect = await fallbackBox.evaluate((el) => getComputedStyle(el).userSelect)
      expect(userSelect).toBe('all')

      await shareBtn.click()
      await expect(shareBtn).toHaveText('Copy failed — see below')
      await expect(page.getByText(/^(Copied!|Text copied!|PNG copied!|Image copied!|Shared!)$/)).toHaveCount(0)
    } finally {
      await context.close()
    }
  }
})

test('Pyralinks Expert Mode hides broken links, persists across reload and date change, and marks solved shares at 375px and 1280px', async ({
  browser,
}) => {
  const dec20Swaps: [number, number][] = []
  const arr = seededShuffleIndices('2026-12-20')
  for (let i = 1; i < 15; i += 1) {
    if (arr[i] !== i) {
      const j = arr.indexOf(i)
      dec20Swaps.push([i, j])
      ;[arr[i], arr[j]] = [arr[j]!, arr[i]!]
    }
  }

  for (const viewport of [
    { width: 1280, height: 800, mobile: false },
    { width: 375, height: 812, mobile: true },
  ]) {
    const context = await browser.newContext({
      viewport: { width: viewport.width, height: viewport.height },
      hasTouch: viewport.mobile,
      isMobile: viewport.mobile,
      permissions: ['clipboard-read', 'clipboard-write'],
    })
    const page = await context.newPage()
    try {
      const resultPosts = await scoreMock(page)
      await page.goto('/games/pyralinks?d=2026-12-12')

      // Check no horizontal overflow on 375px and 1280px
      const hasOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
      expect(hasOverflow).toBe(false)

      // Open Settings in puzzle context: Expert Mode starts off and explains it applies only to future puzzles
      await page.getByTestId('pyralinks-settings-btn').click()
      await expect(page.getByTestId('pyralinks-expert-description')).toContainText('only applies to future puzzles')
      await expect(page.getByTestId('pyralinks-expert-toggle')).toHaveAttribute('aria-checked', 'false')
      await page.getByTestId('pyralinks-settings-close').click()

      // 1. Wrong guess with Normal start shows broken-link hints
      const guessBtn = page.getByRole('button', { name: 'Guess', exact: true })
      await guessBtn.click()
      const brokenLinks = page.locator('button[aria-label^="Link between"][aria-label$=": broken"]')
      const initialBrokenCount = await brokenLinks.count()
      expect(initialBrokenCount).toBeGreaterThan(0)

      // 2. Turn Expert Mode ON mid-round -> preference saves for future puzzles, current round keeps broken hints visible
      await page.getByTestId('pyralinks-settings-btn').click()
      await page.getByTestId('pyralinks-expert-toggle').click()
      await expect(page.getByTestId('pyralinks-expert-toggle')).toHaveAttribute('aria-checked', 'true')
      await page.getByTestId('pyralinks-settings-close').click()
      expect(await brokenLinks.count()).toBe(initialBrokenCount)
      await guessBtn.click()
      expect(await brokenLinks.count()).toBe(initialBrokenCount)
      await expect(page.getByText('Guesses 2/4')).toBeVisible()

      // 3. Reload same edition -> current round stays Normal (broken hints visible), Settings keeps preference ON
      await page.reload()
      await expect(brokenLinks).toHaveCount(initialBrokenCount)
      await page.getByTestId('pyralinks-settings-btn').click()
      await expect(page.getByTestId('pyralinks-expert-toggle')).toHaveAttribute('aria-checked', 'true')
      await page.getByTestId('pyralinks-settings-close').click()

      // 4. Switch to next edition -> Expert Mode takes effect cleanly from puzzle start
      await page.goto('/games/pyralinks?d=2026-12-20')
      await expect(page.getByTestId('pyralinks-expert-badge')).toBeVisible()

      // Wrong guess on Dec 20 with Expert Mode ON shows no broken-link hints
      await guessBtn.click()
      await expect(brokenLinks).toHaveCount(0)

      // Solve Dec 20 (since wrong guess 1 may have verified any already-correct links, solve unlocked mismatches)
      const boardViewport = page.locator('[data-zoom]')
      const tileButtons = boardViewport.locator('div.relative > button:not([aria-label^="Link between"])')
      for (const [a, b] of dec20Swaps) {
        const aLocked = (await tileButtons.nth(a).getAttribute('aria-pressed')) === null
        const bLocked = (await tileButtons.nth(b).getAttribute('aria-pressed')) === null
        if (!aLocked && !bLocked) {
          await tileButtons.nth(a).click()
          await tileButtons.nth(b).click()
        }
      }
      // Make sure all remaining wrong tiles are swapped into solved order if any link was locked on guess 1
      await guessBtn.click()
      const summary = page.getByTestId('pyralinks-share-summary')
      await expect(summary).toBeVisible()
      await expect(summary).toContainText('Pyrithmetic Plus - Sun, 12/20/2026 ✅ 🏅')
      await expect(page.getByTestId('pyralinks-share-metrics')).toContainText('🎯 2 🔀')

      await expect.poll(() => resultPosts.filter((r) => r.game === 'pyralinks').length).toBe(1)
      const posted = resultPosts.find((r) => r.game === 'pyralinks')
      expect(posted?.stats?.mistakes).toBe(2)
      expect(posted?.stats?.hard).toBe(true)
      expect(posted?.score).toBe(dec20Swaps.length)
      expect((posted?.stats?.moves as unknown[])?.length).toBe(dec20Swaps.length)
    } finally {
      await context.close()
    }
  }
})

test('Pyralinks and Wonderhop share fallbacks work when clipboard is absent from page load at 375px and 1280px', async ({
  browser,
}) => {
  const dec20Swaps: [number, number][] = []
  const arr = seededShuffleIndices('2026-12-20')
  for (let i = 1; i < 15; i += 1) {
    if (arr[i] !== i) {
      const j = arr.indexOf(i)
      dec20Swaps.push([i, j])
      ;[arr[i], arr[j]] = [arr[j]!, arr[i]!]
    }
  }

  for (const viewport of [
    { width: 1280, height: 800, mobile: false },
    { width: 375, height: 812, mobile: true },
  ]) {
    const context = await browser.newContext({
      viewport: { width: viewport.width, height: viewport.height },
      hasTouch: viewport.mobile,
      isMobile: viewport.mobile,
    })
    const page = await context.newPage()
    try {
      await scoreMock(page, false)
      await page.addInitScript(() => {
        localStorage.setItem('sfjc_player', JSON.stringify({ name: 'zzqa-test', group: 'daily-e2e' }))
        Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true })
        Object.defineProperty(navigator, 'share', { value: undefined, configurable: true })
      })

      // 1. Pyralinks absent clipboard from page load
      await page.goto('/games/pyralinks?d=2026-12-20')
      const boardViewport = page.locator('[data-zoom]')
      const tileButtons = boardViewport.locator('div.relative > button:not([aria-label^="Link between"])')
      for (const [a, b] of dec20Swaps) {
        await tileButtons.nth(a).click()
        await tileButtons.nth(b).click()
      }
      await page.getByRole('button', { name: 'Guess', exact: true }).click()
      const pyraShare = page.getByTestId('pyralinks-share-btn')
      await pyraShare.click()
      await expect(pyraShare).toHaveText('Copy failed — see below')
      await expect(page.getByText(/^(Copied!|Text copied!|PNG copied!|Image copied!|Shared!)$/)).toHaveCount(0)
      const pyraFallback = page.getByTestId('pyralinks-share-fallback')
      await expect(pyraFallback).toBeVisible()
      await expect(pyraFallback).toContainText('Pyrithmetic Plus - Sun, 12/20/2026 ✅')
      expect(await pyraFallback.evaluate((el) => getComputedStyle(el).userSelect)).toBe('all')

      const pyraPngBtn = page.getByTestId('pyralinks-copy-image-btn')
      await pyraPngBtn.click()
      await expect(pyraPngBtn).toHaveText('Copy failed — see below')
      await expect(page.getByText(/^(Copied!|Text copied!|PNG copied!|Image copied!|Shared!)$/)).toHaveCount(0)

      // 2. Wonderhop absent clipboard from page load (round share + menu day share + touch/keyboard end-card rows)
      const puzzleRes = await page.request.get('/api/daily/wonderhops?d=2026-12-13')
      expect(puzzleRes.ok()).toBe(true)
      const puzzlePayload = (await puzzleRes.json()) as {
        puzzle: { prompts: { sky: Array<{ entries: Array<{ label: string; popularity: number }> }> } }
      }
      const skyAnswers = puzzlePayload.puzzle.prompts.sky.map(
        (p) => p.entries.reduce((best, entry) => (entry.popularity > best.popularity ? entry : best)).label,
      )
      await page.goto('/games/wonderhops?d=2026-12-13')
      await page.getByTestId('wonderhops-start-sky').click()
      for (let idx = 0; idx < 7; idx += 1) {
        await page.locator('input.wh-champ').fill(skyAnswers[idx]!)
        await page.getByRole('button', { name: 'Hop', exact: true }).click()
        await page.getByRole('button', { name: idx === 6 ? 'See score' : 'Next question', exact: true }).click()
      }
      const whRow0 = page.getByTestId('wonderhops-result-row-0')
      await expect(whRow0).toHaveAttribute('aria-expanded', 'false')
      if (viewport.mobile) {
        await whRow0.tap()
      } else {
        await whRow0.focus()
        await whRow0.press('Enter')
      }
      await expect(whRow0).toHaveAttribute('aria-expanded', 'true')
      const whResultBtn = page.getByTestId('wonderhops-share-result-btn')
      await whResultBtn.click()
      await expect(whResultBtn).toHaveText(/Copy failed/)
      await expect(page.getByRole('button', { name: /Copied/i })).toHaveCount(0)
      const whFallback = page.getByTestId('wonderhops-share-fallback')
      await expect(whFallback).toBeVisible()
      await expect(whFallback).toContainText('Wonderhop #70 · ☁️ Sky 700/700')
      expect(await whFallback.evaluate((el) => getComputedStyle(el).userSelect)).toBe('all')

      await page.getByRole('button', { name: 'All directions', exact: true }).click()
      const whDayBtn = page.getByTestId('wonderhops-share-day-btn')
      await whDayBtn.click()
      await expect(whDayBtn).toHaveText(/Copy failed/)
      await expect(page.getByRole('button', { name: /Copied/i })).toHaveCount(0)
      await expect(whFallback).toBeVisible()
      await expect(whFallback).toContainText('Wonderhop #70 · 700/2800')
      expect(await whFallback.evaluate((el) => getComputedStyle(el).userSelect)).toBe('all')
    } finally {
      await context.close()
    }
  }
})

test('Contexto shows its home screen, plays guesses and hints, restores on reload and posts its verified score', async ({
  page,
}) => {
  const rows = await scoreMock(page)
  const day = '2026-12-01'
  await serveEdition(page, 'contexto', day)
  await page.route('**/api/daily/contexto/guess**', (route) => {
    const word = new URL(route.request().url()).searchParams.get('w')?.toLowerCase()
    if (word === 'apple') return route.fulfill({ json: { lemma: 'apple', distance: 1651 } })
    if (word === 'day') return route.fulfill({ json: { lemma: 'day', distance: 1 } })
    if (word === 'date') return route.fulfill({ json: { lemma: 'date', distance: 0 } })
    return route.fulfill({ status: 404, json: { error: "I'm sorry, I don't know this word" } })
  })

  await page.goto('/games/contexto')
  await expect(page.getByTestId('contexto-home')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Previous games' })).toHaveAttribute('href', '/games/contexto/archive')
  await page.getByRole('button', { name: 'Play', exact: true }).first().click()

  const input = page.getByRole('textbox', { name: 'Type a word' })
  await input.fill('apple')
  await input.press('Enter')
  await expect(page.getByLabel('Guess history')).toContainText('apple')

  // Back returns to the home screen even after guesses exist, and Play resumes the run.
  await page.getByRole('button', { name: 'Back to home' }).click()
  await expect(page.getByTestId('contexto-home')).toBeVisible()
  await page.getByRole('button', { name: 'Play', exact: true }).first().click()
  await expect(page.getByLabel('Guess history')).toContainText('apple')

  await page.getByRole('button', { name: 'Game menu' }).click()
  await page.getByRole('button', { name: /Hint \(/ }).click()
  await expect(page.getByText('HINTS:')).toBeVisible()

  await page.reload()
  await expect(page.getByLabel('Guess history')).toContainText('apple')

  await page.getByRole('textbox', { name: 'Type a word' }).fill('date')
  await page.getByRole('textbox', { name: 'Type a word' }).press('Enter')
  await expect(page.getByTestId('contexto-result')).toHaveText('Congrats!')
  await expect(page.getByText('You got it in 2 guesses and 1 hints.')).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'Type a word' })).toHaveCount(0)
  await expect(page.getByText('Saved to your daily scores')).toBeVisible()

  await expect
    .poll(() => rows.find((row) => row.game === 'contexto'))
    .toMatchObject({
      day,
      score: 2,
      stats: { n: 2, solved: true, sourceDate: day, puzzleId: '1535' },
    })

  await page.evaluate(() => {
    for (const k of Object.keys(localStorage)) if (k.startsWith('contexto:v1:')) localStorage.removeItem(k)
  })
  await page.route('**/api/results/run', (route) =>
    route.fulfill({
      json: {
        result: {
          score: 2,
          stats: { n: 2, solved: true },
          moves: {
            guesses: [
              { word: 'apple', distance: 1651 },
              { word: 'date', distance: 0 },
            ],
          },
        },
      },
    }),
  )
  await page.reload()
  await expect(page.getByTestId('contexto-result')).toHaveText('Congrats!')

  // A pending guess in this tab never overwrites a run another tab already completed.
  await page.route('**/api/results/run', (route) => route.fulfill({ json: { result: null } }))
  await page.evaluate(() => {
    for (const k of Object.keys(localStorage)) if (k.startsWith('contexto:v1:')) localStorage.removeItem(k)
  })
  await page.reload()
  await page.getByRole('button', { name: 'Play', exact: true }).first().click()
  await page.getByRole('textbox', { name: 'Type a word' }).fill('apple')
  await page.getByRole('textbox', { name: 'Type a word' }).press('Enter')
  await expect(page.getByLabel('Guess history')).toContainText('apple')

  let releasePending!: () => void
  const pendingReady = new Promise<void>((resolve) => {
    releasePending = resolve
  })
  await page.route('**/api/daily/contexto/guess**', async (route) => {
    const word = new URL(route.request().url()).searchParams.get('w')?.toLowerCase()
    if (word === 'slowword') {
      await pendingReady
      return route.fulfill({ json: { lemma: 'slowword', distance: 900 } })
    }
    return route.fulfill({ status: 404, json: { error: "I'm sorry, I don't know this word" } })
  })
  await page.getByRole('textbox', { name: 'Type a word' }).fill('slowword')
  await page.getByRole('textbox', { name: 'Type a word' }).press('Enter')
  await page.evaluate((k) => {
    const cur = JSON.parse(localStorage.getItem(k)!)
    cur.guesses.push({ word: 'date', distance: 0 })
    localStorage.setItem(k, JSON.stringify(cur))
  }, `contexto:v1:${day}:${day}`)
  releasePending()
  await expect(page.getByTestId('contexto-result')).toHaveText('Congrats!')
  await expect(page.getByText('You got it in 2 guesses.')).toBeVisible()
  await expect(page.getByLabel('Guess history')).not.toContainText('slowword')
  await expect(page.getByRole('textbox', { name: 'Type a word' })).toHaveCount(0)
})
