/**
 * Checks each of a day's 4 Orbs puzzles on a 375 px phone screen and fails when the page scrolls sideways or a
 * puzzle element runs past the screen edge, as Law & Order II's row names did on 2026-12-13 before its rules were
 * ported. The first-visit help tip is skipped, since the original's own tip also reaches the edge and closes on the
 * next tap. Run daily by .github/workflows/orbs-phone.yml after it ports any new dailyorbs.com puzzle rules.
 *
 * Usage: node scripts/orbs-phone-check.mjs [base url, default https://sfjc.dev] [day, default today in Pacific time]
 */
import { chromium } from 'playwright'

const base = process.argv[2] ?? 'https://sfjc.dev'
const day = process.argv[3] ?? new Date().toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' })
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true })
let bad = 0
for (const color of ['orange', 'green', 'blue', 'purple']) {
  await page.goto(`${base}/games/orbs?d=${day}&puzzle=${color}`, { waitUntil: 'networkidle' })
  await page.waitForSelector('[data-puzzle-id]', { timeout: 30000 })
  const r = await page.evaluate(() => {
    const w = innerWidth
    const off = [...document.querySelectorAll('[data-puzzle-id] *')].filter((el) => {
      if (el.closest('.help-hint-inline')) return false
      const b = el.getBoundingClientRect()
      return b.width && b.height && (b.right > w + 1 || b.left < -1)
    })
    return {
      id: document.querySelector('[data-puzzle-id]').dataset.puzzleId,
      scroll: document.scrollingElement.scrollWidth,
      off: off.slice(0, 5).map((el) => `${el.tagName.toLowerCase()}.${el.className} "${el.textContent.slice(0, 30)}"`),
    }
  })
  const ok = r.scroll <= 375 && !r.off.length
  if (!ok) bad++
  const off = r.off.length ? `, ${r.off.join('; ')}` : ''
  console.log(`${ok ? 'ok' : 'OVERFLOW'} ${color} ${r.id}: page ${r.scroll} px wide${off}`)
}
await browser.close()
process.exitCode = bad ? 1 : 0
