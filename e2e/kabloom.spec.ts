/**
 * Kabloom: the synthetic edition plays through a spent answer, a suggestion, a reload mid-climb and the summit, and a
 * metres day climbs on after a miss.
 */

import { test, expect } from '@playwright/test'
import synthetic from '../tests/fixtures/publisher/kabloom-synthetic.json'
import { siteDay } from '../src/lib/daily'
import { runKey } from '../src/lib/daily/saved-run'
import { mockSyncIdentity } from './helpers/sync-identity-mock'

test('climb resumes after a reload and reaches the summit', async ({ page }) => {
  test.setTimeout(90_000)
  await mockSyncIdentity(page)
  const day = siteDay()
  const { referenceRuns, ...payload } = synthetic.payload
  await page.route('**/api/results**', (r) => r.fulfill({ json: { rows: [], result: null } }))
  await page.route('**/api/daily/kabloom**', (r) =>
    r.fulfill({ json: { day, sourceDate: day, puzzle: { ...payload, date: day, editionId: synthetic.editionId } } }),
  )

  await page.goto('/games/kabloom')
  await page.getByRole('button', { name: 'Start the climb' }).click({ timeout: 25_000 })
  const answer = page.getByLabel('Your answer')
  const status = page.getByTestId('kabloom-play').getByRole('status')
  const send = async (text: string) => {
    await expect(page.getByRole('button', { name: 'Send' })).toBeEnabled({ timeout: 5_000 })
    await answer.fill(text)
    await answer.press('Enter')
  }
  await send('oak')
  await expect(status).toHaveText('Not this one. Try again.')
  await send('coal')
  await expect(status).toHaveText('Coal clears round 1.')
  // As on kabloom.io, the next clock waits for Next question, and the wait survives a reload.
  await page.reload()
  await expect(page.getByText('QUESTION 1 · RIGHT')).toBeVisible({ timeout: 25_000 })
  const next = () => page.getByRole('button', { name: /Next question/ }).click()
  await next()
  await expect(page.getByText('QUESTION 2 OF 7')).toBeVisible()
  await send('coal')
  await expect(status).toHaveText('Coal is already used.')
  await send('ember')
  await expect(status).toHaveText('Ember clears round 2.')
  await next()
  await send('twigg')
  await expect(status).toHaveText('Did you mean Twig? Send it again to confirm.')
  await page.getByRole('button', { name: 'Twig?' }).click()
  for (const word of referenceRuns.complete.answers.slice(3)) {
    await next()
    await send(word)
  }
  await expect(page.getByTestId('kabloom-result')).toHaveText('7/7 cleared')
  await expect(page.getByRole('heading', { name: 'Summit!' })).toBeVisible()
})

test('an 8-round day counts, climbs and scores out of 8', async ({ page }) => {
  await mockSyncIdentity(page)
  const day = siteDay()
  const { referenceRuns, ...payload } = synthetic.payload
  const puzzle = { ...payload, rounds: [...payload.rounds, payload.rounds[0]!], date: day, editionId: 45 }
  const moves = referenceRuns.complete.answers.map((id) => ({ id, ms: 1000 }))
  await page.route('**/api/results**', (r) => r.fulfill({ json: { rows: [], result: null } }))
  await page.route('**/api/daily/kabloom**', (r) => r.fulfill({ json: { day, sourceDate: day, puzzle } }))
  await page.addInitScript(
    ([key, run]) => localStorage.setItem(key!, run!),
    [runKey('kabloom', day, day), JSON.stringify({ moves, start: null, over: false })],
  )
  await page.goto('/games/kabloom')
  await page.getByRole('button', { name: /Next question/ }).click({ timeout: 25_000 })
  await expect(page.getByText('QUESTION 8 OF 8')).toBeVisible()
  await expect(page.getByRole('img', { name: '7 of 8 rounds climbed' })).toBeVisible()
  await page.getByRole('button', { name: 'Give up' }).click({ timeout: 15_000 })
  await expect(page.getByTestId('kabloom-result')).toHaveText('7/8 cleared')
  await expect(page.getByRole('heading', { name: 'Kabloom!' })).toBeVisible()
})

test('a metres day climbs on after a miss, survives a reload and ends on its height', async ({ page }) => {
  test.setTimeout(90_000)
  await mockSyncIdentity(page)
  const day = siteDay()
  const { referenceRuns, ...payload } = synthetic.payload
  const puzzle = {
    ...payload,
    rounds: [...payload.rounds, payload.rounds[0]!],
    date: day,
    editionId: 46,
    intro: 'A new way to climb today.',
    metres: {},
  }
  // 6 rounds right in their first 2 seconds, so the 7th opens at 707 m.
  const moves = referenceRuns.complete.answers.slice(0, 6).map((id) => ({ id, ms: 1000 }))
  const key = runKey('kabloom', day, day)
  await page.route('**/api/results**', (r) => r.fulfill({ json: { rows: [], result: null } }))
  await page.route('**/api/daily/kabloom**', (r) => r.fulfill({ json: { day, sourceDate: day, puzzle } }))
  await page.goto('/games/kabloom')
  await expect(page.getByText('A new way to climb today.')).toBeVisible({ timeout: 25_000 })
  await page.evaluate(
    ([k, run]) => localStorage.setItem(k!, run!),
    [key, JSON.stringify({ moves, start: null, over: false })],
  )
  await page.reload()
  await expect(page.getByText('QUESTION 6 · RIGHT · 707 M')).toBeVisible({ timeout: 25_000 })
  await page.getByRole('button', { name: /Next question/ }).click()
  await expect(page.getByText('QUESTION 7 OF 8 · +143 M')).toBeVisible()
  await page.getByRole('button', { name: 'Give up' }).click({ timeout: 15_000 })
  await expect(page.getByText('QUESTION 7 · 0 M')).toBeVisible()
  await page.reload()
  await expect(page.getByText("Time's up. You climb nothing here. On to the next one.")).toBeVisible({
    timeout: 25_000,
  })
  await page.getByRole('button', { name: /Next question/ }).click()
  await expect(page.getByText(/QUESTION 8 OF 8 · \+\d+ M/)).toBeVisible()
  await page.getByRole('button', { name: 'Give up' }).click({ timeout: 15_000 })
  await expect(page.getByRole('heading', { name: 'You climbed 707 m.' })).toBeVisible()
  await expect(page.getByTestId('kabloom-result')).toHaveText('6 of 8 right')
  await expect(page.getByText('🔥🔥🔥🔥🔥🔥💀💀')).toBeVisible()
  await expect(page.getByText("You didn't know")).toBeVisible()
  // The finished run reopens on the same result.
  await page.reload()
  await expect(page.getByRole('heading', { name: 'You climbed 707 m.' })).toBeVisible({ timeout: 25_000 })
})
