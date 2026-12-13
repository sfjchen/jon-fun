/** Checks publisher asset extraction, CSS/JS rule diffing, data-shape diffing and captured-edition validation. */

import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import {
  describeDataShape,
  diffWatchSnapshots,
  extractAssets,
  extractCssRuleNames,
  extractScriptTokens,
  missingOrbsPuzzleCss,
  validateCapturedDirectory,
  WATCH_GAMES,
  type WatchSnapshot,
} from '../src/lib/originals-watch'
import worldleReal from './fixtures/publisher/worldle-2026-11-29.json'

test('originals-watch covers every ported game and extracts scripts and stylesheets', () => {
  for (const g of ['worldle', 'travle', 'maptap', 'fermi', 'daily-roll', 'plain', 'famous', 'perceptle', 'poople']) {
    assert.ok(g in WATCH_GAMES, `Missing ${g} in WATCH_GAMES`)
  }
  const html = `
    <link rel="stylesheet" href="/_next/static/chunks/app.css?dpl=1">
    <script src="/_next/static/chunks/main.js?dpl=1"></script>
    <script src="/_app/immutable/entry/app.js"></script>
    <link rel="stylesheet" href="/assets/index-abc.css">
  `
  assert.deepEqual(extractAssets(html, 'https://playplain.app/'), {
    scripts: ['/_app/immutable/entry/app.js', '/_next/static/chunks/main.js'],
    stylesheets: ['/_next/static/chunks/app.css', '/assets/index-abc.css'],
  })
})

test('originals-watch diffs CSS rule blocks, JS rule tokens and real captured data shapes', () => {
  const css1 = '/* c */ .card { color: red } @keyframes fly { from { opacity: 0 } to { opacity: 1 } }'
  const css2 = '.card { color: red } @keyframes fly { from { opacity: 0 } to { opacity: 1 } } .streak-pill { gap: 4px }'
  assert.deepEqual(extractCssRuleNames(css2), ['.card', '.streak-pill', '@keyframes fly'])

  const js1 = 'const DIALED_BONUS = 25; fetch("/api/round/submit")'
  const js2 = 'const DIALED_BONUS = 25; const YEAR_DIVISOR = 32; fetch("/api/round/submit")'
  assert.deepEqual(extractScriptTokens(js2), ['/api/round/submit', 'DIALED_BONUS', 'YEAR_DIVISOR'])

  const realShape = describeDataShape(worldleReal)
  assert.ok(realShape.includes('payload.countryCode:string'))
  assert.ok(realShape.includes('payload.bonus.flag.choices[]'))

  const mutated = structuredClone(worldleReal) as Record<string, unknown> & { payload: Record<string, unknown> }
  mutated.payload.newRuleField = 42

  const prev: WatchSnapshot = {
    day: '2026-11-28',
    games: {
      worldle: {
        scripts: ['/static/js/main.1.js'],
        stylesheets: ['/static/css/main.1.css'],
        cssRules: { '/static/css/main.1.css': extractCssRuleNames(css1) },
        scriptTokens: { '/static/js/main.1.js': extractScriptTokens(js1) },
        dataShape: realShape,
      },
    },
    probes: { 'chainle points ring': '412' },
  }
  const next: WatchSnapshot = {
    day: '2026-11-29',
    games: {
      worldle: {
        scripts: ['/static/js/main.2.js'],
        stylesheets: ['/static/css/main.1.css'],
        cssRules: { '/static/css/main.1.css': extractCssRuleNames(css2) },
        scriptTokens: { '/static/js/main.2.js': extractScriptTokens(js2) },
        dataShape: describeDataShape(mutated),
      },
    },
    probes: { 'chainle points ring': '412' },
  }

  const diffs = diffWatchSnapshots(prev, next)
  assert.deepEqual(
    diffs.map((d) => [d.scope, d.kind, d.added, d.removed]),
    [
      ['worldle', 'scripts', ['/static/js/main.2.js'], ['/static/js/main.1.js']],
      ['worldle', 'css-rules', ['.streak-pill'], []],
      ['worldle', 'script-tokens', ['YEAR_DIVISOR'], []],
      ['worldle', 'data-shape', ['payload.newRuleField:number'], []],
    ],
  )
})

test('validateCapturedDirectory passes on real captured edition and fails loudly on bad format', () => {
  const tmp = mkdtempSync(path.join(tmpdir(), 'watch-test-'))
  try {
    mkdirSync(path.join(tmp, 'worldle'), { recursive: true })
    writeFileSync(path.join(tmp, 'worldle', '2026-11-29.json'), JSON.stringify(worldleReal))
    assert.deepEqual(validateCapturedDirectory(tmp), { checked: 1, failures: [] })

    const bad = structuredClone(worldleReal)
    bad.payload.countryCode = 'INVALID'
    writeFileSync(path.join(tmp, 'worldle', '2026-11-30.json'), JSON.stringify(bad))
    const res = validateCapturedDirectory(tmp)
    assert.equal(res.checked, 2)
    assert.equal(res.failures.length, 1)
    assert.equal(res.failures[0]!.file, 'worldle/2026-11-30.json')
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
})

test('missingOrbsPuzzleCss names publisher puzzles the Orbs stylesheet has no rules for', () => {
  const upstream =
    '[data-puzzle-id=old] .cat-btn{width:1px}@media (max-width:640px){[data-puzzle-id=new-ii] .cat-btn{width:1px}}'
  assert.deepEqual(missingOrbsPuzzleCss(upstream, "[data-puzzle-id='old'] .cat-btn {}"), ['new-ii'])
})
