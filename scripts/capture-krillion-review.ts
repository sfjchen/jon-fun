/**
 * Captures the original Krillion's answer review for the day it has open, with no game submissions or AI service.
 *
 * Usage:
 *   npx tsx scripts/capture-krillion-review.ts          stores it in the database
 *   npx tsx scripts/capture-krillion-review.ts --file   bundles it as data/krillion/review/<day>.json.gz
 */
import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { gzipSync } from 'node:zlib'
import { loadEnvConfig } from '@next/env'
loadEnvConfig(process.cwd())

/**
 * Captures the review into the database, or into the bundled folder with --file.
 */
async function main() {
  if (process.argv.includes('--file')) {
    const { downloadKrillionReview } = await import('../src/lib/krillion-original')
    const review = await downloadKrillionReview()
    writeFileSync(
      path.join(process.cwd(), 'data/krillion/review', `${review.date}.json.gz`),
      gzipSync(JSON.stringify(review)),
    )
    return console.log('Bundled official review', review.date, `${review.prompts.length} prompts`)
  }
  const { captureKrillion } = await import('../src/lib/daily/krillion')
  const result = await captureKrillion()
  console.log('Stored official review', result.date, `${result.prompts.length} prompts`)
}
main().catch((e) => {
  console.error(e instanceof Error ? e.message : 'Capture failed')
  process.exitCode = 1
})
