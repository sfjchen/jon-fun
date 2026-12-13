/**
 * Fails the build when a stylesheet's @import url() has a raw comma. Turbopack silently drops such an import, which
 * has taken the home page's Patrick Hand font (and every other font in that request) off the live site 3 times.
 * Commas in font URLs are written %2C instead. Runs before every `next build`, Vercel's included.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

/**
 * Returns every .css file under dir.
 */
const walk = (dir) =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n)
    return statSync(p).isDirectory() ? walk(p) : p.endsWith('.css') ? [p] : []
  })

const bad = walk('src').flatMap((f) =>
  readFileSync(f, 'utf8')
    .split('\n')
    .map((l, i) => [f, i + 1, l])
    .filter(([, , l]) => /@import\s+url\(\s*['"]?[^'")]*,/.test(l)),
)
for (const [f, n] of bad) console.error(`${f}:${n} @import URL has a raw comma, write it as %2C (Turbopack drops it)`)
if (bad.length) process.exit(1)
