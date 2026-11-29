/**
 * Builds `data/chainle-space`, the word space that scores a Chainle guess the way chainle.io does.
 *
 * Usage: npx tsx scripts/build-chainle-space.mts <numberbatch-en-19.08.txt.gz> [folder holding the /data/ files]
 *
 * Reads the original's public word lists from https://chainle.io/data/ (or from the folder) and the public
 * ConceptNet Numberbatch 19.08 English vectors (CC BY-SA 4.0, https://github.com/commonsense/conceptnet-numberbatch).
 * Writes `space.json` (the guessable words and the word-form lists) and `vectors.bin` (300 signed bytes a word, in
 * the order of `guesses`). The bytes follow the original's own rounding, found by matching its reported similarities:
 * each vector is scaled to unit length, divided by its largest component, multiplied by 127 and rounded half to even.
 */
import { createReadStream, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { createInterface } from 'node:readline'
import { createGunzip } from 'node:zlib'

const [source, folder] = process.argv.slice(2)
if (!source) throw new Error('Pass the path of numberbatch-en-19.08.txt.gz')
const DIM = 300
const lists: Record<string, unknown> = {}
for (const name of [
  'guesses',
  'word-families',
  'clue-families',
  'word-roots',
  'spelling-variants',
  'unrelated-prefixes',
])
  lists[name] = folder
    ? JSON.parse(readFileSync(path.join(folder, name + '.json'), 'utf8'))
    : await (await fetch(`https://chainle.io/data/${name}.json`, { signal: AbortSignal.timeout(20000) })).json()
const guesses = lists.guesses as string[]
const rows = new Map(guesses.map((word, i) => [word, i]))
const vectors = new Int8Array(guesses.length * DIM)
let found = 0
for await (const line of createInterface({ input: createReadStream(source).pipe(createGunzip()) })) {
  const space = line.indexOf(' ')
  const row = rows.get(line.slice(0, space))
  const values = line
    .slice(space + 1)
    .split(' ')
    .map(Number)
  if (row === undefined || values.length !== DIM) continue
  // Sums the squares in adjacent pairs, level by level, which is the order that reproduces the original's ties.
  let sums = values.map((x) => x * x)
  while (sums.length > 1) {
    const next: number[] = []
    for (let i = 0; i < sums.length; i += 2) next.push(i + 1 < sums.length ? sums[i]! + sums[i + 1]! : sums[i]!)
    sums = next
  }
  const length = Math.sqrt(sums[0]!)
  const unit = values.map((x) => x / length)
  const top = Math.max(...unit.map(Math.abs))
  for (const [k, x] of unit.entries()) {
    const scaled = (x / top) * 127
    const rounded = Math.round(scaled)
    vectors[row * DIM + k] = Math.abs(scaled % 1) === 0.5 && rounded % 2 !== 0 ? rounded - 1 : rounded
  }
  found++
}
if (found !== guesses.length) throw new Error(`Only ${found} of ${guesses.length} guessable words have a vector`)
// Joins the 2 lists that make a word another form of a single clue, as the original does.
const kin = new Map<string, string[]>()
for (const name of ['clue-families', 'word-roots'])
  for (const [word, forms] of Object.entries(lists[name] as Record<string, string[]>))
    kin.set(word, [...new Set([...(kin.get(word) ?? []), ...forms])].sort())
const out = path.join(import.meta.dirname, '../data/chainle-space')
mkdirSync(out, { recursive: true })
writeFileSync(path.join(out, 'vectors.bin'), vectors)
writeFileSync(
  path.join(out, 'space.json'),
  JSON.stringify({
    source: 'chainle.io/data word lists, ConceptNet Numberbatch 19.08 vectors (CC BY-SA 4.0)',
    guesses,
    families: lists['word-families'],
    kin: Object.fromEntries(kin),
    variants: lists['spelling-variants'],
    unrelated: lists['unrelated-prefixes'],
  }) + '\n',
)
console.log(`Saved ${found} words to ${out}`)
