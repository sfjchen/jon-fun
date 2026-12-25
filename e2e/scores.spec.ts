import { test, expect } from '@playwright/test'
import { siteDay } from '../src/lib/daily'
import { BETA_IDS } from '../src/lib/results'
import { mockSyncIdentity } from './helpers/sync-identity-mock'

test('clean leaderboard compares Connections by time and Wordle by guesses, with shared ties', async ({ page }) => {
  await mockSyncIdentity(page)
  const day = siteDay()
  await page.addInitScript(() =>
    localStorage.setItem('sfjc_player', JSON.stringify({ name: 'Me', group: 'e2e-group' })),
  )
  await page.route('**/api/results**', (r) =>
    r.fulfill({
      json: {
        rows: [
          { name: 'Me', game: 'connections', day, score: 4, stats: { solved: true, seconds: 90, mistakes: 3 } },
          { name: 'Jon', game: 'connections', day, score: 4, stats: { solved: true, seconds: 120, mistakes: 0 } },
          { name: 'Me', game: 'fivefold', day, score: 4, stats: { solved: true, seconds: 90 } },
          { name: 'Jon', game: 'fivefold', day, score: 4, stats: { solved: true, seconds: 30 } },
        ],
      },
    }),
  )
  await page.goto('/leaderboards')
  await expect(page.getByRole('region', { name: 'Calendar' })).toBeHidden()
  await expect(page.getByRole('region', { name: 'Standings' })).toBeVisible()
  await page.getByRole('button', { name: 'Connections', exact: true }).click()
  const dayResults = page.getByRole('region', { name: 'Day results' })
  await expect(dayResults.getByRole('listitem').first()).toContainText('Me')
  await expect(dayResults.getByRole('listitem').first()).toContainText('1:30')
  await expect(dayResults.getByRole('listitem').first().getByLabel('Daily winner')).toBeVisible()
  await page.getByRole('button', { name: 'Wordle', exact: true }).click()
  await expect(dayResults.getByLabel('Daily winner')).toHaveCount(2)
  await expect(dayResults.getByRole('listitem').first()).toContainText('3/6')
  await expect(page.getByTestId('board-fivefold').getByRole('listitem')).toHaveCount(2)
  await expect(page.getByRole('heading', { name: /^Your stats/ })).toBeVisible()
  await expect(page.getByText('Days played', { exact: true })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Calendar' })).toBeVisible()
})
test('public results are readable without naming a player and the group editor stays available', async ({ page }) => {
  await mockSyncIdentity(page)
  await page.route('**/api/results**', (r) =>
    r.fulfill({ json: { rows: [{ name: 'Jon', game: 'bee', day: siteDay(), score: 90, stats: {} }] } }),
  )
  await page.goto('/leaderboards')
  await expect(page.getByRole('button', { name: 'Add your name' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Day results' })).toContainText('Jon')
  await page.getByRole('button', { name: 'Add your name' }).click()
  await page.getByLabel('Your name', { exact: true }).fill('Tester')
  await page.getByLabel(/Group code/).fill('Our-Group')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByTestId('device-player-name')).toHaveText('Tester')
  await expect(page.getByText('group our-group', { exact: true })).toBeVisible()
  await page.getByTestId('device-player-name').click()
  await expect(page.getByLabel('Your name', { exact: true })).toHaveValue('Tester')
})
test('every daily game shows without an expander and counts toward wins and progress', async ({ page }) => {
  await mockSyncIdentity(page)
  const day = siteDay()
  await page.addInitScript(() =>
    localStorage.setItem('sfjc_player', JSON.stringify({ name: 'Me', group: 'e2e-group' })),
  )
  await page.route('**/api/results**', (route) =>
    route.fulfill({
      json: {
        rows: [
          { name: 'Me', game: 'fivefold', day, score: 4, stats: {} },
          { name: 'Jon', game: 'fivefold', day, score: 3, stats: {} },
          { name: 'Me', game: 'kabloom', day, score: 3, stats: {} },
          { name: 'Jon', game: 'kabloom', day, score: 7, stats: {} },
        ],
      },
    }),
  )
  await page.goto('/leaderboards')
  const board = page.getByRole('region', { name: 'Day results' })
  await expect(page.getByRole('button', { name: 'More games' })).toHaveCount(0)
  const standings = page.getByTestId('standings').getByRole('listitem')
  // Daily counts Wordle only, and the Beta shelf counts Kabloom only.
  await expect(standings.filter({ hasText: 'Me' })).toContainText('1 win')
  await expect(standings.filter({ hasText: 'Jon' })).toContainText('0 wins')
  await page.getByRole('tab', { name: 'Beta' }).click()
  await expect(standings.filter({ hasText: 'Jon' })).toContainText('1 win')
  await expect(standings.filter({ hasText: 'Me' })).toContainText('0 wins')
  await board.getByRole('button', { name: 'Kabloom', exact: true }).click()
  await expect(page.getByTestId('board-kabloom').getByRole('listitem').first()).toContainText('Jon')

  // The nudge link opens the Beta drawer straight away.
  await page.goto('/?daily=beta')
  await expect(page.getByRole('button', { name: new RegExp(`^Beta, 1 of ${BETA_IDS.length} done today`) })).toHaveCount(
    1,
  )
  const drawer = page.getByRole('dialog', { name: 'Beta games' })
  await expect(drawer.getByText(`1/${BETA_IDS.length} today`, { exact: false })).toBeVisible()
  await expect(drawer.getByRole('button', { name: 'More games' })).toHaveCount(0)
  await expect(drawer.getByRole('link', { name: 'Kabloom Completed' })).toBeVisible()
  await expect(drawer.getByRole('link', { name: 'Chainle Not done' })).toBeVisible()
})

test('home shelf uses Set and Wordle and links the leaderboard beside Daily', async ({ page }) => {
  await mockSyncIdentity(page)
  await page.route('**/api/results**', (r) => r.fulfill({ json: { rows: [] } }))
  await page.goto('/')
  await expect(page.getByRole('link', { name: 'Open Set', exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Open Orbs', exact: true })).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Daily leaderboard', exact: true })).toHaveAttribute(
    'href',
    '/leaderboards',
  )
  await page.getByRole('button', { name: 'Daily', exact: true }).click()
  const shelf = page.getByRole('dialog', { name: 'Daily games' })
  await expect(shelf.getByRole('link', { name: 'Wordle Not done', exact: true })).toHaveAttribute(
    'href',
    '/games/wordle',
  )
  // Kabloom sits on the Beta shelf, 1 tab away in the same drawer, which the Beta button also opens.
  await expect(shelf.getByRole('link', { name: 'Kabloom Not done', exact: true })).toHaveCount(0)
  await shelf.getByRole('tab', { name: 'Beta' }).click()
  await expect(
    page.getByRole('dialog', { name: 'Beta games' }).getByRole('link', { name: 'Kabloom Not done', exact: true }),
  ).toHaveAttribute('href', '/games/kabloom')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: 'Beta', exact: true })).toBeVisible()
  await expect(shelf.getByRole('link', { name: 'Daily leaderboard', exact: true })).toHaveCount(0)
})

test('the Any shelf tab opens the anytime games board with Solo and Group sections', async ({ page }) => {
  await mockSyncIdentity(page)
  await page.addInitScript(() =>
    localStorage.setItem('sfjc_player', JSON.stringify({ name: 'Me', group: 'e2e-group' })),
  )
  await page.route('**/api/results**', (r) => r.fulfill({ json: { rows: [] } }))
  const row = { wins: 0, total: 1, sets: 0, avgMs: null }
  await page.route('**/api/match-results**', (r) =>
    r.fulfill({
      json: {
        rows: [
          { ...row, mode: 'solo', game: '24', name: 'Jon', played: 5, bestMs: 3000 },
          { ...row, mode: 'solo', game: '24', name: 'Me', played: 9, bestMs: 6000 },
          { ...row, mode: 'solo', game: 'set', name: 'Me', played: 2, bestMs: 400000 },
          { ...row, mode: 'group', game: 'poker', name: 'Jon', played: 4, wins: 3, total: 1200, bestMs: null },
        ],
      },
    }),
  )
  await page.goto('/leaderboards')
  await page.getByRole('tab', { name: 'Any', exact: true }).click()
  await expect(page).toHaveURL(/shelf=any/)
  const solo24 = page.getByRole('region', { name: '24 solo' })
  await expect(solo24.getByRole('row').nth(1)).toContainText('Me')
  await expect(solo24.getByRole('row').nth(2)).toContainText('Jon')
  await expect(page.getByRole('region', { name: 'Set solo' })).toContainText('6:40')
  await expect(page.getByRole('region', { name: "Hold'em group" })).toContainText('1,200')
  await expect(page.getByRole('region', { name: 'Set group' })).toContainText('Nobody yet')
  await page.getByRole('tab', { name: 'Beta', exact: true }).click()
  await expect(page.getByTestId('scores-hub')).toBeVisible()
  await expect(page).toHaveURL(/shelf=beta/)
})
